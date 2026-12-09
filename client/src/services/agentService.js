import { apiRequest } from './apiClient.js';

export function fetchRegisteredAgents() {
  return apiRequest('/agents');
}
