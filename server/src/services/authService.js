import crypto from 'crypto';
import admin from 'firebase-admin';
import { env } from '../config/env.js';
import { COLLECTIONS, isFirestoreActive } from './firestoreService.js';
import { createRecord, generateId, getRecordById, isPersistentDbRequired, listRecords, updateRecord } from './dataStore.js';
import { AppError } from '../middleware/errorHandler.js';

export function getEffectiveAuthSecret() {
  const configured =
    process.env.AUTH_SECRET || (env.authSecretConfigured ? env.authSecret : '');
  const prodOrVercel =
    process.env.NODE_ENV === 'production' || process.env.VERCEL === '1';

  if (prodOrVercel && String(configured).trim().length < 16) {
    throw new AppError(
      'AUTH_SECRET (minimum 16 characters) must be configured in production.',
      503,
      'AUTH_NOT_CONFIGURED'
    );
  }

  return configured || env.authSecret;
}

export const ROLES = Object.freeze({
  ADMIN: 'ADMIN',
  OPERATOR: 'OPERATOR',
  VIEWER: 'VIEWER',
});

const VALID_ROLES = Object.values(ROLES);

function base64UrlEncode(input) {
  return Buffer.from(input)
    .toString('base64')
    .replace(/=/g, '')
    .replace(/\+/g, '-')
    .replace(/\//g, '_');
}

function base64UrlDecode(str) {
  const padded = str + '='.repeat((4 - (str.length % 4)) % 4);
  return Buffer.from(padded.replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString('utf8');
}

export function hashPassword(password) {
  if (!password || String(password).length < 8) {
    throw new AppError('Password must be at least 8 characters.', 400, 'WEAK_PASSWORD');
  }
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(String(password), salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password, storedHash) {
  if (!storedHash || !storedHash.includes(':')) return false;
  const [salt, keyHex] = storedHash.split(':');
  const keyBuf = Buffer.from(keyHex, 'hex');
  const derivedBuf = crypto.scryptSync(String(password), salt, 64);
  if (keyBuf.length !== derivedBuf.length) return false;
  return crypto.timingSafeEqual(keyBuf, derivedBuf);
}

export function signAuthToken(userPayload) {
  const nowSec = Math.floor(Date.now() / 1000);
  const header = base64UrlEncode(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const payload = base64UrlEncode(
    JSON.stringify({
      sub: userPayload.id,
      email: userPayload.email,
      role: userPayload.role,
      canApproveDispatches: Boolean(userPayload.canApproveDispatches),
      tokenType: userPayload.tokenType || 'user',
      iat: nowSec,
      exp: nowSec + env.authTokenTtlSeconds,
    })
  );
  const signingInput = `${header}.${payload}`;
  const signature = base64UrlEncode(
    crypto.createHmac('sha256', getEffectiveAuthSecret()).update(signingInput).digest()
  );
  return `${signingInput}.${signature}`;
}

export function verifySignedToken(token) {
  const parts = String(token || '').split('.');
  if (parts.length !== 3) {
    throw new AppError('Malformed authentication token.', 401, 'INVALID_TOKEN');
  }
  const [header, payload, signature] = parts;
  const signingInput = `${header}.${payload}`;
  const expectedSig = base64UrlEncode(
    crypto.createHmac('sha256', getEffectiveAuthSecret()).update(signingInput).digest()
  );

  const sigBuf = Buffer.from(signature);
  const expBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    throw new AppError('Invalid authentication signature.', 401, 'INVALID_TOKEN');
  }

  const decoded = JSON.parse(base64UrlDecode(payload));
  const nowSec = Math.floor(Date.now() / 1000);
  if (!decoded.exp || decoded.exp < nowSec) {
    throw new AppError('Authentication token has expired.', 401, 'TOKEN_EXPIRED');
  }

  return decoded;
}

export function sanitizeUser(user) {
  if (!user) return null;
  const { passwordHash: _ignored, ...safe } = user;
  return safe;
}

export async function authenticateBearerToken(token) {
  // 1. Try server-signed HMAC JWT first
  try {
    const claims = verifySignedToken(token);

    if (claims.tokenType === 'demo-limited') {
      if (isFirestoreActive()) {
        throw new AppError('Demo tokens are disabled in live Firestore mode.', 401, 'DEMO_DISABLED');
      }
      // Demo tokens are strictly capped at VIEWER or OPERATOR (never ADMIN)
      const safeRole = claims.role === ROLES.OPERATOR ? ROLES.OPERATOR : ROLES.VIEWER;
      return {
        id: claims.sub,
        email: claims.email,
        displayName: safeRole === ROLES.OPERATOR ? 'Demo Field Operator' : 'Demo Read-Only Viewer',
        role: safeRole,
        canApproveDispatches: false,
        isDemo: true,
      };
    }

    const user = await getRecordById(COLLECTIONS.USERS, claims.sub);
    if (!user || !user.active) {
      throw new AppError('User account is inactive or no longer exists.', 401, 'USER_INACTIVE');
    }

    return {
      id: user.id,
      email: user.email,
      displayName: user.displayName,
      role: VALID_ROLES.includes(user.role) ? user.role : ROLES.VIEWER,
      canApproveDispatches:
        user.role === ROLES.ADMIN ? true : Boolean(user.canApproveDispatches),
    };
  } catch (jwtErr) {
    // 2. If Firebase Auth is configured, try verifying as a Firebase ID Token
    if (admin.apps.length > 0) {
      try {
        const decodedFirebase = await admin.auth().verifyIdToken(token);
        const users = await listRecords(COLLECTIONS.USERS);
        const matched = users.find(
          (u) => u.id === decodedFirebase.uid || u.email === decodedFirebase.email
        );

        if (matched && !matched.active) {
          throw new AppError('User account is disabled.', 401, 'USER_INACTIVE');
        }

        const role =
          matched && VALID_ROLES.includes(matched.role) ? matched.role : ROLES.VIEWER;

        return {
          id: matched?.id || decodedFirebase.uid,
          email: decodedFirebase.email || matched?.email || 'firebase-user',
          displayName: matched?.displayName || decodedFirebase.name || 'Firebase User',
          role,
          canApproveDispatches:
            role === ROLES.ADMIN ? true : Boolean(matched?.canApproveDispatches),
        };
      } catch {
        throw new AppError('Invalid or expired authentication token.', 401, 'INVALID_TOKEN');
      }
    }

    if (jwtErr instanceof AppError) throw jwtErr;
    throw new AppError('Invalid authentication token.', 401, 'INVALID_TOKEN');
  }
}

export async function loginWithPassword({ email, password }) {
  const normalizedEmail = String(email || '').trim().toLowerCase();
  const users = await listRecords(COLLECTIONS.USERS);
  const user = users.find((u) => String(u.email || '').toLowerCase() === normalizedEmail);

  if (!user || !user.active || !verifyPassword(password, user.passwordHash)) {
    throw new AppError('Invalid email or password.', 401, 'INVALID_CREDENTIALS');
  }

  const token = signAuthToken({
    id: user.id,
    email: user.email,
    role: user.role,
    canApproveDispatches:
      user.role === ROLES.ADMIN ? true : Boolean(user.canApproveDispatches),
    tokenType: 'user',
  });

  return {
    token,
    user: sanitizeUser(user),
  };
}

export async function createUserAccount({
  email,
  password,
  displayName,
  role = ROLES.VIEWER,
  canApproveDispatches = false,
}) {
  const normalizedEmail = String(email || '').trim().toLowerCase();
  const normalizedRole = String(role || ROLES.VIEWER).toUpperCase();
  if (!VALID_ROLES.includes(normalizedRole)) {
    throw new AppError(`Invalid role: ${role}`, 400, 'INVALID_ROLE');
  }

  const existing = await listRecords(COLLECTIONS.USERS);
  if (existing.some((u) => String(u.email || '').toLowerCase() === normalizedEmail)) {
    throw new AppError('A user with this email already exists.', 409, 'USER_EXISTS');
  }

  const now = new Date().toISOString();
  const user = await createRecord(COLLECTIONS.USERS, {
    id: generateId('usr'),
    email: normalizedEmail,
    displayName: String(displayName || normalizedEmail).trim(),
    role: normalizedRole,
    canApproveDispatches:
      normalizedRole === ROLES.ADMIN ? true : Boolean(canApproveDispatches),
    passwordHash: hashPassword(password),
    active: true,
    createdAt: now,
    updatedAt: now,
  });

  return sanitizeUser(user);
}

export async function bootstrapInitialAdmin({ email, password, displayName, bootstrapToken }) {
  if (!env.adminBootstrapToken) {
    throw new AppError(
      'ADMIN_BOOTSTRAP_TOKEN is not configured on the server.',
      403,
      'BOOTSTRAP_DISABLED'
    );
  }

  const provided = Buffer.from(String(bootstrapToken || ''));
  const expected = Buffer.from(env.adminBootstrapToken);
  if (provided.length !== expected.length || !crypto.timingSafeEqual(provided, expected)) {
    throw new AppError('Invalid admin bootstrap token.', 403, 'INVALID_BOOTSTRAP_TOKEN');
  }

  const users = await listRecords(COLLECTIONS.USERS);
  if (users.some((u) => u.role === ROLES.ADMIN && u.active)) {
    throw new AppError(
      'An active administrator account already exists.',
      409,
      'ADMIN_ALREADY_EXISTS'
    );
  }

  const adminUser = await createUserAccount({
    email,
    password,
    displayName: displayName || 'Primary Command Admin',
    role: ROLES.ADMIN,
    canApproveDispatches: true,
  });

  const token = signAuthToken({
    id: adminUser.id,
    email: adminUser.email,
    role: ROLES.ADMIN,
    canApproveDispatches: true,
    tokenType: 'user',
  });

  return { token, user: adminUser };
}

export function issueDemoSessionToken(requestedRole = ROLES.VIEWER) {
  if (isFirestoreActive() || isPersistentDbRequired()) {
    throw new AppError(
      'Demo sessions are disabled in production or when live Cloud Firestore is active.',
      403,
      'DEMO_DISABLED'
    );
  }

  const normalized = String(requestedRole || ROLES.VIEWER).toUpperCase();
  if (normalized === ROLES.ADMIN) {
    throw new AppError(
      'Administrator accounts cannot be issued through demo login.',
      403,
      'ADMIN_DEMO_FORBIDDEN'
    );
  }

  const role = normalized === ROLES.OPERATOR ? ROLES.OPERATOR : ROLES.VIEWER;
  const user = {
    id: role === ROLES.OPERATOR ? 'demo-operator' : 'demo-viewer',
    email: role === ROLES.OPERATOR ? 'operator-demo@reliefswarm.local' : 'viewer-demo@reliefswarm.local',
    displayName: role === ROLES.OPERATOR ? 'Demo Field Operator' : 'Demo Read-Only Viewer',
    role,
    canApproveDispatches: false,
    isDemo: true,
  };

  const token = signAuthToken({
    ...user,
    tokenType: 'demo-limited',
  });

  return { token, user };
}

export async function updateUserAccount(id, updates) {
  const existing = await getRecordById(COLLECTIONS.USERS, id);
  if (!existing) {
    throw new AppError('User not found.', 404, 'USER_NOT_FOUND');
  }

  const nextRole = updates.role ? String(updates.role).toUpperCase() : existing.role;
  if (!VALID_ROLES.includes(nextRole)) {
    throw new AppError(`Invalid role: ${updates.role}`, 400, 'INVALID_ROLE');
  }

  const merged = await updateRecord(COLLECTIONS.USERS, id, {
    ...(updates.displayName ? { displayName: String(updates.displayName).trim() } : {}),
    role: nextRole,
    ...(updates.canApproveDispatches !== undefined
      ? {
          canApproveDispatches:
            nextRole === ROLES.ADMIN ? true : Boolean(updates.canApproveDispatches),
        }
      : {}),
    ...(updates.active !== undefined ? { active: Boolean(updates.active) } : {}),
    updatedAt: new Date().toISOString(),
  });

  return sanitizeUser(merged);
}

/**
 * Optionally initializes the first admin ONLY if explicit environment credentials
 * (BOOTSTRAP_ADMIN_EMAIL + BOOTSTRAP_ADMIN_PASSWORD) were provided by the deployer
 * and no active admin exists yet. Never uses hardcoded fallback passwords.
 */
export async function ensureEnvAdminBootstrapped() {
  if (!env.bootstrapAdminEmail || !env.bootstrapAdminPassword) {
    return null;
  }
  const users = await listRecords(COLLECTIONS.USERS);
  if (users.some((u) => u.role === ROLES.ADMIN && u.active)) {
    return null;
  }
  return createUserAccount({
    email: env.bootstrapAdminEmail,
    password: env.bootstrapAdminPassword,
    displayName: 'Configured System Admin',
    role: ROLES.ADMIN,
    canApproveDispatches: true,
  });
}
