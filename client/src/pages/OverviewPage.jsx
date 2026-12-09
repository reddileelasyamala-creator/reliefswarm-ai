import { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Bot,
  Package,
  Play,
  Plus,
  RotateCcw,
  Truck,
  Users,
} from 'lucide-react';
import {
  createDisaster,
  fetchOverview,
  resetSimulation,
  runSwarmCycle,
  triggerFloodSimulation,
} from '../services/logisticsService.js';
import LoadingState from '../components/common/LoadingState.jsx';
import ErrorState from '../components/common/ErrorState.jsx';
import StatusBadge from '../components/common/StatusBadge.jsx';
import InteractiveMap from '../components/common/InteractiveMap.jsx';

export default function OverviewPage() {
  const [overview, setOverview] = useState(null);
  const [storageMode, setStorageMode] = useState('simulation');
  const [loading, setLoading] = useState(true);
  const [actionBusy, setActionBusy] = useState(false);
  const [error, setError] = useState(null);
  const [actionMessage, setActionMessage] = useState(null);
  const [showCreateForm, setShowCreateForm] = useState(false);
  const [formData, setFormData] = useState({
    title: '',
    type: 'flood',
    severity: 'high',
    radiusKm: 10,
    affectedAreaName: '',
    estimatedPopulation: 2500,
  });

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetchOverview();
      setOverview(res.data);
      setStorageMode(res.storageMode || 'simulation');
    } catch (err) {
      setError(err.message || 'Failed to load command overview.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleFloodSimulation = async () => {
    setActionBusy(true);
    setActionMessage(null);
    setError(null);
    try {
      const res = await triggerFloodSimulation(true);
      const createdDeliveries = res.data?.swarmResult?.createdDeliveries?.length || 0;
      setActionMessage(
        `Flood simulation launched (${res.data?.disaster?.title}). Swarm queued ${createdDeliveries} delivery proposal(s) for human approval.`
      );
      await loadData();
    } catch (err) {
      setError(err.message || 'Flood simulation failed.');
    } finally {
      setActionBusy(false);
    }
  };

  const handleRunSwarm = async () => {
    setActionBusy(true);
    setActionMessage(null);
    setError(null);
    try {
      const idempotencyKey = `ui-${Date.now()}`;
      const res = await runSwarmCycle(undefined, idempotencyKey);
      setActionMessage(res.data?.explanation || 'Swarm cycle completed.');
      await loadData();
    } catch (err) {
      setError(err.message || 'Swarm execution failed.');
    } finally {
      setActionBusy(false);
    }
  };

  const handleResetDemo = async () => {
    setActionBusy(true);
    setActionMessage(null);
    setError(null);
    try {
      await resetSimulation();
      setActionMessage('Simulation data reset to clean baseline.');
      await loadData();
    } catch (err) {
      setError(err.message || 'Unable to reset simulation.');
    } finally {
      setActionBusy(false);
    }
  };

  const handleCreateDisaster = async (e) => {
    e.preventDefault();
    setActionBusy(true);
    setActionMessage(null);
    setError(null);
    try {
      const res = await createDisaster(formData);
      setActionMessage(`Created disaster event "${res.data.title}".`);
      setFormData({
        title: '',
        type: 'flood',
        severity: 'high',
        radiusKm: 10,
        affectedAreaName: '',
        estimatedPopulation: 2500,
      });
      setShowCreateForm(false);
      await loadData();
    } catch (err) {
      setError(err.message || 'Failed to create disaster event.');
    } finally {
      setActionBusy(false);
    }
  };

  if (loading && !overview) {
    return <LoadingState label="Loading command center metrics..." />;
  }

  if (error && !overview) {
    return <ErrorState title="Command Center Unavailable" message={error} onRetry={loadData} />;
  }

  const stats = overview?.stats || {};
  const vehicleStats = stats.vehicleStats || {};
  const deliveryStats = stats.deliveryStats || {};

  return (
    <div className="space-y-6">
      {/* Header & Controls */}
      <section className="rounded-xl border border-slate-200 bg-white p-6 shadow-xs">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <StatusBadge
                status={storageMode === 'firestore' ? 'resolved' : 'simulated'}
                label={storageMode === 'firestore' ? 'Firestore Live Data' : 'Simulated Demo Data'}
              />
              {deliveryStats.pendingApproval > 0 && (
                <StatusBadge
                  status="pending"
                  label={`${deliveryStats.pendingApproval} Pending Human Approval`}
                />
              )}
            </div>
            <h2 className="mt-2 text-xl font-bold text-slate-900">
              ReliefSwarm AI Operations Dashboard
            </h2>
            <p className="mt-1 text-sm text-slate-600">
              Real-time emergency logistics telemetry, multi-agent coordination, and human-in-the-loop dispatch control.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={actionBusy}
              onClick={handleFloodSimulation}
              className="inline-flex items-center gap-1.5 rounded-lg bg-rose-600 px-3.5 py-2 text-xs font-semibold text-white shadow-xs transition hover:bg-rose-700 disabled:opacity-60"
            >
              <AlertTriangle className="h-4 w-4" />
              Simulate Flood Emergency
            </button>

            <button
              type="button"
              disabled={actionBusy}
              onClick={handleRunSwarm}
              className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white shadow-xs transition hover:bg-emerald-700 disabled:opacity-60"
            >
              <Play className="h-4 w-4" />
              Run Swarm Cycle
            </button>

            <button
              type="button"
              onClick={() => setShowCreateForm((v) => !v)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 transition hover:bg-slate-50"
            >
              <Plus className="h-4 w-4" />
              New Disaster
            </button>

            {storageMode === 'simulation' && (
              <button
                type="button"
                disabled={actionBusy}
                onClick={handleResetDemo}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-600 transition hover:bg-slate-50 disabled:opacity-60"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Reset Demo
              </button>
            )}
          </div>
        </div>

        {actionMessage && (
          <div className="mt-4 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs font-medium text-emerald-800">
            {actionMessage}
          </div>
        )}

        {error && (
          <div className="mt-4">
            <ErrorState title="Action Error" message={error} onRetry={loadData} />
          </div>
        )}

        {showCreateForm && (
          <form
            onSubmit={handleCreateDisaster}
            className="mt-5 grid gap-3 rounded-lg border border-slate-200 bg-slate-50 p-4 sm:grid-cols-2 lg:grid-cols-3"
          >
            <div>
              <label htmlFor="ov-title" className="block text-xs font-medium text-slate-700">
                Disaster Title
              </label>
              <input
                id="ov-title"
                required
                value={formData.title}
                onChange={(e) => setFormData({ ...formData, title: e.target.value })}
                placeholder="e.g., Coastal Cyclone Surge"
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm"
              />
            </div>
            <div>
              <label htmlFor="ov-type" className="block text-xs font-medium text-slate-700">
                Hazard Type
              </label>
              <select
                id="ov-type"
                value={formData.type}
                onChange={(e) => setFormData({ ...formData, type: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm"
              >
                <option value="flood">Flood</option>
                <option value="earthquake">Earthquake</option>
                <option value="cyclone">Cyclone</option>
                <option value="wildfire">Wildfire</option>
                <option value="landslide">Landslide</option>
              </select>
            </div>
            <div>
              <label htmlFor="ov-sev" className="block text-xs font-medium text-slate-700">
                Severity
              </label>
              <select
                id="ov-sev"
                value={formData.severity}
                onChange={(e) => setFormData({ ...formData, severity: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm"
              >
                <option value="low">Low</option>
                <option value="moderate">Moderate</option>
                <option value="high">High</option>
                <option value="critical">Critical</option>
              </select>
            </div>
            <div>
              <label htmlFor="ov-area" className="block text-xs font-medium text-slate-700">
                Primary Affected Area (Optional)
              </label>
              <input
                id="ov-area"
                value={formData.affectedAreaName}
                onChange={(e) => setFormData({ ...formData, affectedAreaName: e.target.value })}
                placeholder="e.g., Harbor Shelter Ward 3"
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm"
              />
            </div>
            <div>
              <label htmlFor="ov-pop" className="block text-xs font-medium text-slate-700">
                Est. Affected Population
              </label>
              <input
                id="ov-pop"
                type="number"
                min="1"
                value={formData.estimatedPopulation}
                onChange={(e) =>
                  setFormData({ ...formData, estimatedPopulation: Number(e.target.value) })
                }
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm"
              />
            </div>
            <div className="flex items-end gap-2">
              <button
                type="submit"
                disabled={actionBusy}
                className="rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-60"
              >
                Create Event
              </button>
              <button
                type="button"
                onClick={() => setShowCreateForm(false)}
                className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-600"
              >
                Cancel
              </button>
            </div>
          </form>
        )}
      </section>

      {/* Emergency KPIs */}
      <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium uppercase tracking-wider text-slate-500">
              Active Disasters
            </span>
            <Activity className="h-4.5 w-4.5 text-rose-600" />
          </div>
          <p className="mt-3 text-2xl font-bold text-slate-900">
            {stats.activeDisastersCount ?? 0}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            {stats.affectedAreasCount ?? 0} tracked zone(s) · {stats.openRequestsCount ?? 0} open request(s)
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium uppercase tracking-wider text-slate-500">
              Affected Population
            </span>
            <Users className="h-4.5 w-4.5 text-amber-600" />
          </div>
          <p className="mt-3 text-2xl font-bold text-slate-900">
            {Number(stats.totalAffectedPopulation || 0).toLocaleString()}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            Across monitored emergency shelters
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium uppercase tracking-wider text-slate-500">
              Resource Availability
            </span>
            <Package className="h-4.5 w-4.5 text-emerald-600" />
          </div>
          <p className="mt-3 text-2xl font-bold text-slate-900">
            {Number(stats.totalAvailableUnits || 0).toLocaleString()} units
          </p>
          <p className="mt-1 text-xs text-slate-500">
            {Number(stats.totalStockUnits ?? stats.totalAvailableUnits ?? 0).toLocaleString()} total · {stats.totalReservedUnits ?? 0} reserved · {stats.lowStockCount ?? 0} low-stock
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium uppercase tracking-wider text-slate-500">
              Fleet &amp; Deliveries
            </span>
            <Truck className="h-4.5 w-4.5 text-sky-600" />
          </div>
          <p className="mt-3 text-2xl font-bold text-slate-900">
            {vehicleStats.available ?? 0} / {vehicleStats.total ?? 0} ready
          </p>
          <p className="mt-1 text-xs text-slate-500">
            {deliveryStats.inTransit ?? 0} in transit · {deliveryStats.delivered ?? 0} delivered
          </p>
        </div>
      </section>

      {/* Interactive Tactical Map */}
      <InteractiveMap
        disasters={overview?.activeDisasters || []}
        affectedAreas={overview?.affectedAreas || []}
        depots={overview?.depots || []}
        vehicles={overview?.vehicles || []}
        blockedRoads={overview?.blockedRoads || []}
      />

      {/* Lower Grid: Active Alerts, Agent Status, Recent Activity */}
      <section className="grid gap-6 lg:grid-cols-3">
        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
          <h3 className="text-sm font-semibold text-slate-900">Active Disaster Alerts</h3>
          <div className="mt-3 space-y-3">
            {(overview?.activeDisasters || []).length === 0 ? (
              <p className="text-xs text-slate-500">No active alerts.</p>
            ) : (
              overview.activeDisasters.map((dis) => (
                <div key={dis.id} className="rounded-lg border border-slate-100 bg-slate-50 p-3">
                  <div className="flex items-start justify-between gap-2">
                    <p className="text-xs font-semibold text-slate-900">{dis.title}</p>
                    <StatusBadge status={dis.severity} />
                  </div>
                  <p className="mt-1 text-[11px] text-slate-500">
                    Type: {dis.type} · Radius: {dis.radiusKm} km · Status: {dis.status}
                  </p>
                </div>
              ))
            )}
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
          <h3 className="flex items-center gap-1.5 text-sm font-semibold text-slate-900">
            <Bot className="h-4 w-4 text-emerald-600" />
            Agent Execution Status
          </h3>
          <div className="mt-3 space-y-2.5">
            {(overview?.agents || []).map((agent) => (
              <div
                key={agent.id}
                className="flex items-center justify-between rounded-lg border border-slate-100 px-3 py-2 text-xs"
              >
                <div className="min-w-0 pr-2">
                  <p className="truncate font-medium text-slate-900">{agent.name}</p>
                  <p className="truncate text-[11px] text-slate-500">{agent.role}</p>
                </div>
                <StatusBadge status={agent.status} />
              </div>
            ))}
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
          <h3 className="text-sm font-semibold text-slate-900">Recent Swarm Activities</h3>
          <div className="mt-3 space-y-2.5">
            {(overview?.recentActivities || []).slice(0, 6).map((log) => (
              <div key={log.id} className="rounded-lg border border-slate-100 bg-slate-50 p-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-semibold text-slate-800">{log.agentName}</span>
                  <span className="text-[10px] text-slate-400">
                    {new Date(log.createdAt).toLocaleTimeString()}
                  </span>
                </div>
                <p className="mt-1 text-xs text-slate-600">{log.summary}</p>
              </div>
            ))}
          </div>
        </div>
      </section>
    </div>
  );
}
