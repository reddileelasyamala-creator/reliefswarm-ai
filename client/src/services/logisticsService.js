import { apiRequest } from './apiClient.js';

// Overview & Simulation
export const fetchOverview = () => apiRequest('/overview');
export const triggerFloodSimulation = (runSwarm = true) =>
  apiRequest('/simulation/flood', {
    method: 'POST',
    body: JSON.stringify({ runSwarm }),
  });
export const resetSimulation = () =>
  apiRequest('/simulation/reset', { method: 'POST' });

// Disasters & Affected Areas
export const fetchDisasters = () => apiRequest('/disasters');
export const createDisaster = (payload) =>
  apiRequest('/disasters', { method: 'POST', body: JSON.stringify(payload) });
export const updateDisaster = (id, payload) =>
  apiRequest(`/disasters/${id}`, { method: 'PATCH', body: JSON.stringify(payload) });
export const addAffectedArea = (disasterId, payload) =>
  apiRequest(`/disasters/${disasterId}/areas`, {
    method: 'POST',
    body: JSON.stringify(payload),
  });

// Relief Requests
export const fetchRequests = () => apiRequest('/requests');
export const createRequest = (payload) =>
  apiRequest('/requests', { method: 'POST', body: JSON.stringify(payload) });
export const updateRequestStatus = (id, status) =>
  apiRequest(`/requests/${id}/status`, {
    method: 'PATCH',
    body: JSON.stringify({ status }),
  });

// Inventory
export const fetchInventory = () => apiRequest('/inventory');
export const createInventoryItem = (payload) =>
  apiRequest('/inventory', { method: 'POST', body: JSON.stringify(payload) });
export const adjustInventoryItem = (id, payload) =>
  apiRequest(`/inventory/${id}`, { method: 'PATCH', body: JSON.stringify(payload) });

// Fleet
export const fetchFleet = () => apiRequest('/fleet');
export const registerVehicle = (payload) =>
  apiRequest('/fleet', { method: 'POST', body: JSON.stringify(payload) });
export const updateVehicle = (id, payload) =>
  apiRequest(`/fleet/${id}`, { method: 'PATCH', body: JSON.stringify(payload) });

// Routes & Blocked Roads
export const fetchRoutes = () => apiRequest('/routes');
export const planRoute = (payload) =>
  apiRequest('/routes/plan', { method: 'POST', body: JSON.stringify(payload) });
export const reportBlockedRoad = (payload) =>
  apiRequest('/routes/blocked-roads', {
    method: 'POST',
    body: JSON.stringify(payload),
  });

// Deliveries & Human Approval
export const fetchDeliveries = () => apiRequest('/deliveries');
export const approveDelivery = (id, payload = {}) =>
  apiRequest(`/deliveries/${id}/approve`, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
export const rejectDelivery = (id, payload = {}) =>
  apiRequest(`/deliveries/${id}/reject`, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
export const updateDeliveryStatus = (id, status) =>
  apiRequest(`/deliveries/${id}/status`, {
    method: 'PATCH',
    body: JSON.stringify({ status }),
  });

// AI Agents
export const runSwarmCycle = (disasterId, idempotencyKey) =>
  apiRequest('/agents/coordinate', {
    method: 'POST',
    body: JSON.stringify({ disasterId, idempotencyKey }),
  });
