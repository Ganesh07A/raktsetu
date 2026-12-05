import { Hono } from 'hono';
import {
  campSearchQuerySchema,
  createBloodCampSchema,
  haversineDistance,
  type BloodCamp,
} from '@repo/shared';
import { db, bloodCamps, SEED_BLOOD_CAMPS } from '@repo/db';
import { mockStore } from '../services/mock-store';
import { requestService } from '../services/request-service';
import { pushNotificationService } from '../services/push-notifications';

export const campRoutes = new Hono();

async function listAllCamps(): Promise<BloodCamp[]> {
  if (requestService.isLiveDb()) {
    try {
      const rows = await db.select().from(bloodCamps);
      if (rows.length > 0) {
        return rows.map((row) => ({
          id: row.id,
          name: row.name,
          organizerName: row.organizerName,
          organizerType: row.organizerType as BloodCamp['organizerType'],
          occasion: row.occasion,
          campDate: row.campDate,
          startTime: row.startTime,
          endTime: row.endTime,
          address: row.address,
          city: row.city,
          district: row.district,
          state: row.state,
          latitude: row.latitude,
          longitude: row.longitude,
          partnerBloodBank: row.partnerBloodBank,
          contactPhone: row.contactPhone,
          imageUrl: row.imageUrl,
          isVerified: row.isVerified,
          createdAt: row.createdAt?.toISOString(),
        }));
      }
      // Fall back to seeded camps if live DB table hasn't been seeded yet
      return SEED_BLOOD_CAMPS.map((c) => ({ ...c, createdAt: new Date().toISOString() }));
    } catch (err) {
      console.warn('[@repo/api] Falling back to seeded camps due to DB query error:', err);
    }
  }
  return mockStore.getBloodCamps();
}

/**
 * GET /api/v1/camps
 * List upcoming blood donation camps with optional geo-distance, state, district, and organizerType filtering.
 */
campRoutes.get('/', async (c) => {
  const query = campSearchQuerySchema.safeParse(c.req.query());
  if (!query.success) {
    return c.json(
      {
        error: 'Validation failed',
        details: query.error.flatten().fieldErrors,
      },
      400
    );
  }

  const { lat, lng, radiusKm, state, district, organizerType } = query.data;
  const allCamps = await listAllCamps();

  let filtered = allCamps.map((camp) => {
    const distanceKm =
      lat !== undefined && lng !== undefined
        ? Number(haversineDistance(lat, lng, camp.latitude, camp.longitude).toFixed(1))
        : null;
    return { ...camp, distanceKm };
  });

  if (state) {
    const normState = state.toLowerCase();
    filtered = filtered.filter((camp) => camp.state.toLowerCase() === normState);
  }

  if (district) {
    const normDist = district.toLowerCase();
    filtered = filtered.filter(
      (camp) =>
        camp.district.toLowerCase() === normDist ||
        camp.city.toLowerCase() === normDist
    );
  }

  if (organizerType) {
    filtered = filtered.filter((camp) => camp.organizerType === organizerType);
  }

  if (lat !== undefined && lng !== undefined && radiusKm !== undefined) {
    filtered = filtered.filter((camp) => camp.distanceKm !== null && camp.distanceKm <= radiusKm);
  }

  filtered.sort((a, b) => {
    if (a.distanceKm !== null && a.distanceKm !== undefined && b.distanceKm !== null && b.distanceKm !== undefined) {
      return a.distanceKm - b.distanceKm;
    }
    return a.campDate.localeCompare(b.campDate);
  });

  return c.json({
    camps: filtered,
    totalCount: filtered.length,
  });
});

/**
 * POST /api/v1/camps
 * Register a new voluntary blood donation camp.
 */
