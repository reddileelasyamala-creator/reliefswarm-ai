import { GoogleGenAI } from '@google/genai';
import { env } from './env.js';

let cachedClient = null;
let cachedApiKey = '';

export function isGeminiEnabled() {
  if (process.env.NODE_ENV === 'test' && process.env.ALLOW_LIVE_GEMINI_IN_TEST !== 'true') {
    return false;
  }
  const raw = process.env.GEMINI_ENABLED ?? (env.geminiEnabled ? 'true' : 'false');
  return String(raw).toLowerCase() !== 'false';
}

export function getConfiguredGeminiApiKey() {
  return process.env.GEMINI_API_KEY ?? env.geminiApiKey ?? '';
}

export function getConfiguredGeminiModel() {
  return process.env.GEMINI_MODEL || env.geminiModel || 'gemini-3.5-flash-lite';
}

/**
 * Returns a GoogleGenAI client if GEMINI_ENABLED is true and GEMINI_API_KEY is configured.
 * Keeps API keys strictly server-side and never logs or exposes the key.
 */
export function getGeminiClient() {
  if (!isGeminiEnabled()) {
    return null;
  }

  const apiKey = getConfiguredGeminiApiKey().trim();
  if (!apiKey || apiKey === 'your_gemini_api_key_here') {
    return null;
  }

  if (!cachedClient || cachedApiKey !== apiKey) {
    cachedClient = new GoogleGenAI({ apiKey });
    cachedApiKey = apiKey;
  }

  return cachedClient;
}

export function getGeminiStatus() {
  const apiKey = getConfiguredGeminiApiKey().trim();
  const configured = Boolean(apiKey && apiKey !== 'your_gemini_api_key_here');

  return {
    enabled: isGeminiEnabled(),
    configured,
    model: getConfiguredGeminiModel(),
  };
}
