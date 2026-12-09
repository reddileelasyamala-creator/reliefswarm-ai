import { describe, it, expect, beforeEach } from 'vitest';
import request from 'supertest';
import app from '../server/src/app.js';
import { COLLECTIONS } from '../server/src/services/firestoreService.js';
import { createRecord, listRecords, resetMemoryStore } from '../server/src/services/dataStore.js';
import { CoordinatorAgent, CYCLE_STATUS } from '../server/src/agents/coordinatorAgent.js';
import { createTestActors } from './helpers/testAuth.js';

describe('Task 3 & 4 — Coordinator Idempotency, Failure Recovery & Delivery Integrity', () => {
  beforeEach(() => {
    resetMemoryStore();
  });

  it('prevents duplicate swarm deliveries via idempotency keys and active delivery checks', async () => {
    const { adminToken } = await createTestActors();

    const first = await request(app)
      .post('/api/agents/coordinate')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ disasterId: 'dis-baseline-01', idempotencyKey: 'cycle-key-1' });
    expect(first.status).toBe(200);
    expect(first.body.data.createdDeliveries).toHaveLength(1);

    // Replay with same idempotencyKey returns cached result without duplicating deliveries
    const replay = await request(app)
      .post('/api/agents/coordinate')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ disasterId: 'dis-baseline-01', idempotencyKey: 'cycle-key-1' });
    expect(replay.status).toBe(200);
    expect(replay.body.data.idempotentReplay).toBe(true);

    // Second distinct cycle on same disaster detects existing active delivery and creates 0 duplicates
    const second = await request(app)
      .post('/api/agents/coordinate')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ disasterId: 'dis-baseline-01', idempotencyKey: 'cycle-key-2' });
    expect(second.status).toBe(200);
    expect(second.body.data.createdDeliveries).toHaveLength(0);
  });

  it('blocks concurrent RUNNING swarm cycle and safely recovers expired leases', async () => {
    // Simulate an active RUNNING cycle
    await createRecord(COLLECTIONS.SWARM_CYCLES, {
      id: 'cycle-active-1',
      cycleId: 'cycle-active-1',
      disasterId: 'dis-baseline-01',
      status: CYCLE_STATUS.RUNNING,
      leaseExpiresAtMs: Date.now() + 30_000,
    });

    const coordinator = new CoordinatorAgent();
    await expect(
      coordinator.execute({ disasterId: 'dis-baseline-01' })
    ).rejects.toMatchObject({ code: 'SWARM_CYCLE_IN_PROGRESS' });

    // Simulate an expired/interrupted RUNNING cycle -> must recover to FAILED and proceed
    resetMemoryStore();
    await createRecord(COLLECTIONS.SWARM_CYCLES, {
      id: 'cycle-stale-1',
      cycleId: 'cycle-stale-1',
      disasterId: 'dis-baseline-01',
      status: CYCLE_STATUS.RUNNING,
      leaseExpiresAtMs: Date.now() - 5000,
    });

    const recovered = await coordinator.execute({ disasterId: 'dis-baseline-01' });
    expect(recovered.status).toBe(CYCLE_STATUS.COMPLETED);

    const cycles = await listRecords(COLLECTIONS.SWARM_CYCLES);
    const stale = cycles.find((c) => c.id === 'cycle-stale-1');
    expect(stale.status).toBe(CYCLE_STATUS.FAILED);
  });

  it('secures manual delivery creation: rejects empty manifests, reserves atomically, prevents duplicate approval/completion', async () => {
    const { adminToken } = await createTestActors();

    // 1. Reject empty manifest
    const emptyRes = await request(app)
      .post('/api/deliveries')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ requestId: 'req-baseline-01', vehicleId: 'veh-trk-01', manifest: [] });
    expect(emptyRes.status).toBe(400);
    expect(emptyRes.body.error.code).toBe('EMPTY_MANIFEST');

    // 2. Reject undersized vehicle on manual creation (250 * 10kg = 2500kg > VAN 1500kg)
    const undersizedRes = await request(app)
      .post('/api/deliveries')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        requestId: 'req-baseline-01',
        vehicleId: 'veh-van-02',
        manifest: [{ inventoryId: 'inv-water-01', quantity: 250 }],
      });
    expect(undersizedRes.status).toBe(409);
    expect(undersizedRes.body.error.code).toBe('VEHICLE_UNSUITABLE');

    // 3. Valid manual creation reserves inventory atomically
    const validRes = await request(app)
      .post('/api/deliveries')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        requestId: 'req-baseline-01',
        vehicleId: 'veh-trk-01',
        manifest: [{ inventoryId: 'inv-water-01', quantity: 100 }],
      });
    expect(validRes.status).toBe(201);
    const delId = validRes.body.data.id;

    // Duplicate delivery for same active request blocked
    const dupReqRes = await request(app)
      .post('/api/deliveries')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        requestId: 'req-baseline-01',
        vehicleId: 'veh-van-02',
        manifest: [{ inventoryId: 'inv-water-01', quantity: 10 }],
      });
    expect(dupReqRes.status).toBe(409);
    expect(dupReqRes.body.error.code).toBe('DUPLICATE_ACTIVE_DELIVERY');

    // Approve once, second approve rejected
    const approve1 = await request(app)
      .post(`/api/deliveries/${delId}/approve`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({});
    expect(approve1.status).toBe(200);

    const approve2 = await request(app)
      .post(`/api/deliveries/${delId}/approve`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({});
    expect(approve2.status).toBe(409);
    expect(approve2.body.error.code).toBe('INVALID_APPROVAL_STATE');

    // Complete delivery once, duplicate completion rejected
    await request(app)
      .patch(`/api/deliveries/${delId}/status`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ status: 'in_transit' });

    const comp1 = await request(app)
      .patch(`/api/deliveries/${delId}/status`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ status: 'delivered' });
    expect(comp1.status).toBe(200);

    const comp2 = await request(app)
      .patch(`/api/deliveries/${delId}/status`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ status: 'delivered' });
    expect(comp2.status).toBe(409);
    expect(comp2.body.error.code).toBe('DUPLICATE_DELIVERY_COMPLETION');
  });
});
