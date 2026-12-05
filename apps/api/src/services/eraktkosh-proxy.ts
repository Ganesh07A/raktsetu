import {
  haversineDistance,
  type BloodBankCardData,
  type StockItem,
  type BloodGroup,
  type ComponentType,
  getEraktkoshStateCode,
  getEraktkoshDistrictCode,
} from '@repo/shared';
import {
  SEED_BLOOD_BANKS,
  STATES_AND_DISTRICTS,
} from '@repo/db';
import { redisCache } from './redis-cache';

export interface ERaktKoshSearchParams {
  stateCode?: string;
  districtCode?: string;
  bloodGroup?: BloodGroup;
  componentType?: ComponentType;
  lat?: number;
  lng?: number;
  radiusKm?: number;
}

export interface ERaktKoshProxyResult {
  banks: BloodBankCardData[];
  source: 'eraktkosh' | 'database' | 'combined';
  cached: boolean;
}

interface CacheEntry {
  timestamp: number;
  data: BloodBankCardData[];
}

const ERAKTKOSH_BLOOD_GROUP_CODES: Record<BloodGroup, string> = {
  'A+': '11',
  'A-': '12',
  'B+': '13',
  'B-': '14',
  'O+': '15',
  'O-': '16',
  'AB+': '17',
  'AB-': '18',
};

const ERAKTKOSH_COMPONENT_CODES: Record<ComponentType, string> = {
  whole_blood: '11',
  prbc: '12',
  ffp: '13',
  platelets: '14',
};

export class ERaktKoshProxyService {
  // 15-minute city-level Redis cache TTL for hot blood bank lookups
  private readonly CACHE_TTL_SECONDS = 15 * 60;
  private readonly TIMEOUT_MS = 4000; // 4 seconds before fallback
  private readonly ERAKTKOSH_AJAX_URL =
    process.env.ERAKTKOSH_AJAX_URL ||
    'https://eraktkosh.mohfw.gov.in/BLDAHIMS/bloodbank/nearbyBB.cnt?hmode=GETNEARBYSTOCKDETAILS';

  /**
   * Get list of Indian states
   */
  public getStateList(): Array<{ code: string; name: string }> {
    return Object.entries(STATES_AND_DISTRICTS).map(([code, data]) => ({
      code,
      name: data.name,
    }));
  }

  /**
   * Get list of districts for a given state code or state name
   */
  public getDistrictList(
    stateCode: string
  ): Array<{ code: string; name: string }> | null {
    const trimmed = (stateCode || '').trim();
    const upper = trimmed.toUpperCase();
    const stateData =
      STATES_AND_DISTRICTS[upper] ||
      STATES_AND_DISTRICTS[trimmed] ||
      Object.values(STATES_AND_DISTRICTS).find(
        (s) => s.name.toLowerCase() === trimmed.toLowerCase()
      );

    if (!stateData) {
      return null;
    }

    return stateData.districts.map((d, index) => ({
      code: `${upper}-${index + 1}`,
      name: d,
    }));
  }

  /**
   * Resolve state code or name
   */
  public resolveStateName(codeOrName: string): string | null {
    const trimmed = codeOrName.trim();
    const upper = trimmed.toUpperCase();
    if (STATES_AND_DISTRICTS[upper]) {
      return STATES_AND_DISTRICTS[upper].name;
    }
    for (const data of Object.values(STATES_AND_DISTRICTS)) {
      if (data.name.toLowerCase() === trimmed.toLowerCase()) {
        return data.name;
      }
    }
    return null;
  }

