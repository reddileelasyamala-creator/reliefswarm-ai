import { describe, it, expect, beforeEach } from 'vitest';
import request from 'supertest';
import app from '../server/src/app.js';
import { resetMemoryStore } from '../server/src/services/dataStore.js';
import { createTestActors } from './helpers/testAuth.js';

describe('API Health & Agents Endpoints', () => {
  beforeEach(() => {
    resetMemoryStore();
  });

  it('GET /api/health returns 200 and integration readiness status publicly', async () => {
    const res = await request(app).get('/api/health');

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.status).toBe('ok');
    expect(res.body.service).toBe('reliefswarm-ai-api');
    expect(res.body.integrations).toBeDefined();
    expect(res.body.integrations.firestore).toHaveProperty('configured');
    expect(res.body.integrations.gemini).toHaveProperty('configured');
    expect(res.body.integrations).toHaveProperty('mapsServerConfigured');
  });

  it('GET /api/agents returns all 7 agents when authenticated', async () => {
    const { viewerToken } = await createTestActors();
    const res = await request(app)
      .get('/api/agents')
      .set('Authorization', `Bearer ${viewerToken}`);

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.count).toBe(7);
    expect(res.body.data).toHaveLength(7);
    expect(res.body.data.map((a) => a.id)).toContain('coordinator');
  });
});
