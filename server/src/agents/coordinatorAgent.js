import { BaseAgent } from './baseAgent.js';
import { COLLECTIONS } from '../services/firestoreService.js';
import {
  createRecord,
  generateId,
  listRecords,
  runTransaction,
} from '../services/dataStore.js';
import { reserveInventoryInTx } from '../services/inventoryService.js';
import { generateStructuredAnalysis } from '../services/geminiService.js';
import { AppError } from '../middleware/errorHandler.js';
import { DisasterMonitoringAgent } from './disasterMonitoringAgent.js';
import { NeedsAssessmentAgent } from './needsAssessmentAgent.js';
import { SupplyManagementAgent } from './supplyManagementAgent.js';
import { RoutePlanningAgent } from './routePlanningAgent.js';
import { VehicleAllocationAgent } from './vehicleAllocationAgent.js';
import { DeliveryTrackingAgent } from './deliveryTrackingAgent.js';

export const CYCLE_STATUS = Object.freeze({
  PENDING: 'PENDING',
  RUNNING: 'RUNNING',
  COMPLETED: 'COMPLETED',
  FAILED: 'FAILED',
});

const CYCLE_LEASE_MS = 60_000;

export class CoordinatorAgent extends BaseAgent {
  constructor() {
    super({
      id: 'coordinator',
      name: 'Coordinator Agent',
      role: 'Swarm Orchestrator & Human-in-the-Loop Gatekeeper',
      description:
        'Coordinates all 6 specialist agents with transactional cycle locks, idempotency keys, atomic inventory reservations, and mandatory human approval.',
      subscriptions: ['*'],
      publishes: ['swarm.cycleCompleted', 'delivery.pendingApproval'],
    });

    this.disasterAgent = new DisasterMonitoringAgent();
    this.needsAgent = new NeedsAssessmentAgent();
    this.supplyAgent = new SupplyManagementAgent();
    this.routeAgent = new RoutePlanningAgent();
    this.vehicleAgent = new VehicleAllocationAgent();
    this.trackingAgent = new DeliveryTrackingAgent();
  }

  getAllAgents() {
    return [
      this.disasterAgent,
      this.needsAgent,
      this.supplyAgent,
      this.routeAgent,
      this.vehicleAgent,
      this.trackingAgent,
      this,
    ];
  }

  async logAgentStep({
    cycleId,
    executionId = null,
    disasterId = null,
    agentId,
    agentName,
    eventType,
    summary,
    decisionMode = 'deterministic',
    metadata = {},
    status = 'success',
  }) {
    return createRecord(COLLECTIONS.AGENT_LOGS, {
      id: generateId('log'),
      cycleId,
      executionId,
      disasterId,
      agentId,
      agentName,
      eventType,
      summary,
      decisionMode,
      metadata,
      status,
      createdAt: new Date().toISOString(),
    });
  }

