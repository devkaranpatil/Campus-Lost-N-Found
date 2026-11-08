// Upstash Redis for the Edge Functions: rate limits and caching.
// Optional: without UPSTASH_REDIS_REST_URL/TOKEN (or if Redis is unreachable)
// everything still works, just without limits or caching.
import { Redis } from 'npm:@upstash/redis@1.41.0';
import { Ratelimit } from 'npm:@upstash/ratelimit@2.2.0';

const url = Deno.env.get('UPSTASH_REDIS_REST_URL');
const token = Deno.env.get('UPSTASH_REDIS_REST_TOKEN');

export const redis = url && token ? new Redis({ url, token }) : null;

const PREFIX = 'campusfind';

const limiters = new Map<string, Ratelimit>();

/**
 * Sliding-window limit per caller. Returns true when the request may proceed.
 * Fails open: a Redis outage never blocks students.
 */
export const allow = async (bucket: string, caller: string, requests: number, window: `${number} ${'s' | 'm' | 'h'}`) => {
  if (!redis) return true;
  let limiter = limiters.get(bucket);
  if (!limiter) {
    limiter = new Ratelimit({ redis, limiter: Ratelimit.slidingWindow(requests, window), prefix: `${PREFIX}:rl:${bucket}` });
    limiters.set(bucket, limiter);
  }
  try {
    return (await limiter.limit(caller)).success;
  } catch {
    return true;
  }
};

/** Read-through cache; errors fall back to computing the value. */
export const cached = async <T>(key: string, ttlSeconds: number, compute: () => Promise<T>): Promise<T> => {
  if (!redis) return compute();
  const fullKey = `${PREFIX}:${key}`;
  try {
    const hit = await redis.get<T>(fullKey);
    if (hit !== null && hit !== undefined) return hit;
  } catch {
    return compute();
  }
  const value = await compute();
  try {
    await redis.set(fullKey, value, { ex: ttlSeconds });
  } catch {
    // Caching is best-effort.
  }
  return value;
};

/** Stable short key for free text. */
export const hashKey = async (text: string) => {
  const bytes = new TextEncoder().encode(text.trim().toLowerCase());
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest).slice(0, 16), (b) => b.toString(16).padStart(2, '0')).join('');
};

/** Best-effort caller identity for limits: user id when signed in, else client IP. */
export const callerKey = (req: Request, userId?: string | null) =>
  userId ?? req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ?? 'anonymous';
