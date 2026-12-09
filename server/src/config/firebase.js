import admin from 'firebase-admin';
import fs from 'fs';
import path from 'path';
import { env } from './env.js';

let firestoreInstance = null;
let firebaseStatus = {
  configured: false,
  mode: 'unconfigured',
  error: null,
};

/**
 * Initializes Firebase Admin SDK once using one of:
 * 1. Explicit service account JSON file path (local dev)
 * 2. Inline project/clientEmail/privateKey env vars
 * 3. Google Cloud Application Default Credentials (Cloud Run)
 */
export function initFirebase() {
  if (process.env.NODE_ENV === 'test' && process.env.ALLOW_LIVE_FIRESTORE_IN_TEST !== 'true') {
    firebaseStatus = {
      configured: false,
      mode: 'test-isolated',
      error: null,
    };
    return { db: null, status: firebaseStatus };
  }

  if (admin.apps.length > 0) {
    firestoreInstance = admin.firestore();
    return { db: firestoreInstance, status: firebaseStatus };
  }

  try {
    if (env.firebaseServiceAccountPath) {
      const resolvedPath = path.isAbsolute(env.firebaseServiceAccountPath)
        ? env.firebaseServiceAccountPath
        : path.resolve(env.rootDir, env.firebaseServiceAccountPath);

      if (!fs.existsSync(resolvedPath)) {
        firebaseStatus = {
          configured: false,
          mode: 'missing-credentials-file',
          error: 'Configured Firebase service account file was not found.',
        };
        return { db: null, status: firebaseStatus };
      }

      const serviceAccount = JSON.parse(fs.readFileSync(resolvedPath, 'utf8'));
      admin.initializeApp({
        credential: admin.credential.cert(serviceAccount),
        projectId: serviceAccount.project_id || env.firebaseProjectId || undefined,
      });
      firestoreInstance = admin.firestore();
      firebaseStatus = { configured: true, mode: 'service-account-file', error: null };
    } else if (env.firebaseProjectId && env.firebaseClientEmail && env.firebasePrivateKey) {
      admin.initializeApp({
        credential: admin.credential.cert({
          projectId: env.firebaseProjectId,
          clientEmail: env.firebaseClientEmail,
          privateKey: env.firebasePrivateKey,
        }),
        projectId: env.firebaseProjectId,
      });
      firestoreInstance = admin.firestore();
      firebaseStatus = { configured: true, mode: 'inline-env-credentials', error: null };
    } else if (env.isProduction && process.env.K_SERVICE) {
      // Running on Google Cloud Run with attached service account ADC
      admin.initializeApp({
        credential: admin.credential.applicationDefault(),
        projectId: env.firebaseProjectId || undefined,
      });
      firestoreInstance = admin.firestore();
      firebaseStatus = { configured: true, mode: 'application-default', error: null };
    } else {
      firebaseStatus = {
        configured: false,
        mode: 'unconfigured',
        error: null,
      };
    }
  } catch (err) {
    firebaseStatus = {
      configured: false,
      mode: 'error',
      error: err.message,
    };
  }

  return { db: firestoreInstance, status: firebaseStatus };
}

export function getFirestoreDb() {
  if (!firestoreInstance && firebaseStatus.mode === 'unconfigured') {
    initFirebase();
  }
  return firestoreInstance;
}

export function getFirebaseStatus() {
  return {
    configured: firebaseStatus.configured,
    mode: firebaseStatus.mode,
  };
}
