import React from 'react';

const STATUS_STYLES = {
  Running: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30',
  Stopped: 'bg-amber-500/15 text-amber-300 border-amber-500/30',
  Terminated: 'bg-rose-500/15 text-rose-300 border-rose-500/30',
  active: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30',
  powered_off: 'bg-slate-600/25 text-slate-300 border-slate-600/50',
  maintenance: 'bg-amber-500/15 text-amber-300 border-amber-500/30',
  success: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30',
  info: 'bg-sky-500/15 text-sky-300 border-sky-500/30',
  warning: 'bg-amber-500/15 text-amber-300 border-amber-500/30',
  error: 'bg-rose-500/15 text-rose-300 border-rose-500/30',
};

const DOT_STYLES = {
  Running: 'bg-emerald-400',
  Stopped: 'bg-amber-400',
  Terminated: 'bg-rose-400',
  active: 'bg-emerald-400',
  powered_off: 'bg-slate-400',
  maintenance: 'bg-amber-400',
};

const LABELS = {
  powered_off: 'Powered Off',
  active: 'Active',
  maintenance: 'Maintenance',
};

export default function StatusBadge({ status, showDot = true, label = null }) {
  const cls = STATUS_STYLES[status] || 'bg-slate-700/40 text-slate-300 border-slate-600/40';
  const dotCls = DOT_STYLES[status];
  const display = label || LABELS[status] || status;

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-medium ${cls}`}
    >
      {showDot && dotCls && <span className={`h-1.5 w-1.5 rounded-full ${dotCls}`} />}
      {display}
    </span>
  );
}
