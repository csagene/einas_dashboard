import React from 'react';

export function MapStatusBadge({ status, label }: { status: number; label: string }) {
  const styles: Record<number, string> = {
    0: 'bg-slate-500/15 text-slate-500 border-slate-500/30',
    1: 'bg-sky-500/15 text-sky-500 border-sky-500/30',
    2: 'bg-amber-500/15 text-amber-500 border-amber-500/30',
    3: 'bg-indigo-500/15 text-indigo-400 border-indigo-500/30',
    4: 'bg-violet-500/15 text-violet-400 border-violet-500/30',
    5: 'bg-cyan-500/15 text-cyan-500 border-cyan-500/30',
    6: 'bg-emerald-500/15 text-emerald-500 border-emerald-500/30',
  };
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-semibold whitespace-nowrap ${
        styles[status] || styles[0]
      }`}
    >
      <span className="h-1.5 w-1.5 rounded-full bg-current" />
      {label}
    </span>
  );
}

export function BeneficiaryStatusBadge({ status, label }: { status: string; label: string }) {
  const styles: Record<string, string> = {
    PAID: 'bg-emerald-500/15 text-emerald-500 border-emerald-500/30',
    NOT_PAID: 'bg-rose-500/15 text-rose-500 border-rose-500/30',
    NO_RIGHT: 'bg-amber-500/15 text-amber-500 border-amber-500/30',
    PROCESSING: 'bg-violet-500/15 text-violet-400 border-violet-500/30',
    REPROCESSING: 'bg-violet-500/15 text-violet-400 border-violet-500/30',
    PROCESSED: 'bg-sky-500/15 text-sky-500 border-sky-500/30',
    PROCESS_PENDING: 'bg-amber-500/15 text-amber-500 border-amber-500/30',
    REPROCESS_PENDING: 'bg-orange-500/15 text-orange-500 border-orange-500/30',
    PENDING: 'bg-slate-500/15 text-slate-400 border-slate-500/30',
  };
  return (
    <span
      className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-semibold whitespace-nowrap ${
        styles[status] || styles.PENDING
      }`}
    >
      {label}
    </span>
  );
}

export function ExecutionBar({ rate, darkMode }: { rate: number; darkMode: boolean }) {
  const clamped = Math.min(100, Math.max(0, rate));
  const color =
    clamped >= 80 ? 'bg-emerald-500' : clamped >= 50 ? 'bg-amber-500' : 'bg-rose-500';
  return (
    <div className="flex items-center gap-2 min-w-[100px]">
      <div className={`h-1.5 flex-1 overflow-hidden rounded-full ${darkMode ? 'bg-slate-800' : 'bg-slate-200'}`}>
        <div className={`h-full rounded-full ${color}`} style={{ width: `${clamped}%` }} />
      </div>
      <span className="font-mono-num text-xs font-semibold w-11 text-right">{rate.toFixed(1)}%</span>
    </div>
  );
}
