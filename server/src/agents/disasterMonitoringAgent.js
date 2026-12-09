import { BaseAgent } from './baseAgent.js';
import { generateStructuredAnalysis } from '../services/geminiService.js';

const SEVERITY_WEIGHT = { low: 1, moderate: 2, high: 3, critical: 4 };

export class DisasterMonitoringAgent extends BaseAgent {
  constructor() {
    super({
      id: 'disaster-monitoring',
      name: 'Disaster Monitoring Agent',
      role: 'Hazard Detection & Severity Classification',
      description:
        'Analyzes disaster event metadata, classifies hazard severity, and highlights active threats.',
      subscriptions: ['external.weather', 'external.seismic', 'manual.alert'],
      publishes: ['disaster.detected', 'disaster.updated'],
    });
  }

  async execute({ disaster, affectedAreas = [], blockedRoads = [] }, { executionId } = {}) {
    if (!disaster) {
      return {
        agentId: this.id,
        status: 'skipped',
        decisionMode: 'deterministic',
        explanation: 'No disaster record provided for monitoring.',
        output: { severityScore: 0, affectedAreaCount: 0, activeBlockages: 0 },
      };
    }

    const totalPopulation = affectedAreas.reduce(
      (sum, area) => sum + Number(area.estimatedPopulation || 0),
      0
    );

    const fallback = () => ({
      recommendedSeverity: disaster.severity || 'moderate',
      hazardSummary: `${disaster.type} event "${disaster.title}" classified as ${disaster.severity} affecting ${affectedAreas.length} zone(s) (~${totalPopulation.toLocaleString()} people) with ${blockedRoads.length} reported road blockage(s).`,
      immediateAdvisory:
        SEVERITY_WEIGHT[disaster.severity] >= 3
          ? 'Prioritize potable water, medical kits, and flood-safe bypass routing.'
          : 'Maintain continuous monitoring and prepare staging depot inventory.',
    });

    const prompt = [
      'You are the Disaster Monitoring Agent in an emergency logistics system.',
      'Return strict JSON with keys: recommendedSeverity (low|moderate|high|critical), hazardSummary (string), immediateAdvisory (string).',
      `Input disaster: ${JSON.stringify({
        title: disaster.title,
        type: disaster.type,
        severity: disaster.severity,
        radiusKm: disaster.radiusKm,
        affectedAreaCount: affectedAreas.length,
        totalPopulation,
        blockedRoadCount: blockedRoads.length,
      })}`,
    ].join('\n');

    const aiResult = await generateStructuredAnalysis({
      prompt,
      validate: (obj) =>
        obj &&
        ['low', 'moderate', 'high', 'critical'].includes(obj.recommendedSeverity) &&
        typeof obj.hazardSummary === 'string' &&
        typeof obj.immediateAdvisory === 'string',
      fallback,
    });

    const output = {
      disasterId: disaster.id,
      classifiedSeverity: disaster.severity,
      advisorySeverity: aiResult.data.recommendedSeverity,
      affectedAreaCount: affectedAreas.length,
      totalPopulation,
      activeBlockages: blockedRoads.length,
      hazardSummary: aiResult.data.hazardSummary,
      immediateAdvisory: aiResult.data.immediateAdvisory,
    };

    this.recordExecution({
      executionId,
      summary: output.hazardSummary,
      decisionMode: aiResult.mode,
      status: 'active',
    });

    return {
      agentId: this.id,
      agentName: this.name,
      status: 'completed',
      decisionMode: aiResult.mode,
      fallbackReason: aiResult.reason,
      explanation: output.hazardSummary,
      input: { disasterId: disaster.id, areaCount: affectedAreas.length },
      output,
    };
  }
}
