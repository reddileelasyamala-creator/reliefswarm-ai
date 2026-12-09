import { useCallback, useEffect, useState } from 'react';
import { ClipboardList, Plus } from 'lucide-react';
import {
  createRequest,
  fetchDisasters,
  fetchRequests,
  updateRequestStatus,
} from '../services/logisticsService.js';
import LoadingState from '../components/common/LoadingState.jsx';
import ErrorState from '../components/common/ErrorState.jsx';
import EmptyState from '../components/common/EmptyState.jsx';
import StatusBadge from '../components/common/StatusBadge.jsx';

export default function ReliefRequestsPage() {
  const [requests, setRequests] = useState([]);
  const [areas, setAreas] = useState([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);

  const [form, setForm] = useState({
    areaId: '',
    urgency: 'high',
    estimatedPopulation: 1800,
    category: 'water',
    itemName: 'Potable Water Packs (10L)',
    quantity: 100,
    unit: 'packs',
  });

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [reqRes, disRes] = await Promise.all([fetchRequests(), fetchDisasters()]);
      setRequests(reqRes.data || []);
      const areaList = disRes.affectedAreas || [];
      setAreas(areaList);
      if (areaList.length > 0 && !form.areaId) {
        setForm((prev) => ({ ...prev, areaId: areaList[0].id }));
      }
    } catch (err) {
      setError(err.message || 'Unable to load relief requests.');
    } finally {
      setLoading(false);
    }
  }, [form.areaId]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await createRequest({
        areaId: form.areaId,
        urgency: form.urgency,
        estimatedPopulation: Number(form.estimatedPopulation),
        items: [
          {
            category: form.category,
            itemName: form.itemName,
            quantity: Number(form.quantity),
            unit: form.unit,
          },
        ],
      });
      await loadData();
    } catch (err) {
      setError(err.message || 'Failed to submit relief request.');
    } finally {
      setBusy(false);
    }
  };

  const handleStatusUpdate = async (id, status) => {
    setBusy(true);
    setError(null);
    try {
      await updateRequestStatus(id, status);
      await loadData();
    } catch (err) {
      setError(err.message || 'Failed to update request status.');
    } finally {
      setBusy(false);
    }
  };

  if (loading && requests.length === 0) {
    return <LoadingState label="Loading relief requests..." />;
  }

  return (
    <div className="space-y-6">
      {error && <ErrorState title="Relief Requests Error" message={error} onRetry={loadData} />}

      {/* Create Request */}
      <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
        <h2 className="flex items-center gap-2 text-sm font-semibold text-slate-900">
          <ClipboardList className="h-4 w-4 text-emerald-600" />
          Submit Relief Request
        </h2>
        <form onSubmit={handleSubmit} className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-6">
          <select
            required
            aria-label="Affected area"
            value={form.areaId}
            onChange={(e) => setForm({ ...form, areaId: e.target.value })}
            className="rounded-lg border border-slate-300 px-3 py-2 text-sm lg:col-span-2"
          >
            {areas.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name}
              </option>
            ))}
          </select>

          <select
            aria-label="Urgency level"
            value={form.urgency}
            onChange={(e) => setForm({ ...form, urgency: e.target.value })}
            className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
          >
            <option value="low">Low Priority</option>
            <option value="medium">Medium Priority</option>
            <option value="high">High Priority</option>
            <option value="critical">Critical Priority</option>
          </select>

          <select
            aria-label="Supply category"
            value={form.category}
            onChange={(e) => {
              const cat = e.target.value;
              const defaults = {
                water: { itemName: 'Potable Water Packs (10L)', unit: 'packs' },
                food: { itemName: 'Ready-to-Eat Meal Kits', unit: 'boxes' },
                medicine: { itemName: 'First-Aid & Trauma Kits', unit: 'kits' },
                emergency_kits: { itemName: 'Thermal & Solar Emergency Kits', unit: 'kits' },
              };
              setForm({
                ...form,
                category: cat,
                itemName: defaults[cat]?.itemName || form.itemName,
                unit: defaults[cat]?.unit || 'units',
              });
            }}
            className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
          >
            <option value="water">Water</option>
            <option value="food">Food</option>
            <option value="medicine">Medicine</option>
            <option value="emergency_kits">Emergency Kits</option>
          </select>

          <input
            type="number"
            min="1"
            required
            aria-label="Quantity"
            value={form.quantity}
            onChange={(e) => setForm({ ...form, quantity: Number(e.target.value) })}
            className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />

          <button
            type="submit"
            disabled={busy || !form.areaId}
            className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-60"
          >
            <Plus className="h-4 w-4" />
            Add Request
          </button>
        </form>
      </section>

      {/* Requests List */}
      {requests.length === 0 ? (
        <EmptyState
          title="No relief requests"
          description="Submit a relief request above or trigger a Flood Emergency Simulation from Overview."
        />
      ) : (
        <section className="space-y-3">
          {requests.map((req) => (
            <article
              key={req.id}
              className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs"
            >
              <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="text-sm font-bold text-slate-900">{req.areaName || req.areaId}</h3>
                    <StatusBadge status={req.urgency} />
                    <StatusBadge status={req.status} />
                    {req.isSimulated && <StatusBadge status="simulated" label="Simulated" />}
                  </div>
                  <p className="mt-1 text-xs text-slate-500">
                    Population: {Number(req.estimatedPopulation || 0).toLocaleString()} · Created{' '}
                    {new Date(req.createdAt).toLocaleString()}
                  </p>
                  <div className="mt-2 flex flex-wrap gap-2">
                    {(req.items || []).map((item, idx) => (
                      <span
                        key={`${req.id}-item-${idx}`}
                        className="rounded-md bg-slate-100 px-2.5 py-1 text-xs font-medium text-slate-700"
                      >
                        {item.quantity} {item.unit} · {item.itemName}
                      </span>
                    ))}
                  </div>
                  {req.aiPriorityRationale && (
                    <p className="mt-2 text-xs text-emerald-800">
                      <span className="font-semibold">Swarm Rationale:</span> {req.aiPriorityRationale}
                    </p>
                  )}
                </div>

                <select
                  aria-label={`Status for request ${req.id}`}
                  value={req.status}
                  disabled={busy}
                  onChange={(e) => handleStatusUpdate(req.id, e.target.value)}
                  className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
                >
                  <option value="pending">Pending</option>
                  <option value="assessed">Assessed</option>
                  <option value="allocated">Allocated</option>
                  <option value="in-transit">In Transit</option>
                  <option value="fulfilled">Fulfilled</option>
                  <option value="cancelled">Cancelled</option>
                </select>
              </div>
            </article>
          ))}
        </section>
      )}
    </div>
  );
}
