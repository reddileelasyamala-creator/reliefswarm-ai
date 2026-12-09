import { describe, it, expect, beforeEach } from 'vitest';
import request from 'supertest';
import app from '../server/src/app.js';
import { resetMemoryStore } from '../server/src/services/dataStore.js';
import { createRateLimiter } from '../server/src/middleware/rateLimiter.js';
import { createTestActors } from './helpers/testAuth.js';

describe('Authentication, RBAC, and API Security', () => {
  beforeEach(() => {
    resetMemoryStore();
  });

  it('rejects unauthenticated requests to protected operational endpoints with 401', async () => {
    const overview = await request(app).get('/api/overview');
    const disasters = await request(app).post('/api/disasters').send({});
    const users = await request(app).get('/api/users');

    expect(overview.status).toBe(401);
    expect(disasters.status).toBe(401);
    expect(users.status).toBe(401);
  });

  it('ignores client-supplied role headers and forbids demo ADMIN elevation', async () => {
    const { viewerToken } = await createTestActors();

    const spoofed = await request(app)
      .post('/api/disasters')
      .set('Authorization', `Bearer ${viewerToken}`)
      .set('X-User-Role', 'ADMIN')
      .send({ title: 'Spoofed Disaster', type: 'flood', severity: 'critical' });

    expect(spoofed.status).toBe(403);
    expect(spoofed.body.error.code).toBe('FORBIDDEN');

    const demoAdmin = await request(app).post('/api/auth/demo').send({ role: 'ADMIN' });
    expect(demoAdmin.status).toBe(403);
    expect(demoAdmin.body.error.code).toBe('ADMIN_DEMO_FORBIDDEN');
  });

  it('enforces VIEWER read-only, OPERATOR scoped writes, and explicit approval authority', async () => {
    const { viewerToken, operatorToken, approverToken, adminToken } = await createTestActors();

    // Viewer can read overview, cannot create relief request
    const viewerRead = await request(app)
      .get('/api/overview')
      .set('Authorization', `Bearer ${viewerToken}`);
    expect(viewerRead.status).toBe(200);

    const viewerWrite = await request(app)
      .post('/api/requests')
      .set('Authorization', `Bearer ${viewerToken}`)
      .send({
        areaId: 'area-basin-01',
        urgency: 'high',
        items: [{ category: 'water', itemName: 'Water', quantity: 10, unit: 'packs' }],
      });
    expect(viewerWrite.status).toBe(403);

    // Operator can create relief request, cannot create inventory or disasters
    const opReq = await request(app)
      .post('/api/requests')
      .set('Authorization', `Bearer ${operatorToken}`)
      .send({
        areaId: 'area-basin-01',
        urgency: 'high',
        items: [{ category: 'water', itemName: 'Water', quantity: 10, unit: 'packs' }],
      });
    expect(opReq.status).toBe(201);

    const opInv = await request(app)
      .post('/api/inventory')
      .set('Authorization', `Bearer ${operatorToken}`)
      .send({ itemName: 'Blankets', category: 'shelter', quantityAvailable: 50 });
    expect(opInv.status).toBe(403);

    // Admin creates swarm cycle -> pending delivery
    const swarm = await request(app)
      .post('/api/agents/coordinate')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({});
    expect(swarm.status).toBe(200);
    const delId = swarm.body.data.createdDeliveries[0].id;

    // Unauthorized operator cannot approve dispatch
    const unauthApprove = await request(app)
      .post(`/api/deliveries/${delId}/approve`)
      .set('Authorization', `Bearer ${operatorToken}`)
      .send({ note: 'Trying without authority' });
    expect(unauthApprove.status).toBe(403);
    expect(unauthApprove.body.error.code).toBe('APPROVAL_AUTHORITY_REQUIRED');

    // Explicitly authorized operator CAN approve dispatch
    const authApprove = await request(app)
      .post(`/api/deliveries/${delId}/approve`)
      .set('Authorization', `Bearer ${approverToken}`)
      .send({ note: 'Authorized operator approval' });
    expect(authApprove.status).toBe(200);
    expect(authApprove.body.data.approvalStatus).toBe('approved');
  });

  it('ADMIN can create/list users and passwords are never exposed', async () => {
    const { adminToken, operatorToken } = await createTestActors();

    const forbiddenList = await request(app)
      .get('/api/users')
      .set('Authorization', `Bearer ${operatorToken}`);
    expect(forbiddenList.status).toBe(403);

    const usersRes = await request(app)
      .get('/api/users')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(usersRes.status).toBe(200);
    expect(JSON.stringify(usersRes.body)).not.toContain('passwordHash');
  });

  it('rate limiter enforces 429 RATE_LIMIT_EXCEEDED after threshold', () => {
    const limiter = createRateLimiter({ windowMs: 60_000, max: 2, keyPrefix: 'test' });
    const req = { ip: '127.0.0.1' };
    const res = { setHeader: () => {} };
    const errors = [];

    limiter(req, res, (e) => e && errors.push(e));
    limiter(req, res, (e) => e && errors.push(e));
    limiter(req, res, (e) => e && errors.push(e));

    expect(errors).toHaveLength(1);
    expect(errors[0].statusCode).toBe(429);
    expect(errors[0].code).toBe('RATE_LIMIT_EXCEEDED');
  });
});
