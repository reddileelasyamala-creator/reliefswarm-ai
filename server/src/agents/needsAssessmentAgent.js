import { BaseAgent } from './baseAgent.js';
import { generateStructuredAnalysis } from '../services/geminiService.js';

const URGENCY_SCORE = { low: 25, medium: 50, high: 75, critical: 95 };

export class NeedsAssessmentAgent extends BaseAgent {
  constructor() {
    super({
      id: 'needs-assessment',
      name: 'Needs Assessment Agent',
      role: 'Impact Estimation & Demand Prioritization',
      description:
        'Ranks pending relief requests using urgency level, affected population, and essential supply categories.',
      subscriptions: ['disaster.detected', 'request.submitted'],
      publishes: ['needs.prioritized'],
    });
  }

  async execute({ disaster, requests = [], affectedAreas = [], deliveries = [] }, { executionId } = {}) {
    const areaMap = new Map(affectedAreas.map((a) => [a.id, a]));
    const activeDeliveryRequestIds = new Set(
      deliveries
        .filter((d) => ['pending', 'approved', 'assigned', 'in_transit'].includes(d.status))
        .map((d) => d.requestId)
        .filter(Boolean)
    );
    const pendingRequests = requests.filter(
      (r) =>
        (r.status === 'pending' || r.status === 'assessed') &&
        !activeDeliveryRequestIds.has(r.id)
    );

    // Deterministic priority ranking (LLMs never override safety-critical priority math)
    const prioritized = pendingRequests
      .map((req) => {
        const area = areaMap.get(req.areaId);
        const pop = Number(req.estimatedPopulation ?? area?.estimatedPopulation ?? 500);
        const baseScore = URGENCY_SCORE[req.urgency] || 50;
        const popBonus = Math.min(20, Math.round(pop / 1000));
        const accessPenalty = area?.accessibilityStatus === 'cut-off' ? 10 : area?.accessibilityStatus === 'restricted' ? 5 : 0;
        const priorityScore = Math.min(100, baseScore + popBonus + accessPenalty);

        return {
          requestId: req.id,
          areaId: req.areaId,
          areaName: req.areaName || area?.name || req.areaId,
          urgency: req.urgency,
          estimatedPopulation: pop,
          priorityScore,
          items: req.items || [],
        };
      })
      .sort((a, b) => b.priorityScore - a.priorityScore);

    const fallback = () => ({
      summary:
        prioritized.length > 0
          ? `Prioritized ${prioritized.length} relief request(s). Highest priority: ${prioritized[0].areaName} (score ${prioritized[0].priorityScore}/100, urgency ${prioritized[0].urgency}).`
          : 'No pending relief requests require assessment.',
    });

    let aiResult = { mode: 'deterministic', reason: null, data: fallback() };
    if (prioritized.length > 0) {
      const prompt = [
        'You are the Needs Assessment Agent. Explain the priority order clearly in 1-2 sentences.',
        'Return strict JSON with key: summary (string).',
        `Disaster: ${disaster?.title || 'Unknown'}, Ranked requests: ${JSON.stringify(
          prioritized.slice(0, 5).map((p) => ({
            areaName: p.areaName,
            urgency: p.urgency,
            population: p.estimatedPopulation,
            score: p.priorityScore,
          }))
        )}`,
      ].join('\n');

      aiResult = await generateStructuredAnalysis({
        prompt,
        validate: (obj) => obj && typeof obj.summary === 'string' && obj.summary.length > 5,
        fallback,
      });
    }

    this.recordExecution({
      executionId,
      summary: aiResult.data.summary,
      decisionMode: aiResult.mode,
      status: 'active',
    });

    return {
      agentId: this.id,
      agentName: this.name,
      status: 'completed',
      decisionMode: aiResult.mode,
      fallbackReason: aiResult.reason,
      explanation: aiResult.data.summary,
      input: { pendingCount: pendingRequests.length },
      output: { prioritizedRequests: prioritized },
    };
  }
}
