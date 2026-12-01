import type { Request } from 'express';

const REGISTRATION_RATE_LIMIT_WINDOW_MS = 60 * 1000;
const REGISTRATION_RATE_LIMIT_MAX = 10;
const MAX_TRACKED_KEYS = 10_000;

interface RateLimitEntry {
  count: number;
  resetAt: number;
}

const registrationRateLimits = new Map<string, RateLimitEntry>();

function pruneExpiredEntries(now: number): void {
  for (const [key, entry] of registrationRateLimits) {
    if (now >= entry.resetAt) {
      registrationRateLimits.delete(key);
    }
  }
}

const cleanupTimer = setInterval(() => {
  pruneExpiredEntries(Date.now());
}, REGISTRATION_RATE_LIMIT_WINDOW_MS);
cleanupTimer.unref();

export function checkRegistrationRateLimit(
  ip: string,
  endpoint: string
): { allowed: boolean; retryAfter?: number } {
  const key = `${ip}:${endpoint}`;
  const now = Date.now();
  const entry = registrationRateLimits.get(key);
  if (!entry || now >= entry.resetAt) {
    if (registrationRateLimits.size >= MAX_TRACKED_KEYS) {
      pruneExpiredEntries(now);
      if (registrationRateLimits.size >= MAX_TRACKED_KEYS) {
        const oldestKey = registrationRateLimits.keys().next().value;
        if (oldestKey !== undefined) {
          registrationRateLimits.delete(oldestKey);
        }
      }
    }
    registrationRateLimits.set(key, {
      count: 1,
      resetAt: now + REGISTRATION_RATE_LIMIT_WINDOW_MS,
    });
    return { allowed: true };
  }
  if (entry.count >= REGISTRATION_RATE_LIMIT_MAX) {
    return {
      allowed: false,
      retryAfter: Math.ceil((entry.resetAt - now) / 1000),
    };
  }
  entry.count += 1;
  return { allowed: true };
}

export function clientIp(req: Request): string {
  return req.ip || req.socket?.remoteAddress || 'unknown';
}
