import { useCallback, useEffect, useState } from 'react';
import { AlertTriangle, MapPin, Plus } from 'lucide-react';
import {
  addAffectedArea,
  createDisaster,
  fetchDisasters,
  updateDisaster,
} from '../services/logisticsService.js';
import LoadingState from '../components/common/LoadingState.jsx';
import ErrorState from '../components/common/ErrorState.jsx';
import StatusBadge from '../components/common/StatusBadge.jsx';
import InteractiveMap from '../components/common/InteractiveMap.jsx';

export default function DisasterMonitoringPage() {
  const [disasters, setDisasters] = useState([]);
  const [affectedAreas, setAffectedAreas] = useState([]);
  const [blockedRoads, setBlockedRoads] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);

  const [newDisaster, setNewDisaster] = useState({
    title: '',
    type: 'flood',
    severity: 'high',
    radiusKm: 10,
  });
  const [areaForms, setAreaForms] = useState({});

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetchDisasters();
      setDisasters(res.data || []);
      setAffectedAreas(res.affectedAreas || []);
      setBlockedRoads(res.blockedRoads || []);
    } catch (err) {
      setError(err.message || 'Unable to load disaster monitoring data.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleCreateDisaster = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await createDisaster(newDisaster);
      setNewDisaster({ title: '', type: 'flood', severity: 'high', radiusKm: 10 });
      await loadData();
    } catch (err) {
      setError(err.message || 'Failed to create disaster event.');
    } finally {
      setBusy(false);
    }
  };

  const handleStatusChange = async (id, updates) => {
    setBusy(true);
    setError(null);
    try {
      await updateDisaster(id, updates);
      await loadData();
    } catch (err) {
      setError(err.message || 'Failed to update disaster.');
    } finally {
      setBusy(false);
    }
  };

  const handleAddArea = async (e, disasterId) => {
    e.preventDefault();
    const form = areaForms[disasterId] || {};
    if (!form.name) return;
    setBusy(true);
    setError(null);
    try {
      await addAffectedArea(disasterId, {
        name: form.name,
        estimatedPopulation: Number(form.estimatedPopulation || 1200),
        accessibilityStatus: form.accessibilityStatus || 'restricted',
      });
      setAreaForms((prev) => ({ ...prev, [disasterId]: {} }));
      await loadData();
    } catch (err) {
      setError(err.message || 'Failed to add affected area.');
    } finally {
      setBusy(false);
    }
  };

  if (loading && disasters.length === 0) {
    return <LoadingState label="Loading disaster monitoring feed..." />;
  }

  return (
    <div className="space-y-6">
      {error && <ErrorState title="Disaster Monitoring Error" message={error} onRetry={loadData} />}

      <InteractiveMap
        disasters={disasters}
        affectedAreas={affectedAreas}
        blockedRoads={blockedRoads}
        heightClass="h-72"
      />

      {/* Create Disaster Event */}
      <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
        <h2 className="flex items-center gap-2 text-sm font-semibold text-slate-900">
          <AlertTriangle className="h-4 w-4 text-rose-600" />
          Report New Disaster Event
        </h2>
        <form onSubmit={handleCreateDisaster} className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          <input
            required
            value={newDisaster.title}
            onChange={(e) => setNewDisaster({ ...newDisaster, title: e.target.value })}
            placeholder="Incident title"
            aria-label="Incident title"
            className="rounded-lg border border-slate-300 px-3 py-2 text-sm lg:col-span-2"
          />
          <select
            value={newDisaster.type}
            onChange={(e) => setNewDisaster({ ...newDisaster, type: e.target.value })}
            aria-label="Disaster type"
            className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
          >
            <option value="flood">Flood</option>
            <option value="earthquake">Earthquake</option>
            <option value="cyclone">Cyclone</option>
            <option value="wildfire">Wildfire</option>
            <option value="landslide">Landslide</option>
          </select>
          <select
            value={newDisaster.severity}
            onChange={(e) => setNewDisaster({ ...newDisaster, severity: e.target.value })}
            aria-label="Disaster severity"
            className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
          >
            <option value="low">Low</option>
            <option value="moderate">Moderate</option>
            <option value="high">High</option>
            <option value="critical">Critical</option>
          </select>
          <button
            type="submit"
            disabled={busy}
            className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-60"
          >
            <Plus className="h-4 w-4" />
            Create Disaster
          </button>
        </form>
      </section>

      {/* Disaster List + Affected Areas */}
      <section className="space-y-4">
        {disasters.map((dis) => {
          const zones = affectedAreas.filter((a) => a.disasterId === dis.id);
          const areaDraft = areaForms[dis.id] || {};
          return (
            <article
              key={dis.id}
              className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs"
            >
              <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="text-base font-bold text-slate-900">{dis.title}</h3>
                    <StatusBadge status={dis.severity} />
                    <StatusBadge status={dis.status} />
                    {dis.isSimulated && <StatusBadge status="simulated" label="Simulated" />}
                  </div>
                  <p className="mt-1 text-xs text-slate-500">
                    Type: {dis.type} · Radius: {dis.radiusKm} km · Source: {dis.source}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <select
                    aria-label={`Severity for ${dis.title}`}
                    value={dis.severity}
                    disabled={busy}
                    onChange={(e) => handleStatusChange(dis.id, { severity: e.target.value })}
                    className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
                  >
                    <option value="low">Severity: Low</option>
                    <option value="moderate">Severity: Moderate</option>
                    <option value="high">Severity: High</option>
                    <option value="critical">Severity: Critical</option>
                  </select>
                  <select
                    aria-label={`Status for ${dis.title}`}
                    value={dis.status}
                    disabled={busy}
                    onChange={(e) => handleStatusChange(dis.id, { status: e.target.value })}
                    className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
                  >
                    <option value="monitoring">Monitoring</option>
                    <option value="active">Active</option>
                    <option value="contained">Contained</option>
                    <option value="resolved">Resolved</option>
                  </select>
                </div>
              </div>

              {/* Affected Areas */}
              <div className="mt-4 border-t border-slate-100 pt-4">
                <h4 className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-500">
                  <MapPin className="h-3.5 w-3.5" />
                  Affected Areas ({zones.length})
                </h4>
                <div className="mt-2 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                  {zones.map((zone) => (
                    <div key={zone.id} className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-slate-900">{zone.name}</span>
                        <StatusBadge status={zone.accessibilityStatus} />
                      </div>
                      <p className="mt-1 text-slate-600">
                        Population: {Number(zone.estimatedPopulation || 0).toLocaleString()} · Priority: {zone.priorityScore}/100
                      </p>
                    </div>
                  ))}
                </div>

                <form
                  onSubmit={(e) => handleAddArea(e, dis.id)}
                  className="mt-3 flex flex-wrap items-center gap-2"
                >
                  <input
                    required
                    placeholder="Add affected zone name..."
                    value={areaDraft.name || ''}
                    onChange={(e) =>
                      setAreaForms((prev) => ({
                        ...prev,
                        [dis.id]: { ...areaDraft, name: e.target.value },
                      }))
                    }
                    className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs"
                  />
                  <input
                    type="number"
                    min="1"
                    placeholder="Population"
                    value={areaDraft.estimatedPopulation || ''}
                    onChange={(e) =>
                      setAreaForms((prev) => ({
                        ...prev,
                        [dis.id]: { ...areaDraft, estimatedPopulation: e.target.value },
                      }))
                    }
                    className="w-28 rounded-lg border border-slate-300 px-3 py-1.5 text-xs"
                  />
                  <select
                    value={areaDraft.accessibilityStatus || 'restricted'}
                    onChange={(e) =>
                      setAreaForms((prev) => ({
                        ...prev,
                        [dis.id]: { ...areaDraft, accessibilityStatus: e.target.value },
                      }))
                    }
                    className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
                  >
                    <option value="accessible">Accessible</option>
                    <option value="restricted">Restricted</option>
                    <option value="cut-off">Cut-Off</option>
                  </select>
                  <button
                    type="submit"
                    disabled={busy}
                    className="rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700"
                  >
                    Add Area
                  </button>
                </form>
              </div>
            </article>
          );
        })}
      </section>
    </div>
  );
}
