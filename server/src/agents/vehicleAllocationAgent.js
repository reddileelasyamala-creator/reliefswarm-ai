import { BaseAgent } from './baseAgent.js';
import { generateStructuredAnalysis } from '../services/geminiService.js';

const CATEGORY_UNIT_WEIGHT_KG = Object.freeze({
  water: 10,
  food: 8,
  medicine: 4,
  medical: 4,
  emergency_kits: 6,
  shelter: 15,
  power: 12,
  other: 8,
});

export function calculateManifestWeightKg(manifest = []) {
  if (!Array.isArray(manifest) || manifest.length === 0) return 0;

  return manifest.reduce((total, item) => {
    const qty = Math.max(0, Number(item.quantity || 0));
    const unitWeight =
      item.weightKg !== undefined && Number(item.weightKg) > 0
        ? Number(item.weightKg)
        : CATEGORY_UNIT_WEIGHT_KG[String(item.category || 'other').toLowerCase()] || 8;
    return total + qty * unitWeight;
  }, 0);
}

/**
 * Evaluates whether a vehicle is physically suitable for the destination terrain and payload.
 */
export function isVehicleSuitable(vehicle, { accessibilityStatus = 'accessible', disasterType = 'other', estimatedPayloadKg = 0 }) {
  if (vehicle.status !== 'available') {
    return { suitable: false, reason: `Vehicle status is "${vehicle.status}" (must be available).` };
  }
  if (vehicle.assignedDeliveryId) {
    return { suitable: false, reason: `Vehicle already assigned to delivery ${vehicle.assignedDeliveryId}.` };
  }
  if (Number(vehicle.capacityKg || 0) < estimatedPayloadKg) {
    return {
      suitable: false,
      reason: `Capacity ${vehicle.capacityKg} kg is below required payload ${estimatedPayloadKg} kg.`,
    };
  }

  // Terrain & hazard suitability rules
  if (accessibilityStatus === 'cut-off') {
    const allowedInCutoff = disasterType === 'flood' ? ['boat', 'helicopter', 'drone'] : ['helicopter', 'drone'];
    if (!allowedInCutoff.includes(vehicle.vehicleType)) {
      return {
        suitable: false,
        reason: `Vehicle type "${vehicle.vehicleType}" cannot access "${accessibilityStatus}" zone during ${disasterType}.`,
      };
    }
  }

  return { suitable: true, reason: null };
}

export class VehicleAllocationAgent extends BaseAgent {
  constructor() {
    super({
      id: 'vehicle-allocation',
      name: 'Vehicle Allocation Agent',
      role: 'Fleet Matching & Dispatch Assignment',
      description:
        'Deterministically pairs supply allocations with suitable, available fleet vehicles of sufficient capacity without ever proposing undersized or double-assigned vehicles.',
      subscriptions: ['route.computed', 'fleet.statusChanged'],
      publishes: ['vehicle.proposed'],
    });
  }

