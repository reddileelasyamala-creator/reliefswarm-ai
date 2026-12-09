import { BaseAgent } from './baseAgent.js';
import { generateStructuredAnalysis } from '../services/geminiService.js';
import { computeCandidateRoutes } from '../services/routeService.js';

export class RoutePlanningAgent extends BaseAgent {
  constructor() {
    super({
      id: 'route-planning',
      name: 'Route Planning Agent',
      role: 'Hazard-Aware Path Optimization',
      description:
        'Computes candidate dispatch routes avoiding known blocked roads. Explicitly marks simulated routes as unverified.',
      subscriptions: ['supply.reserved', 'disaster.updated'],
      publishes: ['route.computed', 'route.rerouted'],
    });
  }

  async execute({ allocations = [], affectedAreas = [], blockedRoads = [] }, { executionId } = {}) {
    const areaMap = new Map(affectedAreas.map((a) => [a.id, a]));
    const plannedRoutes = [];

    for (const allocation of allocations) {
      const area = areaMap.get(allocation.areaId);
      if (!allocation.originDepotLocation || !area?.location) continue;

      const routePlan = computeCandidateRoutes({
        origin: allocation.originDepotLocation,
        destination: area.location,
        originName: allocation.originDepotName || allocation.originDepotId,
        destinationName: area.name,
        blockedRoads,
      });

      plannedRoutes.push({
        requestId: allocation.requestId,
        originDepotId: allocation.originDepotId,
        originDepotName: allocation.originDepotName,
        destinationAreaId: area.id,
        destinationAreaName: area.name,
        ...routePlan,
      });
    }

    const avoidedCount = plannedRoutes.reduce(
      (sum, r) => sum + (r.avoidedBlockedRoads?.length || 0),
      0
    );

    const deterministicSummary =
      plannedRoutes.length > 0
        ? `Computed ${plannedRoutes.length} simulated route plan(s) avoiding ${avoidedCount} reported road blockage(s). Note: Route safety is NOT verified without live road/hazard telemetry.`
        : 'No routes planned because no supply allocations were ready.';

    let aiResult = {
      mode: 'deterministic',
      reason: null,
      data: { corridorBriefing: deterministicSummary },
    };

    if (plannedRoutes.length > 0) {
      const prompt = [
        'You are the Route Planning Agent. Summarize the detour vs direct route trade-offs in 1-2 sentences. Explicitly remind operators that simulated routes require field verification.',
        'Return strict JSON with key: corridorBriefing (string).',
        `Routes: ${JSON.stringify(
          plannedRoutes.slice(0, 4).map((r) => ({
            from: r.originDepotName,
            to: r.destinationAreaName,
            recommendedKm: r.recommendedRoute?.distanceKm,
            recommendedMin: r.recommendedRoute?.estimatedDurationMin,
            avoidedBlockages: r.avoidedBlockedRoads?.length || 0,
          }))
        )}`,
      ].join('\n');

      aiResult = await generateStructuredAnalysis({
        prompt,
        validate: (obj) =>
          obj && typeof obj.corridorBriefing === 'string' && obj.corridorBriefing.length > 5,
        fallback: () => ({ corridorBriefing: deterministicSummary }),
      });
    }

    const explanation =
      aiResult.mode === 'gemini-advisory'
        ? `${deterministicSummary} Advisory: ${aiResult.data.corridorBriefing}`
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
      input: { allocationCount: allocations.length, blockedRoadCount: blockedRoads.length },
      output: {
        plannedRoutes,
        corridorBriefing: aiResult.data.corridorBriefing,
      },
    };
  }
}
