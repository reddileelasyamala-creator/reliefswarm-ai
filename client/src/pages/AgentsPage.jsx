import { useCallback, useEffect, useState } from 'react';
import { Bot, Play, ShieldCheck } from 'lucide-react';
import { fetchRegisteredAgents } from '../services/agentService.js';
import { fetchDisasters, runSwarmCycle } from '../services/logisticsService.js';
import LoadingState from '../components/common/LoadingState.jsx';
import ErrorState from '../components/common/ErrorState.jsx';
import StatusBadge from '../components/common/StatusBadge.jsx';

export default function AgentsPage() {
  const [agents, setAgents] = useState([]);
  const [logs, setLogs] = useState([]);
  const [disasters, setDisasters] = useState([]);
  const [selectedDisasterId, setSelectedDisasterId] = useState('');
  const [lastCycle, setLastCycle] = useState(null);
  const [loading, setLoading] = useState(true);
  const [running, setRunning] = useState(false);
  const [error, setError] = useState(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [agentRes, disRes] = await Promise.all([fetchRegisteredAgents(), fetchDisasters()]);
      setAgents(agentRes?.data || []);
      setLogs(agentRes?.logs || []);
      const disList = disRes?.data || [];
      setDisasters(disList);
      if (disList.length > 0 && !selectedDisasterId) {
        setSelectedDisasterId(disList[0].id);
      }
    } catch (err) {
      setError(err.message || 'Unable to fetch swarm agents.');
    } finally {
      setLoading(false);
    }
  }, [selectedDisasterId]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleRunCycle = async () => {
    setRunning(true);
    setError(null);
    try {
      const res = await runSwarmCycle(
        selectedDisasterId || undefined,
        `agent-ui-${Date.now()}`
      );
      setLastCycle(res.data);
      await loadData();
    } catch (err) {
      setError(err.message || 'Swarm cycle execution failed.');
    } finally {
      setRunning(false);
    }
  };

  if (loading && agents.length === 0) {
    return <LoadingState label="Loading 7-agent swarm architecture..." />;
  }

  return (
    <div className="space-y-6">
      <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-xs">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <div className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-semibold text-emerald-700">
              <ShieldCheck className="h-3.5 w-3.5" />
              Human-in-the-Loop Safety Enforced
            </div>
            <h2 className="mt-2 text-lg font-bold text-slate-900">
              Multi-Agent Swarm Orchestration
            </h2>
            <p className="mt-1 text-sm text-slate-600">
              Seven specialized agents coordinate through the Coordinator Agent. Gemini provides advisory JSON analysis with deterministic fallbacks; human approval is required before dispatch.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label="Target disaster for swarm cycle"
              value={selectedDisasterId}
              onChange={(e) => setSelectedDisasterId(e.target.value)}
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium"
            >
              {disasters.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.title} ({d.severity})
                </option>
              ))}
            </select>
            <button
              type="button"
              disabled={running}
              onClick={handleRunCycle}
              className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-60"
            >
              <Play className="h-4 w-4" />
              {running ? 'Running Swarm...' : 'Execute Coordinator Cycle'}
            </button>
          </div>
        </div>

        {error && (
          <div className="mt-4">
            <ErrorState title="Swarm Execution Error" message={error} onRetry={loadData} />
          </div>
        )}
      </div>

      {/* Latest Cycle Trace */}
      {lastCycle && (
        <section className="rounded-xl border border-emerald-200 bg-emerald-50/50 p-5">
          <h3 className="text-sm font-bold text-emerald-950">
            Latest Swarm Cycle Report ({lastCycle.cycleId})
          </h3>
          <p className="mt-1 text-xs text-emerald-900">{lastCycle.explanation}</p>
          <div className="mt-3 grid gap-3 md:grid-cols-2 lg:grid-cols-3">
            {(lastCycle.steps || []).map((step) => (
              <div key={step.agentId} className="rounded-lg border border-emerald-200 bg-white p-3 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-slate-900">{step.agentName}</span>
                  <StatusBadge status="standby" label={step.decisionMode} />
                </div>
                <p className="mt-1.5 text-slate-600">{step.explanation}</p>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* 7 Agent Cards */}
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {agents.map((agent) => (
          <article
            key={agent.id}
            className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-5 shadow-xs"
          >
            <div>
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-2.5">
                  <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-slate-100 text-slate-700">
                    <Bot className="h-5 w-5" />
                  </div>
                  <div>
                    <h3 className="text-sm font-semibold text-slate-900">{agent.name}</h3>
                    <p className="text-xs text-slate-500">{agent.role}</p>
                  </div>
                </div>
                <StatusBadge status={agent.status} />
              </div>
              <p className="mt-3 text-sm text-slate-600">{agent.description}</p>
              {agent.lastSummary && (
                <div className="mt-3 rounded-lg bg-slate-50 p-2.5 text-xs text-slate-700">
                  <span className="font-semibold">Last output:</span> {agent.lastSummary}
                </div>
              )}
            </div>

            <div className="mt-4 flex items-center justify-between border-t border-slate-100 pt-3 text-[11px] text-slate-500">
              <span>Mode: {agent.lastDecisionMode || 'deterministic'}</span>
              <span>{agent.lastRunAt ? new Date(agent.lastRunAt).toLocaleTimeString() : 'Not run yet'}</span>
            </div>
          </article>
        ))}
      </div>

      {/* Audit Log Stream */}
      <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
        <h3 className="text-sm font-semibold text-slate-900">Agent Execution Audit Logs</h3>
        <div className="mt-3 overflow-x-auto">
          <table className="min-w-full divide-y divide-slate-200 text-left text-xs">
            <thead className="bg-slate-50 text-slate-500">
              <tr>
                <th className="px-3 py-2 font-medium">Time</th>
                <th className="px-3 py-2 font-medium">Agent</th>
                <th className="px-3 py-2 font-medium">Event</th>
                <th className="px-3 py-2 font-medium">Mode</th>
                <th className="px-3 py-2 font-medium">Explanation</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {logs.map((log) => (
                <tr key={log.id}>
                  <td className="whitespace-nowrap px-3 py-2 text-slate-500">
                    {new Date(log.createdAt).toLocaleTimeString()}
                  </td>
                  <td className="whitespace-nowrap px-3 py-2 font-medium text-slate-900">
                    {log.agentName}
                  </td>
                  <td className="whitespace-nowrap px-3 py-2 text-slate-600">{log.eventType}</td>
                  <td className="whitespace-nowrap px-3 py-2">
                    <StatusBadge status={log.status} label={log.decisionMode} />
                  </td>
                  <td className="px-3 py-2 text-slate-700">{log.summary}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
