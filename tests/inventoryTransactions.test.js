import { describe, it, expect, beforeEach } from 'vitest';
import request from 'supertest';
import app from '../server/src/app.js';
import { resetMemoryStore } from '../server/src/services/dataStore.js';
import {
  adjustInventoryAtomic,
  deductDeliveredInventoryInTx,
  releaseInventoryAtomic,
  reserveInventoryAtomic,
} from '../server/src/services/inventoryService.js';
import { runTransaction } from '../server/src/services/dataStore.js';
import { createTestActors } from './helpers/testAuth.js';

describe('Task 1 & 7 — Inventory Transaction Safety & Data Consistency', () => {
  beforeEach(() => {
    resetMemoryStore();
  });

  it('reserves, releases, and completes delivery deductions while maintaining Total - Reserved = Available', async () => {
    // Baseline inv-water-01 has totalStock=600, reserved=0, available=600
    const res1 = await reserveInventoryAtomic({
      items: [{ inventoryId: 'inv-water-01', quantity: 150 }],
      referenceId: 'del-test-1',
      idempotencyKey: 'idem-res-1',
    });
    expect(res1.manifest[0].quantity).toBe(150);

    // Idempotency replay should not double-reserve
    const replay = await reserveInventoryAtomic({
      items: [{ inventoryId: 'inv-water-01', quantity: 150 }],
      referenceId: 'del-test-1',
      idempotencyKey: 'idem-res-1',
    });
    expect(replay.idempotentReplay).toBe(true);

    // Release 50 back
    await releaseInventoryAtomic({
      items: [{ inventoryId: 'inv-water-01', quantity: 50 }],
      referenceId: 'del-test-1',
    });

    // Deduct remaining 100 on delivery completion
    await runTransaction((tx) =>
      deductDeliveredInventoryInTx(tx, {
        items: [{ inventoryId: 'inv-water-01', quantity: 100 }],
        referenceId: 'del-test-1',
      })
    );

    const { adminToken } = await createTestActors();
    const invRes = await request(app)
      .get('/api/inventory')
      .set('Authorization', `Bearer ${adminToken}`);

    const water = invRes.body.data.find((i) => i.id === 'inv-water-01');
    expect(water.totalStock).toBe(500);
    expect(water.quantityReserved).toBe(0);
    expect(water.quantityAvailable).toBe(500);
  });

  it('rejects insufficient stock and concurrent over-reservations without negative stock', async () => {
    // inv-kit-01 has 90 units total. Two concurrent requests for 60 units each must allow only ONE.
    const results = await Promise.allSettled([
      reserveInventoryAtomic({
        items: [{ inventoryId: 'inv-kit-01', quantity: 60 }],
        referenceId: 'del-race-a',
      }),
      reserveInventoryAtomic({
        items: [{ inventoryId: 'inv-kit-01', quantity: 60 }],
        referenceId: 'del-race-b',
      }),
    ]);

    const fulfilled = results.filter((r) => r.status === 'fulfilled');
    const rejected = results.filter((r) => r.status === 'rejected');

    expect(fulfilled).toHaveLength(1);
    expect(rejected).toHaveLength(1);
    expect(rejected[0].reason.code).toBe('INSUFFICIENT_INVENTORY');

    // Negative stock prevention on manual adjustment below reserved (60)
    await expect(
      adjustInventoryAtomic({ id: 'inv-kit-01', totalStock: 40 })
    ).rejects.toMatchObject({ code: 'NEGATIVE_STOCK_PREVENTED' });
  });

  it('guarantees Overview resource availability equals sum of Inventory category availabilities', async () => {
    const { adminToken } = await createTestActors();

    // Add items in 'shelter' and 'medical' (normalized to medicine) to confirm zero category mismatch
    await request(app)
      .post('/api/inventory')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ itemName: 'Emergency Tents', category: 'shelter', quantityAvailable: 75 });

    await request(app)
      .post('/api/inventory')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ itemName: 'Trauma Bandages', category: 'medical', quantityAvailable: 35 });

    const [overviewRes, inventoryRes] = await Promise.all([
      request(app).get('/api/overview').set('Authorization', `Bearer ${adminToken}`),
      request(app).get('/api/inventory').set('Authorization', `Bearer ${adminToken}`),
    ]);

    const overviewAvail = overviewRes.body.data.stats.totalAvailableUnits;
    const invSummaryAvail = inventoryRes.body.summary.totalAvailable;
    const sumByCategory = inventoryRes.body.summary.byCategory.reduce(
      (sum, cat) => sum + cat.available,
      0
    );

    expect(overviewAvail).toBe(invSummaryAvail);
    expect(sumByCategory).toBe(invSummaryAvail);
  });
});
