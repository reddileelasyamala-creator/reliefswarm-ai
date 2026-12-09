import { useCallback, useEffect, useState } from 'react';
import { Plus, Truck } from 'lucide-react';
import {
  fetchFleet,
  registerVehicle,
  updateVehicle,
} from '../services/logisticsService.js';
import LoadingState from '../components/common/LoadingState.jsx';
import ErrorState from '../components/common/ErrorState.jsx';
import StatusBadge from '../components/common/StatusBadge.jsx';

export default function FleetPage() {
  const [vehicles, setVehicles] = useState([]);
  const [depots, setDepots] = useState([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);

  const [form, setForm] = useState({
    callSign: '',
    vehicleType: 'truck',
    capacityKg: 2500,
    homeDepotId: 'depot-north',
  });

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetchFleet();
      setVehicles(res.data || []);
      setDepots(res.depots || []);
    } catch (err) {
      setError(err.message || 'Unable to load fleet data.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleRegister = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await registerVehicle(form);
      setForm({
        callSign: '',
        vehicleType: 'truck',
        capacityKg: 2500,
        homeDepotId: 'depot-north',
      });
      await loadData();
    } catch (err) {
      setError(err.message || 'Failed to register vehicle.');
    } finally {
      setBusy(false);
    }
  };

  const handleStatusChange = async (id, status) => {
    setBusy(true);
    setError(null);
    try {
      await updateVehicle(id, { status });
      await loadData();
    } catch (err) {
      setError(err.message || 'Failed to update vehicle status.');
    } finally {
      setBusy(false);
    }
  };

  if (loading && vehicles.length === 0) {
    return <LoadingState label="Loading emergency fleet registry..." />;
  }

  return (
    <div className="space-y-6">
      {error && <ErrorState title="Fleet Management Error" message={error} onRetry={loadData} />}

      {/* Register Vehicle */}
      <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
        <h2 className="flex items-center gap-2 text-sm font-semibold text-slate-900">
          <Truck className="h-4 w-4 text-sky-600" />
          Register Emergency Vehicle
        </h2>
        <form onSubmit={handleRegister} className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          <input
            required
            placeholder="Call Sign (e.g., SWARM-TRK-05)"
            aria-label="Vehicle call sign"
            value={form.callSign}
            onChange={(e) => setForm({ ...form, callSign: e.target.value })}
            className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />
          <select
            aria-label="Vehicle type"
            value={form.vehicleType}
            onChange={(e) => setForm({ ...form, vehicleType: e.target.value })}
            className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
          >
            <option value="truck">Truck</option>
            <option value="van">Van</option>
            <option value="ambulance">Ambulance</option>
            <option value="boat">Rescue Boat</option>
            <option value="drone">Cargo Drone</option>
            <option value="helicopter">Helicopter</option>
          </select>
          <input
            type="number"
            min="1"
            required
            aria-label="Payload capacity in kg"
            value={form.capacityKg}
            onChange={(e) => setForm({ ...form, capacityKg: Number(e.target.value) })}
            className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />
          <select
            aria-label="Home depot"
            value={form.homeDepotId}
            onChange={(e) => setForm({ ...form, homeDepotId: e.target.value })}
            className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
          >
            {depots.map((d) => (
              <option key={d.id} value={d.id}>
                {d.name}
              </option>
            ))}
          </select>
          <button
            type="submit"
            disabled={busy}
            className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-60"
          >
            <Plus className="h-4 w-4" />
            Register Vehicle
          </button>
        </form>
      </section>

      {/* Fleet Grid */}
      <section className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {vehicles.map((veh) => (
          <article
            key={veh.id}
            className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs"
          >
            <div className="flex items-start justify-between gap-2">
              <div>
                <h3 className="text-sm font-bold text-slate-900">{veh.callSign}</h3>
                <p className="text-xs capitalize text-slate-500">
                  {veh.vehicleType} · Capacity: {veh.capacityKg.toLocaleString()} kg
                </p>
              </div>
              <StatusBadge status={veh.status} />
            </div>

            <div className="mt-3 space-y-1 text-xs text-slate-600">
              <p>
                <span className="font-medium text-slate-700">Coordinates:</span>{' '}
                {veh.currentLocation?.lat}, {veh.currentLocation?.lng}
              </p>
              <p>
                <span className="font-medium text-slate-700">Assigned Delivery:</span>{' '}
                {veh.assignedDelivery
                  ? `${veh.assignedDelivery.areaName} (${veh.assignedDelivery.status})`
                  : 'None'}
              </p>
            </div>

            <div className="mt-4 flex items-center justify-between border-t border-slate-100 pt-3">
              <span className="text-[11px] text-slate-400">Depot: {veh.homeDepotId}</span>
              <select
                aria-label={`Status for ${veh.callSign}`}
                value={veh.status}
                disabled={busy}
                onChange={(e) => handleStatusChange(veh.id, e.target.value)}
                className="rounded-md border border-slate-300 px-2 py-1 text-xs"
              >
                <option value="available">Available</option>
                <option value="assigned">Assigned</option>
                <option value="en-route">En-Route</option>
                <option value="maintenance">Maintenance</option>
              </select>
            </div>
          </article>
        ))}
      </section>
    </div>
  );
}
