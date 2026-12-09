import {
  getConfiguredGeminiApiKey,
  getConfiguredGeminiModel,
  getGeminiClient,
  getGeminiStatus,
  isGeminiEnabled,
} from '../config/gemini.js';

export function getGeminiHealth() {
  return getGeminiStatus();
}

function sanitizeErrorMessage(message) {
  const raw = String(message || 'Gemini invocation failed.');
  const key = getConfiguredGeminiApiKey().trim();
  if (key && raw.includes(key)) {
    return raw.split(key).join('[REDACTED]');
  }
  return raw.replace(/AIza[0-9A-Za-z_-]{10,}/g, '[REDACTED]').replace(/AQ\.[0-9A-Za-z._-]{10,}/g, '[REDACTED]');
}

export function classifyGeminiError(error) {
  const message = sanitizeErrorMessage(error?.message || '');
  const statusMatch = message.match(/got status:\s*(\d{3})/i) || message.match(/"code"\s*:\s*(\d{3})/);
  const status = Number(error?.status ?? error?.statusCode ?? error?.code ?? statusMatch?.[1]);
  const upper = message.toUpperCase();

  if (
    status === 401 ||
    status === 403 ||
    upper.includes('API_KEY_INVALID') ||
    upper.includes('API KEY NOT VALID') ||
    upper.includes('PERMISSION_DENIED') ||
    upper.includes('UNAUTHENTICATED') ||
    upper.includes('UNAUTHORIZED')
  ) {
    return {
      category: 'AUTH_OR_PERMISSION_ERROR',
      retryable: false,
      reason: 'Gemini API authentication or permission failed.',
    };
  }

  if (
    status === 404 ||
    upper.includes('NOT_FOUND') ||
    upper.includes('NO LONGER AVAILABLE') ||
    (upper.includes('MODEL') && (upper.includes('NOT FOUND') || upper.includes('NOT SUPPORTED')))
  ) {
    return {
      category: 'INVALID_MODEL',
      retryable: false,
      reason: `Configured Gemini model "${getConfiguredGeminiModel()}" is unavailable or unsupported.`,
    };
  }

  if (status === 429 || upper.includes('RESOURCE_EXHAUSTED') || upper.includes('QUOTA') || upper.includes('RATE LIMIT')) {
    return {
      category: 'RATE_LIMIT_QUOTA',
      retryable: true,
      reason: 'Gemini API rate limit or quota exceeded.',
    };
  }

  if (status === 400 || upper.includes('INVALID_ARGUMENT')) {
    return {
      category: 'INVALID_REQUEST',
      retryable: false,
      reason: 'Gemini API rejected invalid request arguments.',
    };
  }

  if (
    error?.name === 'SyntaxError' ||
    upper.includes('JSON') ||
    upper.includes('SCHEMA_VALIDATION_FAILED')
  ) {
    return {
      category: 'INVALID_AI_OUTPUT',
      retryable: false,
      reason: 'Gemini response did not return valid structured JSON.',
    };
  }

  if (
    status >= 500 ||
    upper.includes('TIMED OUT') ||
    upper.includes('TIMEOUT') ||
    upper.includes('ECONNRESET') ||
    upper.includes('ETIMEDOUT') ||
    upper.includes('UNAVAILABLE') ||
    upper.includes('FETCH FAILED')
  ) {
    return {
      category: 'TRANSIENT_ERROR',
      retryable: true,
      reason: message || 'Transient Gemini service error.',
    };
  }

  return {
    category: 'UNKNOWN_GEMINI_ERROR',
    retryable: false,
    reason: message || 'Gemini invocation failed.',
  };
}

function parseJsonResponseText(rawText) {
  const trimmed = String(rawText || '').trim();
  const stripped = trimmed
    .replace(/^```json\s*/i, '')
    .replace(/^```\s*/i, '')
    .replace(/\s*```$/, '')
    .trim();
  return JSON.parse(stripped);
}

/**
 * Invokes Google Gemini with strict JSON output, input validation, timeout protection,
 * transient-only bounded retries, schema validation, and deterministic fallback behavior.
 *
 * LLMs are used strictly for advisory analysis and human-readable explanations,
 * never for unsupervised safety-critical dispatch, inventory math, or capacity checks.
 */
export async function generateStructuredAnalysis({
  prompt,
  validate,
  fallback,
  timeoutMs = process.env.VERCEL === '1' ? 1800 : 3500,
  maxRetries = process.env.VERCEL === '1' ? 0 : 1,
  _clientOverride = null,
}) {
  if (typeof fallback !== 'function') {
    throw new Error('generateStructuredAnalysis requires a fallback function.');
  }

  if (typeof prompt !== 'string' || prompt.trim().length === 0) {
    return {
      mode: 'deterministic-fallback',
      errorCategory: 'INVALID_INPUT',
      reason: 'Prompt must be a non-empty string.',
      attempts: 0,
      data: fallback(),
    };
  }

  const client = _clientOverride || getGeminiClient();
  if (!client) {
    return {
      mode: 'deterministic-fallback',
      errorCategory: isGeminiEnabled() ? 'UNCONFIGURED' : 'DISABLED',
      reason: isGeminiEnabled()
        ? 'Gemini API key is not configured.'
        : 'Gemini integration is disabled via GEMINI_ENABLED=false.',
      attempts: 0,
      data: fallback(),
    };
  }

  const boundedTimeoutMs = Math.min(30_000, Math.max(200, Number(timeoutMs) || 5000));
  const boundedRetries = Math.min(2, Math.max(0, Number(maxRetries) || 0));
  const model = getConfiguredGeminiModel();

  let lastClassification = null;

  for (let attempt = 1; attempt <= boundedRetries + 1; attempt += 1) {
    let timerId = null;
    try {
      const apiPromise = client.models.generateContent({
        model,
        contents: prompt,
        config: {
          responseMimeType: 'application/json',
          temperature: 0.2,
        },
      });

      const timeoutPromise = new Promise((_, reject) => {
        timerId = setTimeout(() => {
          reject(new Error(`Gemini request timed out after ${boundedTimeoutMs}ms`));
        }, boundedTimeoutMs);
      });

      const response = await Promise.race([apiPromise, timeoutPromise]);
      const rawText = typeof response?.text === 'function' ? response.text() : response?.text || '';
      const parsed = parseJsonResponseText(rawText);

      if (typeof validate === 'function' && !validate(parsed)) {
        return {
          mode: 'deterministic-fallback',
          errorCategory: 'SCHEMA_VALIDATION_FAILED',
          reason: 'Gemini response failed structured schema validation.',
          attempts: attempt,
          data: fallback(),
        };
      }

      return {
        mode: 'gemini-advisory',
        errorCategory: null,
        reason: null,
        attempts: attempt,
        model,
        data: parsed,
      };
    } catch (error) {
      lastClassification = classifyGeminiError(error);

      if (!lastClassification.retryable || attempt > boundedRetries) {
        break;
      }

      await new Promise((resolve) => setTimeout(resolve, Math.min(500, 150 * attempt)));
    } finally {
      if (timerId) clearTimeout(timerId);
    }
  }

  return {
    mode: 'deterministic-fallback',
    errorCategory: lastClassification?.category || 'FALLBACK',
    reason: lastClassification?.reason || 'Gemini invocation failed.',
    attempts: boundedRetries + 1,
    data: fallback(),
  };
}
