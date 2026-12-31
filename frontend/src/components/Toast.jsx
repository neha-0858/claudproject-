import React, { useEffect } from 'react';
import { CheckCircle2, XCircle, Info, X } from 'lucide-react';

export default function Toast({ toast, onDismiss }) {
  useEffect(() => {
    if (!toast) return undefined;
    const t = setTimeout(onDismiss, 4500);
    return () => clearTimeout(t);
  }, [toast, onDismiss]);

  if (!toast) return null;

  const styles = {
    success: 'border-emerald-500/40 bg-[#0b201b] text-emerald-200',
    error: 'border-rose-500/40 bg-[#230d15] text-rose-200',
    info: 'border-sky-500/40 bg-[#0c1d33] text-sky-200',
  };

  const Icon = toast.type === 'error' ? XCircle : toast.type === 'info' ? Info : CheckCircle2;

  return (
    <div className="fixed bottom-5 right-5 z-50 max-w-md">
      <div
        className={`flex items-start gap-3 rounded-xl border px-4 py-3 shadow-2xl ${styles[toast.type] || styles.info}`}
      >
        <Icon className="mt-0.5 h-5 w-5 shrink-0" />
        <p className="text-sm leading-snug">{toast.message}</p>
        <button
          type="button"
          onClick={onDismiss}
          className="ml-2 rounded p-0.5 opacity-70 hover:opacity-100"
          aria-label="Dismiss notification"
        >
          <X className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
}
