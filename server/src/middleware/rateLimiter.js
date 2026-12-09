import { AppError } from './errorHandler.js';

/**
 * Lightweight in-process sliding-window rate limiter for Express routes.
 * Limits bursts on authentication, swarm orchestration, simulation, and approval endpoints.
 */
export function createRateLimiter({
  windowMs = 60_000,
  max = 60,
  keyPrefix = 'global',
  message = 'Too many requests. Please wait before retrying.',
} = {}) {
  const buckets = new Map();

  return (req, res, next) => {
    const now = Date.now();
    const clientIp = req.ip || req.socket?.remoteAddress || 'unknown';
    const key = `${keyPrefix}:${clientIp}`;

    let entry = buckets.get(key);
    if (!entry || entry.resetAt <= now) {
      entry = { count: 0, resetAt: now + windowMs };
      buckets.set(key, entry);
    }

    entry.count += 1;
    const remaining = Math.max(0, max - entry.count);

    res.setHeader('X-RateLimit-Limit', String(max));
    res.setHeader('X-RateLimit-Remaining', String(remaining));
    res.setHeader('X-RateLimit-Reset', String(Math.ceil(entry.resetAt / 1000)));

    if (entry.count > max) {
      return next(new AppError(message, 429, 'RATE_LIMIT_EXCEEDED'));
    }

    return next();
  };
}
