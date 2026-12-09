import { describe, it, expect } from 'vitest';
import { generateStructuredAnalysis } from '../server/src/services/geminiService.js';
import { computeCandidateRoutes, haversineDistanceKm } from '../server/src/services/routeService.js';
import { SupplyManagementAgent } from '../server/src/agents/supplyManagementAgent.js';

describe('Phase 3 & Gemini Reliability — Fallback, Retries, Error Classification & Safety', () => {
  it('returns deterministic fallback when Gemini is disabled/unconfigured in test mode', async () => {
    const result = await generateStructuredAnalysis({
      prompt: 'Analyze disaster',
      validate: (d) => Boolean(d?.summary),
      fallback: () => ({ summary: 'Deterministic fallback summary' }),
    });

    expect(result.mode).toBe('deterministic-fallback');
    expect(result.data.summary).toBe('Deterministic fallback summary');
  });

  it('rejects empty prompt inputs cleanly without calling Gemini', async () => {
    let called = false;
    const result = await generateStructuredAnalysis({
      prompt: '   ',
      fallback: () => ({ ok: false }),
      _clientOverride: {
        models: {
          generateContent: async () => {
            called = true;
            return { text: '{"ok":true}' };
          },
        },
      },
    });

    expect(called).toBe(false);
    expect(result.mode).toBe('deterministic-fallback');
    expect(result.errorCategory).toBe('INVALID_INPUT');
  });

  it('does NOT retry 401/403 authentication errors and redacts any key patterns', async () => {
    let attempts = 0;
    const result = await generateStructuredAnalysis({
      prompt: 'Test auth failure',
      maxRetries: 2,
      fallback: () => ({ ok: false }),
      _clientOverride: {
        models: {
          generateContent: async () => {
            attempts += 1;
            const err = new Error('got status: 403 Permission denied for key AQ.MockRedactedTestValue12345');
            err.status = 403;
            throw err;
          },
        },
      },
    });

    expect(attempts).toBe(1);
    expect(result.mode).toBe('deterministic-fallback');
    expect(result.errorCategory).toBe('AUTH_OR_PERMISSION_ERROR');
    expect(JSON.stringify(result)).not.toContain('AQ.MockRedactedTestValue12345');
  });

  it('does NOT retry 404 invalid/unsupported model errors', async () => {
    let attempts = 0;
    const result = await generateStructuredAnalysis({
      prompt: 'Test invalid model',
      maxRetries: 2,
      fallback: () => ({ ok: false }),
      _clientOverride: {
        models: {
          generateContent: async () => {
            attempts += 1;
            throw new Error('got status: 404 Not Found. Model is no longer available.');
          },
        },
      },
    });

    expect(attempts).toBe(1);
    expect(result.mode).toBe('deterministic-fallback');
    expect(result.errorCategory).toBe('INVALID_MODEL');
  });

  it('retries boundedly on 429 quota/rate-limit errors and falls back cleanly', async () => {
    let attempts = 0;
    const result = await generateStructuredAnalysis({
      prompt: 'Test quota',
      maxRetries: 1,
      fallback: () => ({ ok: false }),
      _clientOverride: {
        models: {
          generateContent: async () => {
            attempts += 1;
            throw new Error('got status: 429 RESOURCE_EXHAUSTED quota exceeded');
          },
        },
      },
    });

    expect(attempts).toBe(2);
    expect(result.mode).toBe('deterministic-fallback');
    expect(result.errorCategory).toBe('RATE_LIMIT_QUOTA');
  });

  it('recovers from transient 503 error on retry and validates structured JSON', async () => {
    let attempts = 0;
    const result = await generateStructuredAnalysis({
      prompt: 'Test transient recovery',
      maxRetries: 1,
      validate: (d) => d && d.ok === true && typeof d.note === 'string',
      fallback: () => ({ ok: false, note: 'fallback' }),
      _clientOverride: {
        models: {
          generateContent: async () => {
            attempts += 1;
            if (attempts === 1) {
              throw new Error('got status: 503 Service Unavailable');
            }
            return { text: '```json\n{"ok":true,"note":"recovered"}\n```' };
          },
        },
      },
    });

    expect(attempts).toBe(2);
    expect(result.mode).toBe('gemini-advisory');
    expect(result.data).toEqual({ ok: true, note: 'recovered' });
  });

  it('enforces request timeout and falls back deterministically', async () => {
    const result = await generateStructuredAnalysis({
      prompt: 'Test timeout',
      timeoutMs: 200,
      maxRetries: 0,
      fallback: () => ({ timedOut: true }),
      _clientOverride: {
        models: {
          generateContent: () => new Promise(() => {}), // Never resolves
        },
      },
    });

    expect(result.mode).toBe('deterministic-fallback');
    expect(result.errorCategory).toBe('TRANSIENT_ERROR');
    expect(result.data).toEqual({ timedOut: true });
  });

  it('falls back when Gemini returns invalid JSON or fails schema validation', async () => {
    const badSchema = await generateStructuredAnalysis({
      prompt: 'Test schema check',
      validate: (d) => Boolean(d?.requiredField),
      fallback: () => ({ requiredField: 'safe-default' }),
      _clientOverride: {
        models: {
          generateContent: async () => ({ text: '{"wrongField": 123}' }),
        },
      },
    });

    expect(badSchema.mode).toBe('deterministic-fallback');
    expect(badSchema.errorCategory).toBe('SCHEMA_VALIDATION_FAILED');
    expect(badSchema.data.requiredField).toBe('safe-default');
  });

  it('computeCandidateRoutes avoids blocked roads and marks routes simulated & unverified', () => {
    const origin = { lat: 13.0827, lng: 80.2707 };
    const destination = { lat: 13.052, lng: 80.268 };
    const blockedRoads = [
      {
        id: 'blk-1',
        name: 'Riverfront Causeway Bridge',
        reason: 'Flooded',
        start: { lat: 13.065, lng: 80.259 },
        end: { lat: 13.056, lng: 80.264 },
      },
    ];

    expect(haversineDistanceKm(origin, destination)).toBeGreaterThan(2);

    const plan = computeCandidateRoutes({
      origin,
      destination,
      originName: 'North Depot',
      destinationName: 'East Basin',
      blockedRoads,
    });

    expect(plan.isSimulated).toBe(true);
    expect(plan.safetyVerified).toBe(false);
    expect(plan.recommendedRoute.avoidsBlockedRoads).toBe(true);
    expect(plan.recommendedRoute.safetyVerified).toBe(false);
    expect(plan.avoidedBlockedRoads).toHaveLength(1);
    expect(plan.alternatives).toHaveLength(2);
  });

  it('SupplyManagementAgent deterministically detects shortages without over-allocating', async () => {
    const agent = new SupplyManagementAgent();
    const res = await agent.execute({
      prioritizedRequests: [
        {
          requestId: 'req-1',
          areaId: 'area-1',
          areaName: 'Test Camp',
          priorityScore: 90,
          items: [{ category: 'water', itemName: 'Water', quantity: 200, unit: 'packs' }],
        },
      ],
      inventory: [
        {
          id: 'inv-1',
          depotId: 'depot-north',
          depotName: 'North Hub',
          depotLocation: { lat: 13.08, lng: 80.27 },
          itemName: 'Water',
          category: 'water',
          unit: 'packs',
          quantityAvailable: 80,
          quantityReserved: 0,
          reorderThreshold: 50,
        },
      ],
    });

    expect(res.output.allocations[0].manifest[0].quantity).toBe(80);
    expect(res.output.shortages).toHaveLength(1);
    expect(res.output.shortages[0].shortfallQuantity).toBe(120);
  });
});
