import crypto from 'crypto';
import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '../../..');

// Load root .env if present (does not override platform-injected env vars like Cloud Run)
dotenv.config({ path: path.join(rootDir, '.env') });

const parseAllowedOrigins = (rawOrigins) => {
  if (!rawOrigins) {
    return [
      'http://localhost:5173',
      'http://127.0.0.1:5173',
      'http://localhost:8080',
      'http://127.0.0.1:8080',
    ];
  }
  return rawOrigins
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);
};

// Ephemeral fallback secret ONLY for local dev/test; production should provide AUTH_SECRET
const runtimeFallbackAuthSecret = crypto.randomBytes(32).toString('hex');

export const env = {
  nodeEnv: process.env.NODE_ENV || 'development',
  isProduction: process.env.NODE_ENV === 'production',
  isTest: process.env.NODE_ENV === 'test',
  port: Number(process.env.PORT) || 8080,
  allowedOrigins: parseAllowedOrigins(process.env.CLIENT_ORIGIN),

  // Authentication & initial admin bootstrap (server-side only; never default admin credentials)
  authSecret: process.env.AUTH_SECRET || runtimeFallbackAuthSecret,
  authSecretConfigured: Boolean(process.env.AUTH_SECRET),
  authTokenTtlSeconds: Number(process.env.AUTH_TOKEN_TTL_SECONDS) || 28800,
  adminBootstrapToken: process.env.ADMIN_BOOTSTRAP_TOKEN || '',
  bootstrapAdminEmail: process.env.BOOTSTRAP_ADMIN_EMAIL || '',
  bootstrapAdminPassword: process.env.BOOTSTRAP_ADMIN_PASSWORD || '',

  // Gemini API (server-side only)
  geminiEnabled: process.env.GEMINI_ENABLED !== 'false',
  geminiApiKey: process.env.GEMINI_API_KEY || '',
  geminiModel: process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite',

  // Firebase Admin SDK (server-side only)
  firebaseServiceAccountPath: process.env.FIREBASE_SERVICE_ACCOUNT_PATH || '',
  firebaseProjectId: process.env.FIREBASE_PROJECT_ID || '',
  firebaseClientEmail: process.env.FIREBASE_CLIENT_EMAIL || '',
  firebasePrivateKey: process.env.FIREBASE_PRIVATE_KEY
    ? process.env.FIREBASE_PRIVATE_KEY.replace(/\\n/g, '\n')
    : '',

  // Google Maps server-side API key
  googleMapsServerApiKey: process.env.GOOGLE_MAPS_SERVER_API_KEY || '',

  // Paths
  rootDir,
  clientDistDir: path.join(rootDir, 'client', 'dist'),
};
