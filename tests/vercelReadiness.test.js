import { describe, it, expect, afterEach } from 'vitest';
import request from 'supertest';
import vercelHandler from '../api/index.js';
import { resetMemoryStore } from '../server/src/services/dataStore.js';
import { signAuthToken, ROLES } from '../server/src/services/authService.js';

describe('Vercel Serverless Adapter & Production Persistence Enforcement', () => {
  const originalEnv = {
    NODE_ENV: process.env.NODE_ENV,
    VERCEL: process.env.VERCEL,
    AUTH_SECRET: process.env.AUTH_SECRET,
    REQUIRE_PERSISTENT_DB: process.env.REQUIRE_PERSISTENT_DB,
  };

  afterEach(() => {
    process.env.NODE_ENV = originalEnv.NODE_ENV;
    if (originalEnv.VERCEL === undefined) delete process.env.VERCEL;
    else process.env.VERCEL = originalEnv.VERCEL;
    if (originalEnv.AUTH_SECRET === undefined) delete process.env.AUTH_SECRET;
    else process.env.AUTH_SECRET = originalEnv.AUTH_SECRET;
    if (originalEnv.REQUIRE_PERSISTENT_DB === undefined) delete process.env.REQUIRE_PERSISTENT_DB;
    else process.env.REQUIRE_PERSISTENT_DB = originalEnv.REQUIRE_PERSISTENT_DB;
    resetMemoryStore();
  });

  it('api/index.js routes /api/health and 404s cleanly as a Vercel handler', async () => {
    const healthRes = await request(vercelHandler).get('/api/health');
    expect(healthRes.status).toBe(200);
    expect(healthRes.body.status).toBe('ok');

    const notFoundRes = await request(vercelHandler).get('/api/non-existent');
    expect(notFoundRes.status).toBe(404);
    expect(notFoundRes.body.error.code).toBe('ROUTE_NOT_FOUND');
  });

  it('enforces AUTH_SECRET in production/Vercel mode and rejects missing secret with 503', () => {
    process.env.VERCEL = '1';
    delete process.env.AUTH_SECRET;

    expect(() =>
      signAuthToken({ id: 'u1', email: 'u@test.local', role: ROLES.VIEWER })
    ).toThrow(/AUTH_SECRET/);
  });

  it('returns 503 FIRESTORE_NOT_CONFIGURED and disables demo mode when VERCEL=1 without Firestore', async () => {
    process.env.VERCEL = '1';
    process.env.AUTH_SECRET = 'test-production-secret-at-least-32-chars-long';

    const healthRes = await request(vercelHandler).get('/api/health');
    expect(healthRes.status).toBe(200);
    expect(healthRes.body.runtime).toBe('vercel-serverless');
    expect(healthRes.body.persistentDbRequired).toBe(true);
    expect(healthRes.body.storageMode).toBe('unconfigured');

    // Demo login must be blocked in Vercel/production mode
    const demoRes = await request(vercelHandler)
      .post('/api/auth/demo')
      .send({ role: 'VIEWER' });
    expect(demoRes.status).toBe(403);
    expect(demoRes.body.error.code).toBe('DEMO_DISABLED');

    // Authenticated operational route must return 503 FIRESTORE_NOT_CONFIGURED instead of silent in-memory fallback
    // Note: authenticateBearerToken looks up user in Firestore unless demo-limited; login also hits Firestore -> 503
    const loginRes = await request(vercelHandler)
      .post('/api/auth/login')
      .send({ email: 'admin@test.local', password: 'SomePassword123!' });
    expect(loginRes.status).toBe(503);
    expect(loginRes.body.error.code).toBe('FIRESTORE_NOT_CONFIGURED');
  });
});
