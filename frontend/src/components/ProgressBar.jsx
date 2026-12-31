import React from 'react';

export default function ProgressBar({ value = 0, label, sublabel, color = 'auto', height = 'h-2' }) {
  const pct = Math.min(100, Math.max(0, Number(value) || 0));

  let barColor = 'from-sky-500 to-blue-500';
  if (color === 'emerald') {
    barColor = 'from-emerald-500 to-teal-400';
  } else if (color === 'amber') {
    barColor = 'from-amber-500 to-orange-400';
  } else if (color === 'rose') {
    barColor = 'from-rose-500 to-red-400';
  } else if (color === 'auto') {
    if (pct >= 85) barColor = 'from-rose-500 to-red-400';
    else if (pct >= 65) barColor = 'from-amber-500 to-yellow-400';
    else barColor = 'from-sky-500 to-cyan-400';
  }

  return (
    <div className="w-full">
      {(label || sublabel) && (
        <div className="mb-1.5 flex items-center justify-between gap-2 text-xs">
          <span className="font-medium text-slate-300">{label}</span>
          <span className="font-mono text-slate-400">{sublabel ?? `${pct.toFixed(1)}%`}</span>
        </div>
      )}
      <div className={`w-full overflow-hidden rounded-full bg-slate-800/90 ${height}`}>
        <div
          className={`h-full rounded-full bg-gradient-to-r ${barColor} transition-all duration-300`}
          style={{ width: `${pct}%` }}
        />
      </div>
    </div>
  );
}
