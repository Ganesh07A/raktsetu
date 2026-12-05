interface MemoryEntry {
  expiresAt: number;
  value: unknown;
}

export class RedisCacheService {
  private memory = new Map<string, MemoryEntry>();
  private readonly timeoutMs = 2500;

  public isUpstashConfigured(): boolean {
    if (process.env.NODE_ENV === 'test' || process.env.MOCK_SERVICES === 'true') {
      return false;
    }
    return Boolean(
      process.env.UPSTASH_REDIS_REST_URL?.trim() &&
      process.env.UPSTASH_REDIS_REST_TOKEN?.trim()
    );
  }

  public async getJson<T>(key: string): Promise<T | null> {
    if (this.isUpstashConfigured()) {
      const baseUrl = process.env.UPSTASH_REDIS_REST_URL!.trim().replace(/\/$/, '');
      const token = process.env.UPSTASH_REDIS_REST_TOKEN!.trim();
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), this.timeoutMs);

      try {
        const res = await fetch(`${baseUrl}/get/${encodeURIComponent(key)}`, {
          method: 'GET',
          headers: { Authorization: `Bearer ${token}` },
          signal: controller.signal,
          cache: 'no-store',
        });
        clearTimeout(timer);

        if (res.ok) {
          const payload = (await res.json()) as { result?: string | null };
          if (typeof payload.result === 'string' && payload.result.length > 0) {
            return JSON.parse(payload.result) as T;
          }
          return null;
        }
      } catch (err) {
        clearTimeout(timer);
        console.warn(
          '[@repo/api] Upstash Redis GET failed, falling back to memory cache:',
          err instanceof Error ? err.message : String(err)
        );
      }
    }

    const local = this.memory.get(key);
    if (!local) return null;
    if (Date.now() > local.expiresAt) {
      this.memory.delete(key);
      return null;
    }
    return local.value as T;
  }

  public async setJson<T>(key: string, value: T, ttlSeconds: number): Promise<void> {
    const expiresAt = Date.now() + ttlSeconds * 1000;
    this.memory.set(key, { expiresAt, value });

    if (!this.isUpstashConfigured()) return;

    const baseUrl = process.env.UPSTASH_REDIS_REST_URL!.trim().replace(/\/$/, '');
    const token = process.env.UPSTASH_REDIS_REST_TOKEN!.trim();
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);

    try {
      const serialized = JSON.stringify(value);
      const res = await fetch(`${baseUrl}/set/${encodeURIComponent(key)}?EX=${Math.max(1, Math.floor(ttlSeconds))}`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'text/plain; charset=utf-8',
        },
        body: serialized,
        signal: controller.signal,
      });
      clearTimeout(timer);
      if (!res.ok) {
        console.warn(`[@repo/api] Upstash Redis SET returned status ${res.status}`);
      }
    } catch (err) {
      clearTimeout(timer);
      console.warn(
        '[@repo/api] Upstash Redis SET failed (memory cache still active):',
        err instanceof Error ? err.message : String(err)
      );
    }
  }

  public clearMemory(): void {
    this.memory.clear();
  }

  public getMemorySize(): number {
    return this.memory.size;
  }
}

export const redisCache = new RedisCacheService();
