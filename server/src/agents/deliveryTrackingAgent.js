import { BaseAgent } from './baseAgent.js';
import { generateStructuredAnalysis } from '../services/geminiService.js';

export class DeliveryTrackingAgent extends BaseAgent {
  constructor() {
    super({
      id: 'delivery-tracking',
      name: 'Delivery Tracking Agent',
      role: 'Live Telemetry & ETA Monitoring',
      description:
        'Tracks delivery lifecycle stages (pending -> approved -> assigned -> in_transit -> delivered) and summarizes operational bottlenecks.',
      subscriptions: ['dispatch.ready', 'telemetry.ping'],
      publishes: ['delivery.etaUpdated', 'delivery.completed'],
    });
  }

  async execute({ deliveries = [] }, { executionId } = {}) {
    const counts = {
      pending: 0,
      approved: 0,
      assigned: 0,
      in_transit: 0,
      delivered: 0,
      rejected: 0,
    };

    for (const delivery of deliveries) {
      if (counts[delivery.status] !== undefined) {
        counts[delivery.status] += 1;
      }
    }

    const deterministicSummary = `Monitoring ${deliveries.length} delivery record(s): ${counts.pending} pending human approval, ${counts.approved + counts.assigned} staged, ${counts.in_transit} in transit, ${counts.delivered} delivered.`;

    let aiResult = {
      mode: 'deterministic',
      reason: null,
      data: { trackingBriefing: deterministicSummary },
    };

    if (deliveries.length > 0) {
      const prompt = [
        'You are the Delivery Tracking Agent. Provide a 1-2 sentence dispatch bottleneck summary emphasizing human approval gates where pending > 0.',
        'Return strict JSON with key: trackingBriefing (string).',
        `Counts: ${JSON.stringify(counts)}`,
      ].join('\n');

      aiResult = await generateStructuredAnalysis({
        prompt,
        validate: (obj) =>
          obj && typeof obj.trackingBriefing === 'string' && obj.trackingBriefing.length > 5,
        fallback: () => ({ trackingBriefing: deterministicSummary }),
      });
    }

    const explanation =
      aiResult.mode === 'gemini-advisory'
        ? `${deterministicSummary} Advisory: ${aiResult.data.trackingBriefing}`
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
      input: { totalDeliveries: deliveries.length },
      output: {
        statusBreakdown: counts,
        trackingBriefing: aiResult.data.trackingBriefing,
      },
    };
  }
}