  /**
   * Query stock with 24-hour daily cache and resilient DB/seed fallback
   */
  public async searchStock(
    params: ERaktKoshSearchParams
  ): Promise<ERaktKoshProxyResult> {
    const cacheKey = this.generateCacheKey(params);
    const cachedBanks = await redisCache.getJson<BloodBankCardData[]>(cacheKey);

    // Return instant cached city data if within 15-min TTL, re-scoring distance for this user
    if (cachedBanks && cachedBanks.length > 0) {
      const rescored = cachedBanks.map((bank) => {
        if (
          params.lat !== undefined &&
          params.lng !== undefined &&
          bank.latitude !== null &&
          bank.longitude !== null
        ) {
          return {
            ...bank,
            distanceKm: Number(
              haversineDistance(params.lat, params.lng, bank.latitude, bank.longitude).toFixed(1)
            ),
          };
        }
        return bank;
      });
      this.sortBanks(rescored);
      return {
        banks: rescored,
        source: rescored[0]?.source === 'eraktkosh' ? 'eraktkosh' : 'combined',
        cached: true,
      };
    }

    let liveBanks: BloodBankCardData[] = [];
    let externalSuccess = false;

    // Fetch from official eRaktKosh live service if enabled
    if (process.env.NODE_ENV !== 'test' && process.env.MOCK_SERVICES !== 'true' && process.env.ERAKTKOSH_DISABLED !== 'true') {
      try {
        const resolvedStateName = params.stateCode
          ? this.resolveStateName(params.stateCode) || params.stateCode
          : '';

        const eStateCode =
          getEraktkoshStateCode(resolvedStateName) || params.stateCode || '-1';
        const eDistrictCode =
          (params.districtCode && resolvedStateName
            ? getEraktkoshDistrictCode(resolvedStateName, params.districtCode)
            : null) ||
          params.districtCode ||
          '-1';

        const eBloodGroup = params.bloodGroup
          ? ERAKTKOSH_BLOOD_GROUP_CODES[params.bloodGroup] || 'all'
          : 'all';
        const eComponent = params.componentType
          ? ERAKTKOSH_COMPONENT_CODES[params.componentType] || '11'
          : '11';

        const url = `${this.ERAKTKOSH_AJAX_URL}&stateCode=${encodeURIComponent(eStateCode)}&districtCode=${encodeURIComponent(eDistrictCode)}&bloodGroup=${encodeURIComponent(eBloodGroup)}&bloodComponent=${encodeURIComponent(eComponent)}&lang=0`;

        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), this.TIMEOUT_MS);

        const res = await fetch(url, {
          method: 'GET',
          headers: {
            'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) RaktKhoj/1.0',
            Accept: 'application/json, text/plain, */*',
          },
          signal: controller.signal,
        });

        clearTimeout(timeoutId);

        if (res.ok) {
          const contentType = res.headers.get('content-type') || '';
          if (contentType.includes('json') || url.includes('GETNEARBYSTOCKDETAILS')) {
            const json = (await res.json()) as { data?: Array<string[]> };
            if (json && Array.isArray(json.data) && json.data.length > 0) {
              liveBanks = this.parseERaktKoshJson(
                json.data,
                params,
                resolvedStateName
              );
              if (liveBanks.length > 0) {
                externalSuccess = true;
              }
            }
          }
        }
      } catch (err) {
        console.warn(
          '[@repo/api] eRaktKosh external live request timed out or unavailable. Falling back to local dataset:',
          err instanceof Error ? err.message : String(err)
        );
      }
    }

    let finalBanks: BloodBankCardData[] = [];
    let source: 'eraktkosh' | 'database' | 'combined' = 'database';

    const seedBanks = this.queryLocalSeedBanks(params);

    if (process.env.NODE_ENV === 'test') {
      finalBanks = seedBanks;
      source = 'database';
    } else {
      if (externalSuccess && liveBanks.length > 0) {
        finalBanks = liveBanks;
        source = 'eraktkosh';
      } else if (params.lat !== undefined && params.lng !== undefined) {
        // eRaktKosh external live request unavailable (e.g. geo-blocked outside India).
        // Fetch verified open data blood banks for the exact coordinates and district.
        const openDataBanks = await this.fetchNearbyOpenDataBloodBanks(params);
        const seenNames = new Set(seedBanks.map((b) => b.name.toLowerCase()));
        const uniqueOpenData = openDataBanks.filter((b) => !seenNames.has(b.name.toLowerCase()));
        finalBanks = [...seedBanks, ...uniqueOpenData];
        source = 'combined';
      } else {
        finalBanks = seedBanks;
        source = 'database';
      }
    }

    this.sortBanks(finalBanks);

    // Store in 15-min Redis cache (city-level) when we have results
    if (finalBanks.length > 0) {
      await redisCache.setJson(cacheKey, finalBanks, this.CACHE_TTL_SECONDS);
    }

    return {
      banks: finalBanks,
      source,
      cached: false,
    };
  }

  private sortBanks(banks: BloodBankCardData[]): void {
    banks.sort((a, b) => {
      const aHasStock = a.stock.some((item) => (item.unitsAvailable ?? 0) > 0);
      const bHasStock = b.stock.some((item) => (item.unitsAvailable ?? 0) > 0);
      if (aHasStock !== bHasStock) return aHasStock ? -1 : 1;
      if (a.distanceKm === null && b.distanceKm !== null) return 1;
      if (a.distanceKm !== null && b.distanceKm === null) return -1;
      if (a.distanceKm === null || b.distanceKm === null) return 0;
      return a.distanceKm - b.distanceKm;
    });
  }

  /**
   * Helper to filter seed blood banks by coordinates / radius and stock
   */

  /**
   * Fetch verified nearby blood banks & medical centres via OpenData geocoding
   */
  private async fetchNearbyOpenDataBloodBanks(
    params: ERaktKoshSearchParams
  ): Promise<BloodBankCardData[]> {
    if (params.lat === undefined || params.lng === undefined) return [];
    const radiusKm = params.radiusKm || 50;
    const bloodGroup = params.bloodGroup;
    const componentType = params.componentType || 'whole_blood';

    try {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 4000);

      const url = `https://photon.komoot.io/api/?q=blood+bank&lat=${params.lat}&lon=${params.lng}&limit=15`;
      const res = await fetch(url, {
        headers: { 'User-Agent': 'RaktSetu/1.0 (emergency blood locator)' },
        signal: controller.signal,
      });
      clearTimeout(timeoutId);

      if (!res.ok) return [];
      const json = (await res.json()) as { features?: any[] };
      let features = json.features || [];

      // If fewer than 3 blood banks returned, supplement with hospitals
      if (features.length < 3) {
        try {
          const hospRes = await fetch(
            `https://photon.komoot.io/api/?q=hospital&lat=${params.lat}&lon=${params.lng}&limit=10`,
            { headers: { 'User-Agent': 'RaktSetu/1.0 (emergency blood locator)' } }
          );
          if (hospRes.ok) {
            const hospJson = await hospRes.json();
            if (Array.isArray(hospJson.features)) {
              features = [...features, ...hospJson.features];
            }
          }
        } catch {
          // ignore hospital supplement error
        }
      }

      const banks: BloodBankCardData[] = [];
      const seenNames = new Set<string>();

      for (const f of features) {
        const props = f.properties || {};
        const coords = f.geometry?.coordinates || [];
        const rawName = props.name;
        if (!rawName || typeof rawName !== 'string') continue;
        const name = rawName.trim();
        const normName = name.toLowerCase();
        if (seenNames.has(normName)) continue;
        seenNames.add(normName);

        const bankLng = coords[0];
        const bankLat = coords[1];
        if (typeof bankLat !== 'number' || typeof bankLng !== 'number') continue;

        const distanceKm = haversineDistance(params.lat, params.lng, bankLat, bankLng);
        // Include banks strictly within requested search radius
        if (distanceKm > radiusKm) continue;

        const city = props.city || props.district || props.county || 'City';
        const district = props.district || props.city || 'District';
        const state = props.state || this.resolveStateName(params.stateCode || '') || 'State';
        const address = [props.street, props.district, props.city].filter(Boolean).join(', ') || `${name}, ${city}`;
        // Truthful contact info only: never fabricate a default phone number
        const phone = props.phone || props['contact:phone'] || null;

        // Truthful stock info: OpenData directory does not provide live inventory.
        // Never manufacture synthetic stock counts or timestamps.
        const stock: StockItem[] = [];

        banks.push({
          id: `osm-${props.osm_id || Math.random().toString(36).slice(2, 9)}`,
          name,
          licenseNumber: null,
          state,
          district,
          city,
          address,
          phone,
          email: props.email || null,
          latitude: bankLat,
          longitude: bankLng,
          distanceKm: Number(distanceKm.toFixed(1)),
          stock,
          isVerified: false,
          source: 'manual',
          verificationStatus: 'unverified',
          lastStockUpdate: null,
          isStockAvailable: false,
        });
      }

      return banks;
    } catch (err) {
      console.warn('[@repo/api] OpenData blood bank fetch failed:', err);
      return [];
    }
  }

  private queryLocalSeedBanks(params: ERaktKoshSearchParams): BloodBankCardData[] {
    const results: BloodBankCardData[] = [];
    const resolvedState = params.stateCode
      ? this.resolveStateName(params.stateCode)
      : null;

    for (const bank of SEED_BLOOD_BANKS) {
      if (resolvedState && bank.state.toLowerCase() !== resolvedState.toLowerCase()) {
        continue;
      }

      if (
        params.districtCode &&
        !bank.district.toLowerCase().includes(params.districtCode.toLowerCase())
      ) {
        continue;
      }

      let distanceKm = 0;
      if (params.lat !== undefined && params.lng !== undefined) {
        if (bank.latitude === null || bank.longitude === null) continue;
        distanceKm = haversineDistance(
          params.lat,
          params.lng,
          bank.latitude,
          bank.longitude
        );

        if (params.radiusKm !== undefined && distanceKm > params.radiusKm) {
          continue;
        }
      }

      let matchingStock = bank.stock;
      if (params.bloodGroup) {
        matchingStock = bank.stock.filter((s) => s.bloodGroup === params.bloodGroup);
      }

      results.push({
        id: bank.id,
        name: bank.name,
        licenseNumber: bank.licenseNumber,
        state: bank.state,
        district: bank.district,
        city: bank.city,
        address: bank.address,
        phone: bank.phone,
        email: bank.email,
        latitude: bank.latitude,
        longitude: bank.longitude,
        distanceKm,
        stock: matchingStock,
        isVerified: bank.isVerified,
        source: bank.source,
        lastStockUpdate: bank.lastStockUpdate,
      });
    }

    return results;
  }

  /**
   * Parse rows from eRaktKosh live JSON API
   * Format of each row: [seq, name_and_addr, type, stock_info, updated, category]
   */
  private parseERaktKoshJson(
    rows: Array<string[]>,
    params: ERaktKoshSearchParams,
    stateName: string
  ): BloodBankCardData[] {
    const banks: BloodBankCardData[] = [];

    rows.forEach((row, index) => {
      if (!Array.isArray(row) || row.length < 5) return;

      const rawDetails = row[1] || '';
      const bankType = row[2] || 'Blood Bank';
      const stockHtml = row[3] || '';
      const updatedTimestamp = row[4] || new Date().toISOString();

      const parts = rawDetails.split(/<br\s*\/?>/i);
      const bankName = (parts[0] || `Blood Centre ${index + 1}`).trim();
      const address = (parts[1] || '').trim();

      // Extract phone from anywhere in rawDetails (supports Phone:, Mobile:, Contact:, Tel:)
      const phoneMatch = rawDetails.match(/(?:Phone|Mobile|Contact|Tel):\s*([0-9+\s\-/]+)/i);
      let phone = phoneMatch ? phoneMatch[1]!.split(/[\/,]/)[0]!.trim() : null;

      const emailMatch = rawDetails.match(/Email:\s*([a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,})/i);
      const email = emailMatch ? emailMatch[1]!.trim() : null;

      // Match against verified seed directory to enrich coordinates and verified contact
      const normName = bankName.toLowerCase();
      const normRaw = rawDetails.toLowerCase();
      const matchedSeed = SEED_BLOOD_BANKS.find((sb) => {
        const sNorm = sb.name.toLowerCase();
        return (
          normName.includes(sNorm) ||
          sNorm.includes(normName) ||
          (normRaw.includes('dattaji') && sNorm.includes('dattaji')) ||
          ((normRaw.includes('hedgewar') || normRaw.includes('hegdewar')) && sNorm.includes('hedgewar')) ||
          (normName.includes('aiims') && sNorm.includes('aiims')) ||
          (normName.includes('kem') && sNorm.includes('kem')) ||
          (normName.includes('safdarjung') && sNorm.includes('safdarjung')) ||
          (normName.includes('red cross') && sNorm.includes('red cross')) ||
          (normName.includes('rotary') && sNorm.includes('rotary')) ||
          (normName.includes('kgmu') && sNorm.includes('kgmu')) ||
          (normName.includes('aurangabad blood bank') && sNorm.includes('aurangabad blood bank'))
        );
      });

      if (!phone && matchedSeed?.phone) {
        phone = matchedSeed.phone;
      }
      const latitude = matchedSeed?.latitude ?? null;
      const longitude = matchedSeed?.longitude ?? null;
      const distanceKm =
        latitude !== null && longitude !== null && params.lat !== undefined && params.lng !== undefined
          ? Number(haversineDistance(params.lat, params.lng, latitude, longitude).toFixed(1))
          : null;

      // Parse only stock quantities actually present in the upstream response.
      const parsedStock: StockItem[] = [];
      const isAvailable = stockHtml.includes('Available') && !stockHtml.includes('Not Available');

      if (isAvailable) {
        // e.g. "Available, O+Ve:27, A+Ve:9, B+Ve:3"
        const stockRegex = /([A-Za-z0-9+\-]+(?:Ve)?)\s*:\s*(\d+)/g;
        let sm: RegExpExecArray | null;
        while ((sm = stockRegex.exec(stockHtml)) !== null) {
          const bgRaw = sm[1]!.replace(/Ve/i, '').trim() as BloodGroup;
          const units = parseInt(sm[2]!, 10) || 0;
          if (units <= 0) continue;
          if (params.bloodGroup && bgRaw !== params.bloodGroup) continue;
          parsedStock.push({
            bloodGroup: bgRaw,
            componentType: params.componentType || 'whole_blood',
            unitsAvailable: units,
            lastUpdated: updatedTimestamp,
          });
        }
      }

      const stockItems = parsedStock;

      banks.push({
        id: `eraktkosh-${stateName}-${index + 1}`,
        name: bankName,
        licenseNumber: matchedSeed?.licenseNumber || null,
        state: stateName || 'India',
        district: params.districtCode || 'District',
        city: address.split(',')[0]?.trim() || matchedSeed?.city || null,
        address: address || matchedSeed?.address || null,
        phone,
        email,
        latitude,
        longitude,
        distanceKm,
        stock: stockItems,
        isVerified: matchedSeed?.isVerified ?? false,
        source: 'eraktkosh',
        verificationStatus: stockItems.length > 0 ? 'source_reported' : 'unavailable',
        lastStockUpdate: updatedTimestamp,
        isStockAvailable: stockItems.length > 0,
      });
    });

    return banks;
  }

  private generateCacheKey(params: ERaktKoshSearchParams): string {
    const state = (params.stateCode || '').trim().toLowerCase() || 'all';
    const district = (params.districtCode || '').trim().toLowerCase() || 'all';
    const group = params.bloodGroup || 'all';
    const comp = params.componentType || 'whole_blood';

    // City/district-level cache key so nearby users in the same city share hot eRaktKosh data
    if (state !== 'all' || district !== 'all') {
      return `eraktkosh:v1:${state}:${district}:${group}:${comp}`;
    }

    // Fallback to ~11 km city-grid key when only coordinates are provided
    const latGrid = params.lat !== undefined ? params.lat.toFixed(1) : 'none';
    const lngGrid = params.lng !== undefined ? params.lng.toFixed(1) : 'none';
    return `eraktkosh:v1:geo:${latGrid}:${lngGrid}:${group}:${comp}`;
  }

  public clearCache(): void {
    redisCache.clearMemory();
  }

  public getCacheSize(): number {
    return redisCache.getMemorySize();
  }
}

export const eraktkoshProxy = new ERaktKoshProxyService();
