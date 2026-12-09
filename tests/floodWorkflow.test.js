import { describe, it, expect, beforeEach } from 'vitest';
import request from 'supertest';
import app from '../server/src/app.js';
import { resetMemoryStore } from '../server/src/services/dataStore.js';
import { createTestActors } from './helpers/testAuth.js';

describe('Phase 4 & 5 Integration — Complete Simulated Flood Workflow & Human Approval', () => {
  beforeEach(() => {
    resetMemoryStore();
  });

  it('executes complete flood simulation -> swarm -> human reject/approve -> delivered with consistent inventory', async () => {
    const { adminToken, approverToken } = await createTestActors();

    // 1. Capture baseline inventory totals (totalStock = available + reserved)
    const invBefore = await request(app)
      .get('/api/inventory')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(invBefore.status).toBe(200);
    const totalBeforeById = new Map(invBefore.body.data.map((i) => [i.id, i.totalStock]));

    // 2. Trigger simulated flood emergency + 7-agent swarm cycle
    const simRes = await request(app)
      .post('/api/simulation/flood')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ runSwarm: true });
    expect(simRes.status).toBe(201);
    expect(simRes.body.isSimulated).toBe(true);
    expect(simRes.body.data.disaster.type).toBe('flood');
    expect(simRes.body.data.swarmResult.steps).toHaveLength(6);

    const createdDeliveries = simRes.body.data.swarmResult.createdDeliveries;
    expect(createdDeliveries.length).toBeGreaterThanOrEqual(2);
    const firstDelivery = createdDeliveries[0];
    const secondDelivery = createdDeliveries[1];
    expect(firstDelivery.status).toBe('pending');
    expect(firstDelivery.approvalStatus).toBe('pending');

    // 3. Enforce human approval gate: unapproved delivery cannot jump to in_transit
    const blockedDispatch = await request(app)
      .patch(`/api/deliveries/${firstDelivery.id}/status`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ status: 'in_transit' });
    expect(blockedDispatch.status).toBe(403);
    expect(blockedDispatch.body.error.code).toBe('HUMAN_APPROVAL_REQUIRED');

    // 4. Reject second delivery and verify reserved inventory is released cleanly
    const rejectRes = await request(app)
      .post(`/api/deliveries/${secondDelivery.id}/reject`)
      .set('Authorization', `Bearer ${approverToken}`)
      .send({ note: 'Re-allocating to primary camp' });
    expect(rejectRes.status).toBe(200);
    expect(rejectRes.body.data.status).toBe('rejected');

    // 5. Approve first delivery -> mark in_transit -> confirm delivered
    const approveRes = await request(app)
      .post(`/api/deliveries/${firstDelivery.id}/approve`)
      .set('Authorization', `Bearer ${approverToken}`)
      .send({ note: 'Verified road bypass, cleared for dispatch' });
    expect(approveRes.status).toBe(200);
    expect(['approved', 'assigned']).toContain(approveRes.body.data.status);

    const transitRes = await request(app)
      .patch(`/api/deliveries/${firstDelivery.id}/status`)
      .set('Authorization', `Bearer ${approverToken}`)
      .send({ status: 'in_transit' });
    expect(transitRes.status).toBe(200);
    expect(transitRes.body.data.status).toBe('in_transit');

    const deliveredRes = await request(app)
      .patch(`/api/deliveries/${firstDelivery.id}/status`)
      .set('Authorization', `Bearer ${approverToken}`)
      .send({ status: 'delivered' });
    expect(deliveredRes.status).toBe(200);
    expect(deliveredRes.body.data.status).toBe('delivered');

    // 6. Verify inventory math consistency:
    // totalBefore === item.totalStock + consumedFromFirstDelivery
    // AND item.quantityAvailable === item.totalStock - item.quantityReserved
    const invAfter = await request(app)
      .get('/api/inventory')
      .set('Authorization', `Bearer ${adminToken}`);
    const deliveredQtyByInv = new Map();
    for (const item of firstDelivery.manifest) {
      deliveredQtyByInv.set(
        item.inventoryId,
        (deliveredQtyByInv.get(item.inventoryId) || 0) + item.quantity
      );
    }

    for (const item of invAfter.body.data) {
      const initialTotal = totalBeforeById.get(item.id);
      const consumed = deliveredQtyByInv.get(item.id) || 0;
      expect(item.totalStock + consumed).toBe(initialTotal);
      expect(item.quantityAvailable).toBe(item.totalStock - item.quantityReserved);
    }

    // 7. Verify overview metrics match inventory summary and no secrets leak
    const overviewRes = await request(app)
      .get('/api/overview')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(overviewRes.status).toBe(200);
    expect(overviewRes.body.data.stats.deliveryStats.delivered).toBe(1);
    expect(overviewRes.body.data.stats.totalAvailableUnits).toBe(
      invAfter.body.summary.totalAvailable
    );
    expect(JSON.stringify(overviewRes.body)).not.toContain('PRIVATE_KEY');
  });
});
