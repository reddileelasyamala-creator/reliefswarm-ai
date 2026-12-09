import { useCallback, useEffect, useState } from 'react';
import { CheckCircle2, ShieldCheck, Truck, XCircle } from 'lucide-react';
import {
  approveDelivery,
  fetchDeliveries,
  rejectDelivery,
  updateDeliveryStatus,
} from '../services/logisticsService.js';
import LoadingState from '../components/common/LoadingState.jsx';
import ErrorState from '../components/common/ErrorState.jsx';
import EmptyState from '../components/common/EmptyState.jsx';
import StatusBadge from '../components/common/StatusBadge.jsx';

const LIFECYCLE_STEPS = ['pending', 'approved', 'assigned', 'in_transit', 'delivered'];

export default function DeliveryTrackingPage() {
  const [deliveries, setDeliveries] = useState([]);
  const [notes, setNotes] = useState({});
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetchDeliveries();
      setDeliveries(res.data || []);
    } catch (err) {
      setError(err.message || 'Unable to load deliveries.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleApprove = async (id) => {
    setBusy(true);
    setError(null);
    try {
      await approveDelivery(id, { note: notes[id] || 'Approved by command operator' });
      await loadData();
    } catch (err) {
      setError(err.message || 'Failed to approve delivery.');
    } finally {
      setBusy(false);
    }
  };

  const handleReject = async (id) => {
    setBusy(true);
    setError(null);
    try {
      await rejectDelivery(id, { note: notes[id] || 'Rejected by command operator' });
      await loadData();
    } catch (err) {
      setError(err.message || 'Failed to reject delivery.');
    } finally {
      setBusy(false);
    }
  };

  const handleTransition = async (id, nextStatus) => {
    setBusy(true);
    setError(null);
    try {
      await updateDeliveryStatus(id, nextStatus);
      await loadData();
    } catch (err) {
      setError(err.message || 'Failed to update delivery status.');
    } finally {
      setBusy(false);
    }
  };

  if (loading && deliveries.length === 0) {
    return <LoadingState label="Loading delivery tracking & approval queue..." />;
  }

  return (
    <div className="space-y-6">
      <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
        <div className="flex items-start gap-3">
          <ShieldCheck className="mt-0.5 h-5 w-5 text-emerald-600" />
          <div>
            <h2 className="text-base font-bold text-slate-900">
              Human-in-the-Loop Dispatch &amp; Delivery Tracking
            </h2>
            <p className="mt-1 text-xs text-slate-600">
              Every AI-proposed allocation requires explicit human approval before dispatch. Rejecting a proposal automatically releases reserved inventory back to depot availability.
            </p>
          </div>
        </div>
      </div>

      {error && <ErrorState title="Delivery Action Error" message={error} onRetry={loadData} />}

      {deliveries.length === 0 ? (
        <EmptyState
          title="No deliveries queued yet"
          description="Trigger a Flood Emergency Simulation or Run Swarm Cycle from Overview / AI Agents to generate proposed allocations."
        />
      ) : (
        <div className="space-y-4">
          {deliveries.map((del) => {
            const currentStageIndex = LIFECYCLE_STEPS.indexOf(del.status);
            return (
              <article
                key={del.id}
                className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs"
              >
                <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="text-sm font-bold text-slate-900">
                        {del.areaName || del.areaId}
                      </h3>
                      <StatusBadge status={del.status} />
                      {del.vehicleCallSign && (
                        <span className="inline-flex items-center gap-1 rounded-md bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-700">
                          <Truck className="h-3.5 w-3.5" />
                          {del.vehicleCallSign}
                        </span>
                      )}
                    </div>
                    <p className="mt-1 text-xs text-slate-500">
                      Delivery ID: {del.id} · Origin: {del.originDepotName || del.originDepotId}
                      {del.etaMinutes ? ` · Est. ${del.etaMinutes} min` : ''}
                    </p>
                  </div>

                  {/* Action Controls */}
                  <div className="flex flex-wrap items-center gap-2">
                    {del.status === 'pending' && (
                      <>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => handleApprove(del.id)}
                          className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-60"
                        >
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          Approve Dispatch
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => handleReject(del.id)}
                          className="inline-flex items-center gap-1 rounded-lg bg-rose-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-rose-700 disabled:opacity-60"
                        >
                          <XCircle className="h-3.5 w-3.5" />
                          Reject
                        </button>
                      </>
                    )}

                    {(del.status === 'approved' || del.status === 'assigned') && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => handleTransition(del.id, 'in_transit')}
                        className="rounded-lg bg-sky-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-sky-700 disabled:opacity-60"
                      >
                        Mark In Transit
                      </button>
                    )}

                    {del.status === 'in_transit' && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => handleTransition(del.id, 'delivered')}
                        className="rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-60"
                      >
                        Confirm Delivered
                      </button>
                    )}
                  </div>
                </div>

                {/* Allocation Explanation */}
                <div className="mt-3 rounded-lg border border-slate-100 bg-slate-50 p-3 text-xs text-slate-700">
                  <span className="font-semibold text-slate-900">Allocation Explanation: </span>
                  {del.allocationExplanation}
                </div>

                {/* Manifest */}
                {del.manifest && del.manifest.length > 0 && (
                  <div className="mt-3 flex flex-wrap gap-2">
                    {del.manifest.map((item, idx) => (
                      <span
                        key={`${del.id}-m-${idx}`}
                        className="rounded-md bg-emerald-50 px-2.5 py-1 text-xs font-medium text-emerald-800 ring-1 ring-emerald-200"
                      >
                        {item.quantity} {item.unit} · {item.itemName}
                      </span>
                    ))}
                  </div>
                )}

                {del.status === 'pending' && (
                  <div className="mt-3">
                    <input
                      placeholder="Optional operator approval/rejection note..."
                      aria-label={`Operator note for ${del.id}`}
                      value={notes[del.id] || ''}
                      onChange={(e) => setNotes({ ...notes, [del.id]: e.target.value })}
                      className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-xs sm:max-w-md"
                    />
                  </div>
                )}

                {del.approvalNote && del.status !== 'pending' && (
                  <p className="mt-2 text-xs text-slate-500">
                    <span className="font-semibold">Operator Note:</span> {del.approvalNote}
                  </p>
                )}

                {/* Lifecycle Stepper */}
                {del.status !== 'rejected' && (
                  <div className="mt-4 grid grid-cols-5 gap-1.5">
                    {LIFECYCLE_STEPS.map((step, idx) => {
                      const active = idx <= currentStageIndex;
                      return (
                        <div
                          key={step}
                          className={`rounded-md px-2 py-1 text-center text-[10px] font-semibold capitalize ${
                            active
                              ? 'bg-emerald-600 text-white'
                              : 'bg-slate-100 text-slate-400'
                          }`}
                        >
                          {step.replace(/_/g, ' ')}
                        </div>
                      );
                    })}
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
