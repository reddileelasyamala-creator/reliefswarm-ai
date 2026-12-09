const rawConfiguredUrl = (import.meta.env.VITE_API_BASE_URL || '').trim();
const isLocalhostUrl = /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?/i.test(rawConfiguredUrl);
const API_BASE_URL = (
  !rawConfiguredUrl || (import.meta.env.PROD && isLocalhostUrl)
    ? '/api'
    : rawConfiguredUrl
).replace(/\/$/, '');
const TOKEN_STORAGE_KEY = 'reliefswarm_auth_token';

let memoryAuthToken = null;

export function getAuthToken() {
  try {
    return sessionStorage.getItem(TOKEN_STORAGE_KEY) || memoryAuthToken;
  } catch {
    return memoryAuthToken;
  }
}

export function setAuthToken(token) {
  memoryAuthToken = token || null;
  try {
    if (token) {
      sessionStorage.setItem(TOKEN_STORAGE_KEY, token);
    } else {
      sessionStorage.removeItem(TOKEN_STORAGE_KEY);
    }
  } catch {
    // Ignore storage errors in restricted environments
  }
}

export class ApiError extends Error {
  constructor(message, status, code, details) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export async function apiRequest(endpoint, options = {}) {
  const normalizedEndpoint = endpoint.startsWith('/') ? endpoint : `/${endpoint}`;
  const url = `${API_BASE_URL}${normalizedEndpoint}`;
  const token = getAuthToken();

  const headers = {
    'Content-Type': 'application/json',
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...options.headers,
  };

  const response = await fetch(url, {
    ...options,
    headers,
  });

  let payload = null;
  try {
    payload = await response.json();
  } catch {
    payload = null;
  }

  if (!response.ok) {
    const message = payload?.error?.message || `Request failed with status ${response.status}`;
    const code = payload?.error?.code || 'HTTP_ERROR';
    const details = payload?.error?.details;
    throw new ApiError(message, response.status, code, details);
  }

  return payload;
}
