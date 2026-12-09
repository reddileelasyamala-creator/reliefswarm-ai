import { env } from '../config/env.js';

/**
 * Logs HTTP requests without recording Authorization headers, tokens, passwords, or API keys.
 */
export function requestLogger(req, res, next) {
  if (env.isTest) {
    return next();
  }

  const startedAt = Date.now();
  res.on('finish', () => {
    const durationMs = Date.now() - startedAt;
    const actor = req.user ? `${req.user.id}(${req.user.role})` : 'anonymous';
    console.info(
      `[HTTP] ${req.method} ${req.originalUrl.split('?')[0]} -> ${res.statusCode} (${durationMs}ms) actor=${actor}`
    );
  });

  return next();
}
