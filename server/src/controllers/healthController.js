import { env } from '../config/env.js';
import { getDatabaseHealth } from '../services/firestoreService.js';
import { getGeminiHealth } from '../services/geminiService.js';
import { getStorageMode } from '../services/dataStore.js';

/**
 * GET /api/health
 * Reports service liveness and configuration readiness of external integrations.
 */
export function getHealth(_req, res) {
  res.status(200).json({
    success: true,
    status: 'ok',
    service: 'reliefswarm-ai-api',
    storageMode: getStorageMode(),
    environment: env.nodeEnv,
    timestamp: new Date().toISOString(),
    uptimeSeconds: Math.floor(process.uptime()),
    integrations: {
      firestore: getDatabaseHealth(),
      gemini: getGeminiHealth(),
      mapsServerConfigured: Boolean(
        env.googleMapsServerApiKey &&
          env.googleMapsServerApiKey !== 'your_google_maps_server_api_key_here'
      ),
    },
  });
}
