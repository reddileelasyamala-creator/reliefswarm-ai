import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import fs from 'fs';
import { env } from './config/env.js';
import { initFirebase } from './config/firebase.js';
import { ensureEnvAdminBootstrapped } from './services/authService.js';
import apiRoutes from './routes/index.js';
import { requestLogger } from './middleware/requestLogger.js';
import { AppError, errorHandler, notFoundHandler } from './middleware/errorHandler.js';

export function createApp() {
  const app = express();

  // Initialize Firebase Admin SDK safely (non-blocking if credentials are not configured yet)
  initFirebase();

  // Bootstrap initial admin ONLY if explicitly configured via env vars (never hardcoded)
  ensureEnvAdminBootstrapped().catch((err) => {
    if (!env.isTest) {
      console.error('[AUTH] Admin bootstrap warning:', err.message);
    }
  });

  app.disable('x-powered-by');
  app.use(
    helmet({
      contentSecurityPolicy: false,
    })
  );

  // Safe CORS configuration restricted to configured origins
  app.use(
    cors({
      origin(origin, callback) {
        if (!origin || env.allowedOrigins.includes(origin)) {
          return callback(null, true);
        }
        return callback(new AppError('Origin not allowed by CORS policy.', 403, 'CORS_FORBIDDEN'));
      },
      credentials: true,
      methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
      allowedHeaders: ['Content-Type', 'Authorization', 'Idempotency-Key'],
    })
  );

  app.use(express.json({ limit: '1mb' }));
  app.use(express.urlencoded({ extended: true }));
  app.use(requestLogger);

  // Mount API routes
  app.use('/api', apiRoutes);

  // Handle unmatched /api/* routes before SPA fallback
  app.use('/api', notFoundHandler);

  // Serve built React frontend as a single deployable app (Cloud Run)
  if (env.isProduction && !process.env.VERCEL && fs.existsSync(env.clientDistDir)) {
    app.use(express.static(env.clientDistDir));

    app.get('/{*splat}', (_req, res) => {
      res.sendFile('index.html', { root: env.clientDistDir });
    });
  } else {
    app.use(notFoundHandler);
  }

  // Centralized error handling middleware
  app.use(errorHandler);

  return app;
}

const app = createApp();
export default app;
