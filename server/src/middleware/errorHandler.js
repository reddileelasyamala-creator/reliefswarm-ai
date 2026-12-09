import { env } from '../config/env.js';

/**
 * Custom operational error for predictable HTTP responses.
 */
export class AppError extends Error {
  constructor(message, statusCode = 500, code = 'INTERNAL_ERROR', details = undefined) {
    super(message);
    this.name = 'AppError';
    this.statusCode = statusCode;
    this.code = code;
    this.details = details;
    this.isOperational = true;
    Error.captureStackTrace?.(this, this.constructor);
  }
}

/**
 * Handles unmatched API endpoints with a structured 404 response.
 */
export function notFoundHandler(req, _res, next) {
  next(
    new AppError(
      `Route not found: ${req.method} ${req.originalUrl}`,
      404,
      'ROUTE_NOT_FOUND'
    )
  );
}

/**
 * Centralized Express error handler.
 * Avoids leaking stack traces or sensitive internals in production.
 */
export function errorHandler(err, req, res, _next) {
  // Handle malformed JSON payloads from express.json()
  if (err instanceof SyntaxError && err.status === 400 && 'body' in err) {
    return res.status(400).json({
      success: false,
      error: {
        code: 'INVALID_JSON',
        message: 'Request body contains invalid JSON.',
      },
    });
  }

  const statusCode = err.statusCode && Number.isInteger(err.statusCode) ? err.statusCode : 500;
  const isServerError = statusCode >= 500;

  if (!env.isTest && isServerError) {
    console.error(`[ERROR] ${req.method} ${req.originalUrl}:`, err.message);
  }

  const payload = {
    success: false,
    error: {
      code: err.code || (isServerError ? 'INTERNAL_SERVER_ERROR' : 'REQUEST_ERROR'),
      message:
        isServerError && env.isProduction
          ? 'An unexpected internal server error occurred.'
          : err.message || 'An unexpected error occurred.',
    },
  };

  if (err.details) {
    payload.error.details = err.details;
  }

  return res.status(statusCode).json(payload);
}
