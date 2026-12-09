const TONE_CLASSES = {
  critical: 'bg-red-100 text-red-800 ring-red-200',
  high: 'bg-orange-100 text-orange-800 ring-orange-200',
  moderate: 'bg-amber-100 text-amber-800 ring-amber-200',
  medium: 'bg-amber-100 text-amber-800 ring-amber-200',
  low: 'bg-sky-100 text-sky-800 ring-sky-200',
  active: 'bg-red-100 text-red-800 ring-red-200',
  monitoring: 'bg-amber-100 text-amber-800 ring-amber-200',
  contained: 'bg-blue-100 text-blue-800 ring-blue-200',
  resolved: 'bg-emerald-100 text-emerald-800 ring-emerald-200',
  pending: 'bg-amber-100 text-amber-800 ring-amber-200',
  assessed: 'bg-indigo-100 text-indigo-800 ring-indigo-200',
  allocated: 'bg-blue-100 text-blue-800 ring-blue-200',
  approved: 'bg-emerald-100 text-emerald-800 ring-emerald-200',
  assigned: 'bg-indigo-100 text-indigo-800 ring-indigo-200',
  in_transit: 'bg-cyan-100 text-cyan-800 ring-cyan-200',
  'in-transit': 'bg-cyan-100 text-cyan-800 ring-cyan-200',
  'en-route': 'bg-cyan-100 text-cyan-800 ring-cyan-200',
  delivered: 'bg-emerald-100 text-emerald-800 ring-emerald-200',
  fulfilled: 'bg-emerald-100 text-emerald-800 ring-emerald-200',
  rejected: 'bg-rose-100 text-rose-800 ring-rose-200',
  cancelled: 'bg-slate-200 text-slate-700 ring-slate-300',
  available: 'bg-emerald-100 text-emerald-800 ring-emerald-200',
  maintenance: 'bg-slate-200 text-slate-700 ring-slate-300',
  simulated: 'bg-violet-100 text-violet-800 ring-violet-200',
  standby: 'bg-slate-100 text-slate-700 ring-slate-200',
};

export default function StatusBadge({ status, label }) {
  const normalized = String(status || 'standby').toLowerCase();
  const classes = TONE_CLASSES[normalized] || 'bg-slate-100 text-slate-700 ring-slate-200';
  const display = label || String(status || 'unknown').replace(/_/g, ' ');

  return (
    <span
      className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium capitalize ring-1 ring-inset ${classes}`}
    >
      {display}
    </span>
  );
}