  /**
   * Atomically claims a swarm execution lock in persistent storage (Firestore or Simulation tx).
   * Prevents duplicate button clicks, concurrent runs, and replays completed idempotencyKeys.
   */
  async claimCycleLock({ disasterId, idempotencyKey, actorId }) {
    const nowMs = Date.now();
    const nowIso = new Date(nowMs).toISOString();

    return runTransaction(async (tx) => {
      const [cycles, disasters] = await Promise.all([
        tx.list(COLLECTIONS.SWARM_CYCLES),
        tx.list(COLLECTIONS.DISASTERS),
      ]);

      if (idempotencyKey) {
        const matchedByKey = cycles.find((c) => c.idempotencyKey === idempotencyKey);
        if (matchedByKey) {
          if (matchedByKey.status === CYCLE_STATUS.COMPLETED && matchedByKey.result) {
            return { replay: true, result: { ...matchedByKey.result, idempotentReplay: true } };
          }
          if (matchedByKey.status === CYCLE_STATUS.RUNNING && matchedByKey.leaseExpiresAtMs > nowMs) {
            throw new AppError(
              'A swarm cycle with this idempotency key is currently running.',
              409,
              'SWARM_CYCLE_IN_PROGRESS'
            );
          }
        }
      }

      const targetDisaster =
        (disasterId && disasters.find((d) => d.id === disasterId)) ||
        disasters.find((d) => d.status === 'active') ||
        disasters[0];

      if (!targetDisaster) {
        return { noDisaster: true };
      }

      // Check for active RUNNING cycles for this disaster; recover expired leases safely
      const activeCycles = cycles.filter(
        (c) => c.disasterId === targetDisaster.id && c.status === CYCLE_STATUS.RUNNING
      );

      for (const active of activeCycles) {
        if ((active.leaseExpiresAtMs || 0) > nowMs) {
          throw new AppError(
            `Swarm cycle "${active.id}" is already running for disaster "${targetDisaster.title}".`,
            409,
            'SWARM_CYCLE_IN_PROGRESS'
          );
        }

        // Recover stale/interrupted cycle whose lease expired
        tx.update(
          COLLECTIONS.SWARM_CYCLES,
          active.id,
          {
            status: CYCLE_STATUS.FAILED,
            statusHistory: [...(active.statusHistory || [CYCLE_STATUS.PENDING, CYCLE_STATUS.RUNNING]), CYCLE_STATUS.FAILED],
            error: 'Cycle lease expired after interruption; recovered safely.',
            completedAt: nowIso,
          },
          active
        );
      }

      const cycleId = generateId('cycle');
      const cycleRecord = tx.create(COLLECTIONS.SWARM_CYCLES, {
        id: cycleId,
        cycleId,
        idempotencyKey: idempotencyKey || null,
        disasterId: targetDisaster.id,
        actorId: actorId || 'system',
        status: CYCLE_STATUS.RUNNING,
        statusHistory: [CYCLE_STATUS.PENDING, CYCLE_STATUS.RUNNING],
        startedAt: nowIso,
        leaseExpiresAtMs: nowMs + CYCLE_LEASE_MS,
        completedAt: null,
        error: null,
        result: null,
      });

      return {
        replay: false,
        noDisaster: false,
        cycleId: cycleRecord.id,
        targetDisaster,
      };
    });
  }

