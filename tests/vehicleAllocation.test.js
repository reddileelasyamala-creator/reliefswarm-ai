import { describe, it, expect } from 'vitest';
import {
  calculateManifestWeightKg,
  VehicleAllocationAgent,
} from '../server/src/agents/vehicleAllocationAgent.js';

describe('Task 2 — Vehicle Allocation Safety & Capacity Validation', () => {
  it('allocates smallest suitable available vehicle when capacity is sufficient', async () => {
    const agent = new VehicleAllocationAgent();
    const res = await agent.run({
      allocations: [
        {
          requestId: 'req-1',
          areaId: 'area-1',
          areaName: 'Zone A',
          manifest: [{ category: 'water', quantity: 50 }], // 50 * 10kg = 500kg
        },
      ],
      vehicles: [
        { id: 'v-big', callSign: 'TRK-BIG', vehicleType: 'truck', capacityKg: 3500, status: 'available' },
        { id: 'v-fit', callSign: 'VAN-FIT', vehicleType: 'van', capacityKg: 1000, status: 'available' },
      ],
    });

    expect(res.output.proposals).toHaveLength(1);
    expect(res.output.proposals[0].vehicleId).toBe('v-fit');
    expect(res.output.proposals[0].estimatedPayloadKg).toBe(500);
    expect(res.output.unassigned).toHaveLength(0);
  });

  it('never proposes an undersized vehicle and returns clear unassigned explanation', async () => {
    const agent = new VehicleAllocationAgent();
    const manifest = [{ category: 'water', quantity: 300 }]; // 3000 kg
    expect(calculateManifestWeightKg(manifest)).toBe(3000);

    const res = await agent.run({
      allocations: [
        {
          requestId: 'req-heavy',
          areaId: 'area-1',
          areaName: 'Heavy Zone',
          manifest,
        },
      ],
      vehicles: [
        { id: 'v-small', callSign: 'VAN-SMALL', vehicleType: 'van', capacityKg: 1500, status: 'available' },
      ],
    });

    expect(res.output.proposals).toHaveLength(0);
    expect(res.output.unassigned).toHaveLength(1);
    expect(res.output.unassigned[0].reason).toContain('Insufficient vehicle capacity');
  });

  it('rejects unavailable vehicles and prevents duplicate active assignments', async () => {
    const agent = new VehicleAllocationAgent();
    const res = await agent.run({
      allocations: [
        {
          requestId: 'req-a',
          areaId: 'area-1',
          areaName: 'Zone A',
          manifest: [{ category: 'food', quantity: 20 }], // 160kg
        },
        {
          requestId: 'req-b',
          areaId: 'area-2',
          areaName: 'Zone B',
          manifest: [{ category: 'food', quantity: 20 }], // 160kg
        },
      ],
      vehicles: [
        { id: 'v-maint', callSign: 'TRK-MAINT', vehicleType: 'truck', capacityKg: 3500, status: 'maintenance' },
        { id: 'v-busy', callSign: 'TRK-BUSY', vehicleType: 'truck', capacityKg: 3500, status: 'available', assignedDeliveryId: null },
        { id: 'v-free', callSign: 'VAN-FREE', vehicleType: 'van', capacityKg: 1500, status: 'available', assignedDeliveryId: null },
      ],
      deliveries: [
        { id: 'del-active', vehicleId: 'v-busy', status: 'pending' },
      ],
    });

    expect(res.output.proposals).toHaveLength(1);
    expect(res.output.proposals[0].vehicleId).toBe('v-free');
    expect(res.output.unassigned).toHaveLength(1);
  });

  it('rejects terrestrial trucks for cut-off flood zones and selects rescue boat', async () => {
    const agent = new VehicleAllocationAgent();
    const res = await agent.run({
      disaster: { id: 'dis-1', type: 'flood' },
      affectedAreas: [{ id: 'area-cut', accessibilityStatus: 'cut-off' }],
      allocations: [
        {
          requestId: 'req-cut',
          areaId: 'area-cut',
          areaName: 'Cut-Off Island',
          manifest: [{ category: 'medicine', quantity: 50 }], // 200kg
        },
      ],
      vehicles: [
        { id: 'v-trk', callSign: 'TRK-01', vehicleType: 'truck', capacityKg: 3500, status: 'available' },
        { id: 'v-boat', callSign: 'BOAT-01', vehicleType: 'boat', capacityKg: 900, status: 'available' },
      ],
    });

    expect(res.output.proposals).toHaveLength(1);
    expect(res.output.proposals[0].vehicleId).toBe('v-boat');
  });
});
