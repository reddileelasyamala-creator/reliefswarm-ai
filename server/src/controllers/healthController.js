import { env } from '../config/env.js';
import { getDatabaseHealth } from '../services/firestoreService.js';
import { getGeminiHealth } from '../services/geminiService.js';
import { getStorageMode, isPersistentDbRequired } from '../services/dataStore.js';

/**
 * GET /api/health
 * Reports service liveness and configuration readiness of external integrations.
 */
export function getHealth(_req, res) {
  res.status(200).json({
    success: true,
    status: 'ok',
    service: 'reliefswarm-ai-api',
    runtime: process.env.VERCEL === '1' ? 'vercel-serverless' : 'node-express',
    storageMode: getStorageMode(),
    persistentDbRequired: isPersistentDbRequired(),
    environment: process.env.NODE_ENV || env.nodeEnv,
    timestamp: new Date().toISOString(),
    uptimeSeconds: Math.floor(process.uptime()),
    integrations: {
      firestore: getDatabaseHealth(),
      gemini: getGeminiHealth(),
      authSecretConfigured: Boolean(process.env.AUTH_SECRET || env.authSecretConfigured),
      mapsServerConfigured: Boolean(
        env.googleMapsServerApiKey &&
          env.googleMapsServerApiKey !== 'your_google_maps_server_api_key_here'
      ),
    },
  });
}