  /**
   * Orchestrates the 7-agent swarm pipeline with transactional locking,
   * atomic inventory reservations, duplicate delivery detection, and failure recovery.
   */
  async execute({ disasterId, idempotencyKey = null, actorId = 'system' } = {}) {
    const claim = await this.claimCycleLock({ disasterId, idempotencyKey, actorId });

    if (claim.replay) {
      return claim.result;
    }

    if (claim.noDisaster) {
      return {
        cycleId: generateId('cycle'),
        status: CYCLE_STATUS.COMPLETED,
        explanation: 'No disaster event available to coordinate.',
        steps: [],
        createdDeliveries: [],
      };
    }

    const { cycleId, targetDisaster } = claim;

    try {
      const [affectedAreas, requests, inventory, vehicles, blockedRoads, deliveries] =
        await Promise.all([
          listRecords(COLLECTIONS.AFFECTED_AREAS),
          listRecords(COLLECTIONS.RELIEF_REQUESTS),
          listRecords(COLLECTIONS.INVENTORY),
          listRecords(COLLECTIONS.VEHICLES),
          listRecords(COLLECTIONS.BLOCKED_ROADS),
          listRecords(COLLECTIONS.DELIVERIES),
        ]);

      const disasterAreas = affectedAreas.filter((a) => a.disasterId === targetDisaster.id);
      const disasterRequests = requests.filter((r) => r.disasterId === targetDisaster.id);

      // 1 & 2. Disaster Monitoring + Needs Assessment run concurrently (independent inputs)
      const [step1, step2] = await Promise.all([
        this.disasterAgent.run({
          disaster: targetDisaster,
          affectedAreas: disasterAreas,
          blockedRoads,
        }),
        this.needsAgent.run({
          disaster: targetDisaster,
          requests: disasterRequests,
          affectedAreas: disasterAreas,
          deliveries,
        }),
      ]);

      await Promise.all([
        this.logAgentStep({
          cycleId,
          executionId: step1.executionId,
          disasterId: targetDisaster.id,
          agentId: step1.agentId,
          agentName: step1.agentName,
          eventType: 'disaster.assessed',
          summary: step1.explanation,
          decisionMode: step1.decisionMode,
          metadata: step1.output,
        }),
        this.logAgentStep({
          cycleId,
          executionId: step2.executionId,
          disasterId: targetDisaster.id,
          agentId: step2.agentId,
          agentName: step2.agentName,
          eventType: 'needs.prioritized',
          summary: step2.explanation,
          decisionMode: step2.decisionMode,
          metadata: { prioritizedCount: step2.output.prioritizedRequests.length },
        }),
      ]);

      // 3. Supply Management Agent (deterministic stock matching)
      const step3 = await this.supplyAgent.run({
        prioritizedRequests: step2.output.prioritizedRequests,
        inventory,
      });
      await this.logAgentStep({
        cycleId,
        executionId: step3.executionId,
        disasterId: targetDisaster.id,
        agentId: step3.agentId,
        agentName: step3.agentName,
        eventType: step3.output.shortages.length > 0 ? 'supply.shortageDetected' : 'supply.matched',
        summary: step3.explanation,
        decisionMode: step3.decisionMode,
        metadata: {
          allocations: step3.output.allocations.length,
          shortages: step3.output.shortages.length,
        },
        status: step3.output.shortages.length > 0 ? 'warning' : 'success',
      });

      // 4 & 5. Route Planning + Vehicle Allocation run concurrently from Supply allocations
      const [step4, step5] = await Promise.all([
        this.routeAgent.run({
          allocations: step3.output.allocations,
          affectedAreas: disasterAreas,
          blockedRoads,
        }),
        this.vehicleAgent.run({
          allocations: step3.output.allocations,
          vehicles,
          deliveries,
          affectedAreas: disasterAreas,
          disaster: targetDisaster,
        }),
      ]);

      await Promise.all([
        this.logAgentStep({
          cycleId,
          executionId: step4.executionId,
          disasterId: targetDisaster.id,
          agentId: step4.agentId,
          agentName: step4.agentName,
          eventType: 'route.computed',
          summary: step4.explanation,
          decisionMode: step4.decisionMode,
          metadata: { routeCount: step4.output.plannedRoutes.length },
        }),
        this.logAgentStep({
          cycleId,
          executionId: step5.executionId,
          disasterId: targetDisaster.id,
          agentId: step5.agentId,
          agentName: step5.agentName,
          eventType: 'vehicle.proposed',
          summary: step5.explanation,
          decisionMode: step5.decisionMode,
          metadata: {
            proposals: step5.output.proposals.length,
            unassigned: step5.output.unassigned.length,
          },
          status: step5.output.unassigned.length > 0 ? 'warning' : 'success',
        }),
      ]);

      // Atomic commit phase: re-verify duplicate active deliveries, reserve stock atomically,
      // persist pending-approval deliveries, and transition swarm cycle to COMPLETED.
      const routeByRequest = new Map(step4.output.plannedRoutes.map((r) => [r.requestId, r]));
      const vehicleByRequest = new Map(step5.output.proposals.map((p) => [p.requestId, p]));
      const unassignedByRequest = new Map(step5.output.unassigned.map((u) => [u.requestId, u]));

      const createdDeliveries = await runTransaction(async (tx) => {
        const [txDeliveries, txRequests, txVehicles, txCycle] = await Promise.all([
          tx.list(COLLECTIONS.DELIVERIES),
          tx.list(COLLECTIONS.RELIEF_REQUESTS),
          tx.list(COLLECTIONS.VEHICLES),
          tx.get(COLLECTIONS.SWARM_CYCLES, cycleId),
        ]);

        const activeRequestIds = new Set(
          txDeliveries
            .filter((d) => ['pending', 'approved', 'assigned', 'in_transit'].includes(d.status))
            .map((d) => d.requestId)
            .filter(Boolean)
        );
        const claimedVehicleIds = new Set(
          txDeliveries
            .filter((d) => ['pending', 'approved', 'assigned', 'in_transit'].includes(d.status))
            .map((d) => d.vehicleId)
            .filter(Boolean)
        );

        const committedDeliveries = [];
        const now = new Date().toISOString();

        for (const allocation of step3.output.allocations) {
          if (activeRequestIds.has(allocation.requestId)) {
            continue; // Duplicate active delivery prevented
          }

          const deliveryId = generateId('del');
          const { manifest: reservedManifest } = await reserveInventoryInTx(tx, {
            items: allocation.manifest,
            referenceId: deliveryId,
            idempotencyKey: `${cycleId}:${allocation.requestId}`,
            actorId,
          });

          const routePlan = routeByRequest.get(allocation.requestId);
          let vehicleProposal = vehicleByRequest.get(allocation.requestId) || null;
          const unassignedNote = unassignedByRequest.get(allocation.requestId)?.reason || null;

          if (vehicleProposal) {
            const liveVehicle = txVehicles.find((v) => v.id === vehicleProposal.vehicleId);
            if (
              !liveVehicle ||
              liveVehicle.status !== 'available' ||
              liveVehicle.assignedDeliveryId ||
              claimedVehicleIds.has(liveVehicle.id)
            ) {
              vehicleProposal = null;
            } else {
              claimedVehicleIds.add(liveVehicle.id);
            }
          }

          if (routePlan?.recommendedRoute) {
            tx.create(COLLECTIONS.ROUTES, {
              id: routePlan.recommendedRoute.id,
              disasterId: targetDisaster.id,
              requestId: allocation.requestId,
              originDepotId: allocation.originDepotId,
              originDepotName: allocation.originDepotName,
              destinationAreaId: allocation.areaId,
              destinationAreaName: allocation.areaName,
              recommendedRoute: routePlan.recommendedRoute,
              alternatives: routePlan.alternatives,
              avoidedBlockedRoads: routePlan.avoidedBlockedRoads,
              isSimulated: true,
              safetyVerified: false,
              createdAt: now,
            });
          }

          const explanation = [
            `Priority score ${allocation.priorityScore}/100 for ${allocation.areaName}.`,
            `Atomically reserved ${reservedManifest.map((m) => `${m.quantity} ${m.unit} ${m.itemName}`).join(', ')} from ${allocation.originDepotName}.`,
            vehicleProposal
              ? `Proposed vehicle ${vehicleProposal.vehicleCallSign} (${vehicleProposal.vehicleType}, ${vehicleProposal.capacityKg} kg capacity vs ${vehicleProposal.estimatedPayloadKg} kg payload).`
              : `No suitable vehicle assigned (${unassignedNote || 'operator must assign a suitable vehicle before dispatch'}).`,
            routePlan?.recommendedRoute
              ? `Suggested simulated route: ${routePlan.recommendedRoute.distanceKm} km (~${routePlan.recommendedRoute.estimatedDurationMin} min). ${routePlan.recommendedRoute.safetyNotice}`
              : '',
          ]
            .filter(Boolean)
            .join(' ');

          const delivery = tx.create(COLLECTIONS.DELIVERIES, {
            id: deliveryId,
            cycleId,
            disasterId: targetDisaster.id,
            requestId: allocation.requestId,
            areaId: allocation.areaId,
            areaName: allocation.areaName,
            originDepotId: allocation.originDepotId,
            originDepotName: allocation.originDepotName,
            vehicleId: vehicleProposal?.vehicleId || null,
            vehicleCallSign: vehicleProposal?.vehicleCallSign || null,
            manifest: reservedManifest,
            routeSummary: routePlan?.recommendedRoute || null,
            allocationExplanation: explanation,
            status: 'pending',
            approvalStatus: 'pending',
            approvalNote: null,
            approvedAt: null,
            approvedBy: null,
            etaMinutes: routePlan?.recommendedRoute?.estimatedDurationMin || null,
            createdAt: now,
            updatedAt: now,
          });

          committedDeliveries.push(delivery);
          activeRequestIds.add(allocation.requestId);

          const reqDoc = txRequests.find((r) => r.id === allocation.requestId);
          if (reqDoc) {
            tx.update(
              COLLECTIONS.RELIEF_REQUESTS,
              reqDoc.id,
              {
                status: 'assessed',
                aiPriorityRationale: explanation,
                updatedAt: now,
              },
              reqDoc
            );
          }
        }

        if (txCycle) {
          tx.update(
            COLLECTIONS.SWARM_CYCLES,
            cycleId,
            {
              status: CYCLE_STATUS.COMPLETED,
              statusHistory: [...(txCycle.statusHistory || []), CYCLE_STATUS.COMPLETED],
              completedAt: now,
            },
            txCycle
          );
        }

        return committedDeliveries;
      });

      // 6. Delivery Tracking Agent
      const updatedDeliveries = [...createdDeliveries, ...deliveries];
      const step6 = await this.trackingAgent.run({ deliveries: updatedDeliveries });
      await this.logAgentStep({
        cycleId,
        executionId: step6.executionId,
        disasterId: targetDisaster.id,
        agentId: step6.agentId,
        agentName: step6.agentName,
        eventType: 'tracking.snapshotUpdated',
        summary: step6.explanation,
        decisionMode: step6.decisionMode,
        metadata: step6.output,
      });

      // 7. Coordinator Summary (Gemini advisory executive briefing + mandatory human approval gate)
      const deterministicSummary = `Swarm cycle ${cycleId} completed for "${targetDisaster.title}": queued ${createdDeliveries.length} delivery proposal(s) for human approval.`;

      const coordAdvisory = await generateStructuredAnalysis({
        prompt: [
          'You are the Coordinator Agent overseeing an emergency relief swarm. Summarize the cycle outcome and highlight that human operator approval is required before dispatch.',
          'Return strict JSON with keys: executiveSummary (string), operatorActionItems (array of strings).',
          `CycleMetrics: ${JSON.stringify({
            disasterTitle: targetDisaster.title,
            severity: targetDisaster.severity,
            queuedDeliveries: createdDeliveries.length,
            shortages: step3.output.shortages.length,
            unassignedVehicles: step5.output.unassigned.length,
          })}`,
        ].join('\n'),
        validate: (obj) =>
          obj &&
          typeof obj.executiveSummary === 'string' &&
          Array.isArray(obj.operatorActionItems),
        fallback: () => ({
          executiveSummary: deterministicSummary,
          operatorActionItems:
            createdDeliveries.length > 0
              ? ['Review pending delivery proposals in Delivery Tracking and approve or reject each dispatch.']
              : ['No pending deliveries queued; monitor incoming relief requests.'],
        }),
      });

      const summaryText =
        coordAdvisory.mode === 'gemini-advisory'
          ? `${deterministicSummary} ${coordAdvisory.data.executiveSummary}`
          : deterministicSummary;

      this.recordExecution({
        executionId: cycleId,
        summary: summaryText,
        decisionMode: coordAdvisory.mode,
        status: 'active',
      });

      const finalResult = {
        cycleId,
        disasterId: targetDisaster.id,
        disasterTitle: targetDisaster.title,
        status: CYCLE_STATUS.COMPLETED,
        decisionMode: coordAdvisory.mode,
        explanation: summaryText,
        operatorActionItems: coordAdvisory.data.operatorActionItems,
        steps: [step1, step2, step3, step4, step5, step6],
        shortages: step3.output.shortages,
        lowStockAlerts: step3.output.lowStockAlerts,
        unassignedVehicles: step5.output.unassigned,
        createdDeliveries,
      };

      await runTransaction(async (tx) => {
        const txCycle = await tx.get(COLLECTIONS.SWARM_CYCLES, cycleId);
        if (txCycle) {
          tx.update(COLLECTIONS.SWARM_CYCLES, cycleId, { result: finalResult }, txCycle);
        }
      });

      await this.logAgentStep({
        cycleId,
        executionId: cycleId,
        disasterId: targetDisaster.id,
        agentId: this.id,
        agentName: this.name,
        eventType: 'swarm.cycleCompleted',
        summary: summaryText,
        decisionMode: coordAdvisory.mode,
        metadata: {
          createdDeliveriesCount: createdDeliveries.length,
          shortagesCount: step3.output.shortages.length,
        },
      });

      return finalResult;
    } catch (err) {
      // Safe failure recovery: mark cycle FAILED so future cycles aren't blocked
      // and zero orphaned inventory reservations remain.
      await runTransaction(async (tx) => {
        const txCycle = await tx.get(COLLECTIONS.SWARM_CYCLES, cycleId);
        if (txCycle && txCycle.status !== CYCLE_STATUS.FAILED) {
          tx.update(
            COLLECTIONS.SWARM_CYCLES,
            cycleId,
            {
              status: CYCLE_STATUS.FAILED,
              statusHistory: [...(txCycle.statusHistory || []), CYCLE_STATUS.FAILED],
              error: err.message || 'Swarm cycle failed',
              completedAt: new Date().toISOString(),
            },
            txCycle
          );
        }
      }).catch(() => undefined);

      await this.logAgentStep({
        cycleId,
        executionId: cycleId,
        disasterId: targetDisaster.id,
        agentId: this.id,
        agentName: this.name,
        eventType: 'swarm.cycleFailed',
        summary: `Swarm cycle ${cycleId} failed safely with rollback: ${err.message}`,
        decisionMode: 'error-recovery',
        status: 'error',
      }).catch(() => undefined);

      throw err;
    }
  }
}