  /**
   * Deterministic capacity, availability, and terrain suitability matching.
   * Never proposes an undersized, unavailable, or already-assigned vehicle.
   */
  async execute(
    { allocations = [], vehicles = [], deliveries = [], affectedAreas = [], disaster = null },
    { executionId } = {}
  ) {
    const areaMap = new Map(affectedAreas.map((a) => [a.id, a]));

    // Track vehicles already attached to any non-terminal delivery so double-assignment is impossible
    const activeDeliveryVehicleIds = new Set(
      deliveries
        .filter((d) => ['pending', 'approved', 'assigned', 'in_transit'].includes(d.status))
        .map((d) => d.vehicleId)
        .filter(Boolean)
    );

    const availablePool = vehicles
      .filter((v) => v.status === 'available' && !v.assignedDeliveryId && !activeDeliveryVehicleIds.has(v.id))
      .map((v) => ({ ...v }));

    const proposals = [];
    const unassigned = [];

    for (const allocation of allocations) {
      const estimatedPayloadKg = calculateManifestWeightKg(allocation.manifest || []);
      if (estimatedPayloadKg <= 0) {
        unassigned.push({
          requestId: allocation.requestId,
          areaName: allocation.areaName,
          estimatedPayloadKg: 0,
          reason: 'Manifest has zero payload weight; cannot allocate a vehicle.',
        });
        continue;
      }

      const area = areaMap.get(allocation.areaId);
      const accessibilityStatus = area?.accessibilityStatus || 'accessible';
      const disasterType = disaster?.type || 'other';

      // Filter strictly to suitable vehicles with capacity >= estimatedPayloadKg
      const evaluated = availablePool.map((v) => ({
        vehicle: v,
        ...isVehicleSuitable(v, {
          accessibilityStatus,
          disasterType,
          estimatedPayloadKg,
        }),
      }));

      const suitableCandidates = evaluated
        .filter((e) => e.suitable)
        .map((e) => e.vehicle)
        .sort((a, b) => a.capacityKg - b.capacityKg);

      const chosen = suitableCandidates[0] || null;

      if (chosen) {
        const poolIndex = availablePool.findIndex((v) => v.id === chosen.id);
        availablePool.splice(poolIndex, 1);

        proposals.push({
          requestId: allocation.requestId,
          vehicleId: chosen.id,
          vehicleCallSign: chosen.callSign,
          vehicleType: chosen.vehicleType,
          capacityKg: chosen.capacityKg,
          estimatedPayloadKg,
          capacitySufficient: true,
        });
      } else {
        let failureReason = 'No available vehicles in fleet pool.';
        if (availablePool.length > 0) {
          const maxAvailCapacity = Math.max(...availablePool.map((v) => Number(v.capacityKg || 0)));
          if (maxAvailCapacity < estimatedPayloadKg) {
            failureReason = `Insufficient vehicle capacity: required ${estimatedPayloadKg} kg, largest available vehicle carries ${maxAvailCapacity} kg.`;
          } else {
            const sampleReason = evaluated.find((e) => !e.suitable)?.reason;
            failureReason = sampleReason || 'No suitable available vehicle matches route terrain constraints.';
          }
        }

        unassigned.push({
          requestId: allocation.requestId,
          areaName: allocation.areaName,
          estimatedPayloadKg,
          reason: failureReason,
        });
      }
    }

    const deterministicSummary = `Proposed ${proposals.length} suitable vehicle assignment(s); ${unassigned.length} unassigned (${unassigned.map((u) => u.reason).join(' | ') || 'none'}). Human approval is required before dispatch.`;

    let aiResult = {
      mode: 'deterministic',
      reason: null,
      data: { fleetRecommendation: deterministicSummary },
    };

    if (proposals.length > 0 || unassigned.length > 0) {
      const prompt = [
        'You are the Vehicle Allocation Agent. Summarize fleet utilization and any unassigned capacity gaps in 1-2 sentences. Do not authorize dispatch.',
        'Return strict JSON with key: fleetRecommendation (string).',
        `FleetResult: ${JSON.stringify({
          proposals: proposals.map((p) => ({
            callSign: p.vehicleCallSign,
            type: p.vehicleType,
            payloadKg: p.estimatedPayloadKg,
            capacityKg: p.capacityKg,
          })),
          unassigned,
        })}`,
      ].join('\n');

      aiResult = await generateStructuredAnalysis({
        prompt,
        validate: (obj) =>
          obj &&
          typeof obj.fleetRecommendation === 'string' &&
          obj.fleetRecommendation.length > 5,
        fallback: () => ({ fleetRecommendation: deterministicSummary }),
      });
    }

    const explanation =
      aiResult.mode === 'gemini-advisory'
        ? `${deterministicSummary} Advisory: ${aiResult.data.fleetRecommendation}`
        : deterministicSummary;

    this.recordExecution({
      executionId,
      summary: explanation,
      decisionMode: aiResult.mode,
      status: 'active',
    });

    return {
      status: 'completed',
      decisionMode: aiResult.mode,
      fallbackReason: aiResult.reason,
      explanation,
      input: {
        allocationCount: allocations.length,
        availableVehicles: availablePool.length + proposals.length,
      },
      output: {
        proposals,
        unassigned,
        fleetRecommendation: aiResult.data.fleetRecommendation,
      },
    };
  }
}
