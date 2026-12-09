import { useCallback, useEffect, useState } from 'react';
import { AlertTriangle, Route as RouteIcon, ShieldAlert } from 'lucide-react';
import {
  fetchRoutes,
  planRoute,
  reportBlockedRoad,
} from '../services/logisticsService.js';
import LoadingState from '../components/common/LoadingState.jsx';
import ErrorState from '../components/common/ErrorState.jsx';
import StatusBadge from '../components/common/StatusBadge.jsx';
import InteractiveMap from '../components/common/InteractiveMap.jsx';

export default function RoutePlanningPage() {
  const [routes, setRoutes] = useState([]);
  const [depots, setDepots] = useState([]);
  const [areas, setAreas] = useState([]);
  const [blockedRoads, setBlockedRoads] = useState([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);

  const [originDepotId, setOriginDepotId] = useState('depot-north');
  const [destinationAreaId, setDestinationAreaId] = useState('');
  const [roadForm, setRoadForm] = useState({ name: '', reason: '' });

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetchRoutes();
      setRoutes(res.data || []);
      setDepots(res.depots || []);
      const areaList = res.affectedAreas || [];
      setAreas(areaList);
      setBlockedRoads(res.blockedRoads || []);
      if (areaList.length > 0 && !destinationAreaId) {
        setDestinationAreaId(areaList[0].id);
      }
    } catch (err) {
      setError(err.message || 'Unable to load route planning data.');
    } finally {
      setLoading(false);
    }
  }, [destinationAreaId]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handlePlanRoute = async (e) => {
    e.preventDefault();
    if (!destinationAreaId) return;
    setBusy(true);
    setError(null);
    try {
      await planRoute({ originDepotId, destinationAreaId });
      await loadData();
    } catch (err) {
      setError(err.message || 'Route calculation failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleReportBlockedRoad = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await reportBlockedRoad({
        name: roadForm.name,
        reason: roadForm.reason,
        start: { lat: 13.042, lng: 80.236 },
        end: { lat: 13.035, lng: 80.244 },
      });
      setRoadForm({ name: '', reason: '' });
      await loadData();
    } catch (err) {
      setError(err.message || 'Failed to report blocked road.');
    } finally {
      setBusy(false);
    }
  };

  if (loading && depots.length === 0) {
    return <LoadingState label="Loading route planning workspace..." />;
  }

  return (
    <div className="space-y-6">
      {/* Safety Disclaimer Banner */}
      <div className="rounded-xl border border-amber-300 bg-amber-50 p-4 text-amber-950">
        <div className="flex items-start gap-2.5">
          <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0 text-amber-700" />
          <div className="text-xs">
            <p className="font-bold">Simulated Route Planning — Safety Verification Notice</p>
            <p className="mt-0.5">
              Displayed routes are simulated estimates avoiding known reported blockages. Route safety is NOT verified without live road and hazard telemetry.
            </p>
          </div>
        </div>
      </div>

      {error && <ErrorState title="Route Planning Error" message={error} onRetry={loadData} />}

      <InteractiveMap
        depots={depots}
        affectedAreas={areas}
        blockedRoads={blockedRoads}
        routes={routes}
        heightClass="h-80"
      />

      {/* Route Planner & Blocked Road Reporting */}
      <div className="grid gap-6 lg:grid-cols-2">
        <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
          <h2 className="flex items-center gap-2 text-sm font-semibold text-slate-900">
            <RouteIcon className="h-4 w-4 text-emerald-600" />
            Compare Dispatch Routes
          </h2>
          <form onSubmit={handlePlanRoute} className="mt-4 space-y-3">
            <div>
              <label htmlFor="route-origin" className="block text-xs font-medium text-slate-700">
                Origin Supply Depot
              </label>
              <select
                id="route-origin"
                value={originDepotId}
                onChange={(e) => setOriginDepotId(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              >
                {depots.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="route-dest" className="block text-xs font-medium text-slate-700">
                Destination Affected Area
              </label>
              <select
                id="route-dest"
                value={destinationAreaId}
                onChange={(e) => setDestinationAreaId(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              >
                {areas.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name}
                  </option>
                ))}
              </select>
            </div>
            <button
              type="submit"
              disabled={busy || !destinationAreaId}
              className="rounded-lg bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-60"
            >
              Compute &amp; Compare Routes
            </button>
          </form>
        </section>

        <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
          <h2 className="flex items-center gap-2 text-sm font-semibold text-slate-900">
            <AlertTriangle className="h-4 w-4 text-rose-600" />
            Report Blocked Road ({blockedRoads.length} active)
          </h2>
          <form onSubmit={handleReportBlockedRoad} className="mt-4 space-y-3">
            <input
              required
              placeholder="Road or bridge name"
              aria-label="Blocked road name"
              value={roadForm.name}
              onChange={(e) => setRoadForm({ ...roadForm, name: e.target.value })}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
            <input
              required
              placeholder="Hazard reason (e.g., Floodwater 1.5m)"
              aria-label="Blockage reason"
              value={roadForm.reason}
              onChange={(e) => setRoadForm({ ...roadForm, reason: e.target.value })}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
            <button
              type="submit"
              disabled={busy}
              className="rounded-lg bg-rose-600 px-4 py-2 text-xs font-semibold text-white hover:bg-rose-700 disabled:opacity-60"
            >
              Add Road Blockage
            </button>
          </form>
        </section>
      </div>

      {/* Route Comparisons */}
      <section className="space-y-4">
        {routes.map((routePlan) => (
          <article
            key={routePlan.id}
            className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-bold text-slate-900">
                {routePlan.originDepotName} → {routePlan.destinationAreaName}
              </h3>
              <div className="flex items-center gap-2">
                <StatusBadge status="simulated" label="Simulated Route" />
                <StatusBadge status="monitoring" label="Safety Unverified" />
              </div>
            </div>

            <div className="mt-3 grid gap-3 md:grid-cols-2">
              {(routePlan.alternatives || []).map((alt) => (
                <div
                  key={alt.id}
                  className={`rounded-lg border p-3 text-xs ${
                    alt.avoidsBlockedRoads
                      ? 'border-emerald-200 bg-emerald-50/50'
                      : 'border-rose-200 bg-rose-50/50'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-slate-900">{alt.name}</span>
                    <StatusBadge
                      status={alt.avoidsBlockedRoads ? 'available' : 'critical'}
                      label={alt.avoidsBlockedRoads ? 'Avoids Known Blocks' : 'Blocked Conflict'}
                    />
                  </div>
                  <p className="mt-1 font-medium text-slate-700">
                    Distance: {alt.distanceKm} km · Est. Duration: {alt.estimatedDurationMin} min
                  </p>
                  <p className="mt-1 text-[11px] text-slate-600">{alt.safetyNotice}</p>
                </div>
              ))}
            </div>
          </article>
        ))}
      </section>
    </div>
  );
}
