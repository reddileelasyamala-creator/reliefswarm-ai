import { generateId } from '../services/dataStore.js';

/**
 * BaseAgent defines the standard I/O contract, retry wrapper,
 * execution telemetry, and error recovery hooks for all ReliefSwarm AI agents.
 */
export class BaseAgent {
  constructor({ id, name, role, description, subscriptions = [], publishes = [] }) {
    this.id = id;
    this.name = name;
    this.role = role;
    this.description = description;
    this.subscriptions = subscriptions;
    this.publishes = publishes;
    this.status = 'standby';
    this.lastRunAt = null;
    this.lastExecutionId = null;
    this.lastSummary = null;
    this.lastDecisionMode = 'deterministic';
  }

  getMetadata() {
    return {
      id: this.id,
      name: this.name,
      role: this.role,
      description: this.description,
      subscriptions: this.subscriptions,
      publishes: this.publishes,
      status: this.status,
      lastRunAt: this.lastRunAt,
      lastExecutionId: this.lastExecutionId,
      lastSummary: this.lastSummary,
      lastDecisionMode: this.lastDecisionMode,
    };
  }

  recordExecution({ executionId, summary, decisionMode = 'deterministic', status = 'standby' }) {
    this.lastRunAt = new Date().toISOString();
    this.lastExecutionId = executionId || this.lastExecutionId;
    this.lastSummary = summary;
    this.lastDecisionMode = decisionMode;
    this.status = status;
  }

  /**
   * Executes an agent step with structured execution ID, timestamps,
   * bounded retry handling, and standardized output envelope.
   */
  async run(input = {}, { maxRetries = 1 } = {}) {
    const executionId = generateId(`exec-${this.id}`);
    const startedAt = new Date().toISOString();
    const startMs = Date.now();
    let attempts = 0;
    let lastError = null;

    while (attempts <= maxRetries) {
      attempts += 1;
      try {
        const result = await this.execute(input, { executionId, attempt: attempts });
        const completedAt = new Date().toISOString();

        return {
          executionId,
          agentId: this.id,
          agentName: this.name,
          status: result.status || 'completed',
          startedAt,
          completedAt,
          durationMs: Date.now() - startMs,
          attempts,
          decisionMode: result.decisionMode || 'deterministic',
          fallbackReason: result.fallbackReason || null,
          explanation: result.explanation || '',
          input: result.input || {},
          output: result.output || {},
        };
      } catch (err) {
        lastError = err;
        if (attempts <= maxRetries) {
          await new Promise((resolve) => setTimeout(resolve, 25 * attempts));
        }
      }
    }

    const completedAt = new Date().toISOString();
    this.recordExecution({
      executionId,
      summary: `Agent execution failed: ${lastError?.message || 'Unknown error'}`,
      decisionMode: 'error-recovery',
      status: 'error',
    });

    throw lastError;
  }

  async execute(_input = {}, _meta = {}) {
    throw new Error(`${this.name} must implement execute(input).`);
  }
}
