import { CoordinatorAgent } from './coordinatorAgent.js';

const coordinatorAgent = new CoordinatorAgent();

export function getCoordinatorAgent() {
  return coordinatorAgent;
}

export function getRegisteredAgents() {
  return coordinatorAgent.getAllAgents();
}