campRoutes.post('/', async (c) => {
  let body: unknown;
  try {
    body = await c.req.json();
  } catch {
    return c.json({ error: 'Invalid JSON payload' }, 400);
  }

  const parsed = createBloodCampSchema.safeParse(body);
  if (!parsed.success) {
    return c.json(
      {
        error: 'Validation failed',
        details: parsed.error.flatten().fieldErrors,
      },
      400
    );
  }

  const data = parsed.data;
  const newCamp: BloodCamp = {
    id: `camp-${crypto.randomUUID().slice(0, 8)}`,
    name: data.name,
    organizerName: data.organizerName,
    organizerType: data.organizerType,
    occasion: data.occasion ?? null,
    campDate: data.campDate,
    startTime: data.startTime,
    endTime: data.endTime,
    address: data.address,
    city: data.city,
    district: data.district,
    state: data.state,
    latitude: data.latitude,
    longitude: data.longitude,
    partnerBloodBank: data.partnerBloodBank ?? null,
    contactPhone: data.contactPhone ?? null,
    imageUrl: '/images/camps/camp-delhi.jpg',
    isVerified: false,
    createdAt: new Date().toISOString(),
  };

  if (requestService.isLiveDb()) {
    try {
      await db.insert(bloodCamps).values({
        id: newCamp.id,
        name: newCamp.name,
        organizerName: newCamp.organizerName,
        organizerType: newCamp.organizerType,
        occasion: newCamp.occasion ?? null,
        campDate: newCamp.campDate,
        startTime: newCamp.startTime,
        endTime: newCamp.endTime,
        address: newCamp.address,
        city: newCamp.city,
        district: newCamp.district,
        state: newCamp.state,
        latitude: newCamp.latitude,
        longitude: newCamp.longitude,
        partnerBloodBank: newCamp.partnerBloodBank ?? null,
        contactPhone: newCamp.contactPhone ?? null,
        imageUrl: newCamp.imageUrl ?? null,
        isVerified: newCamp.isVerified,
      });
    } catch (err) {
      console.warn('[@repo/api] Could not persist camp to DB, storing in memory:', err);
    }
  }

  mockStore.addBloodCamp(newCamp);
  return c.json({ camp: newCamp }, 201);
});

/**
 * POST /api/v1/camps/:id/remind
 * Dispatch a camp reminder via FCM Web Push and/or Telegram Bot.
 */
campRoutes.post('/:id/remind', async (c) => {
  const campId = c.req.param('id');
  const camps = await listAllCamps();
  const camp = camps.find((item) => item.id === campId);

  if (!camp) {
    return c.json({ error: 'Blood camp not found' }, 404);
  }

  let payload: { donorId?: string; fcmToken?: string; language?: 'en' | 'hi' } = {};
  try {
    payload = await c.req.json();
  } catch {
    payload = {};
  }

  const language = payload.language === 'hi' ? 'hi' : 'en';
  const tokens: string[] = [];
  if (payload.fcmToken) tokens.push(payload.fcmToken);

  if (payload.donorId) {
    const donorTokens = await requestService.getPushTokensForDonor(payload.donorId);
    tokens.push(...donorTokens);
  }

  const fcmResult = await pushNotificationService.sendCampReminder({
    tokens,
    campId: camp.id,
    campName: camp.name,
    campDate: camp.campDate,
    startTime: camp.startTime,
    address: camp.address,
    language,
  });

  let telegramSent = false;
  if (payload.donorId && process.env.TELEGRAM_BOT_TOKEN) {
    try {
      const { telegramStore } = await import('../services/telegram/telegram-store');
      const { telegramApi } = await import('../services/telegram/telegram-api');
      const sub = await telegramStore.getSubscriptionByDonorId(payload.donorId);
      if (sub) {
        const msg =
          language === 'hi'
            ? `🩸 <b>रक्तदान शिविर अनुस्मारक</b>\n\n<b>${camp.name}</b>\n📅 ${camp.campDate} (${camp.startTime} - ${camp.endTime})\n📍 ${camp.address}`
            : `🩸 <b>Blood Donation Camp Reminder</b>\n\n<b>${camp.name}</b>\n📅 ${camp.campDate} (${camp.startTime} - ${camp.endTime})\n📍 ${camp.address}`;
        await telegramApi.sendMessage(sub.telegramChatId, msg, { parse_mode: 'HTML' });
        telegramSent = true;
      }
    } catch (err) {
      console.warn('[@repo/api] Telegram camp reminder failed:', err);
    }
  }

  return c.json({
    success: true,
    campId: camp.id,
    channels: {
      fcm: fcmResult.success ? fcmResult.mode : 'not_registered',
      telegram: telegramSent ? 'sent' : 'not_connected',
    },
  });
});
