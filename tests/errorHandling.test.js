import { describe, it, expect, beforeEach } from 'vitest';
import request from 'supertest';
import app from '../server/src/app.js';
import { resetMemoryStore } from '../server/src/services/dataStore.js';
import { createTestActors } from './helpers/testAuth.js';

describe('Server Error Handling & Validation Middleware', () => {
  beforeEach(() => {
    resetMemoryStore();
  });

  it('returns structured 404 JSON for unknown API routes', async () => {
    const res = await request(app).get('/api/unknown-resource');

    expect(res.status).toBe(404);
    expect(res.body.success).toBe(false);
    expect(res.body.error.code).toBe('ROUTE_NOT_FOUND');
  });

  it('returns 400 VALIDATION_ERROR when required request fields are missing', async () => {
    const { adminToken } = await createTestActors();
    const res = await request(app)
      .post('/api/disasters')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ title: 'Flood' });

    expect(res.status).toBe(400);
    expect(res.body.success).toBe(false);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
    expect(Array.isArray(res.body.error.details)).toBe(true);
    expect(res.body.error.details.length).toBeGreaterThan(0);
  });

  it('returns 400 INVALID_JSON on malformed JSON payload', async () => {
    const res = await request(app)
      .post('/api/disasters')
      .set('Content-Type', 'application/json')
      .send('{"title": broken_json');

    expect(res.status).toBe(400);
    expect(res.body.success).toBe(false);
    expect(res.body.error.code).toBe('INVALID_JSON');
  });

  it('blocks disallowed CORS origins with 403 CORS_FORBIDDEN', async () => {
    const res = await request(app)
      .get('/api/health')
      .set('Origin', 'https://untrusted.example.com');

    expect(res.status).toBe(403);
    expect(res.body.success).toBe(false);
    expect(res.body.error.code).toBe('CORS_FORBIDDEN');
  });
});
