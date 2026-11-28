import React from 'react';
import { ArrowDownRight, ArrowUpRight, Minus } from 'lucide-react';

interface KpiCardProps {
  label: string;
  value: React.ReactNode;
  subvalue?: React.ReactNode;
  delta?: number | null;
  deltaLabel?: string;
  progress?: number;
  accent?: 'emerald' | 'blue' | 'amber' | 'rose' | 'violet' | 'cyan';
  icon: React.ReactNode;
  darkMode: boolean;
  loading?: boolean;
  onClick?: () => void;
}

const ACCENTS = {
  emerald: {
    iconBg: 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border-emerald-500/25',
    bar: 'bg-emerald-500',
    ring: 'hover:border-emerald-500/40',
  },
  blue: {
    iconBg: 'bg-sky-500/15 text-sky-600 dark:text-sky-400 border-sky-500/25',
    bar: 'bg-sky-500',
    ring: 'hover:border-sky-500/40',
  },
  amber: {
    iconBg: 'bg-amber-500/15 text-amber-600 dark:text-amber-400 border-amber-500/25',
    bar: 'bg-amber-500',
    ring: 'hover:border-amber-500/40',
  },
  rose: {
    iconBg: 'bg-rose-500/15 text-rose-600 dark:text-rose-400 border-rose-500/25',
    bar: 'bg-rose-500',
    ring: 'hover:border-rose-500/40',
  },
  violet: {
    iconBg: 'bg-violet-500/15 text-violet-600 dark:text-violet-400 border-violet-500/25',
    bar: 'bg-violet-500',
    ring: 'hover:border-violet-500/40',
  },
  cyan: {
    iconBg: 'bg-teal-500/15 text-teal-600 dark:text-teal-400 border-teal-500/25',
    bar: 'bg-teal-500',
    ring: 'hover:border-teal-500/40',
  },
};

export const KpiCard: React.FC<KpiCardProps> = ({
  label,
  value,
  subvalue,
  delta,
  deltaLabel,
  progress,
  accent = 'emerald',
  icon,
  darkMode,
  loading = false,
  onClick,
}) => {
  const palette = ACCENTS[accent];

  return (
    <div
      onClick={onClick}
      className={`bi-card relative rounded-xl border px-3.5 py-2.5 flex flex-col justify-between ${
        onClick ? 'cursor-pointer' : ''
      } ${palette.ring} ${
        darkMode
          ? 'bg-[#0d1526]/95 border-slate-800/90 shadow-md shadow-black/20'
          : 'bg-white border-slate-200/80 shadow-xs shadow-slate-200/50'
      }`}
    >
      {/* Cabeçalho Compacto do Cartão de Número */}
      <div className="flex items-center justify-between gap-2">
        <span
          className={`text-[10.5px] font-semibold uppercase tracking-wide leading-tight ${
            darkMode ? 'text-slate-400' : 'text-slate-500'
          }`}
        >
          {label}
        </span>
        <div className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-md border ${palette.iconBg}`}>
          {icon}
        </div>
      </div>

      {/* Valor Principal Exacto — Limpo, Compacto e Sem Cortes */}
      <div className="mt-1">
        {loading ? (
          <div className="h-6 w-36 rounded-md skeleton-shimmer" />
        ) : (
          <div
            className={`font-mono-num text-base sm:text-[18px] font-extrabold tracking-tight leading-snug break-words ${
              darkMode ? 'text-white' : 'text-slate-900'
            }`}
          >
            {value}
          </div>
        )}
        {subvalue && (
          <p className={`mt-0.5 text-[10.5px] leading-snug ${darkMode ? 'text-slate-400' : 'text-slate-500'}`}>
            {subvalue}
          </p>
        )}
      </div>

      {/* Barra de Progresso e Comparação Anual Discretas */}
      {(progress !== undefined || (delta !== undefined && delta !== null)) && (
        <div className="mt-1.5 flex items-center gap-2">
          {progress !== undefined && (
            <div className={`h-1.5 flex-1 overflow-hidden rounded-full ${darkMode ? 'bg-slate-800' : 'bg-slate-100'}`}>
              <div
                className={`h-full rounded-full transition-all duration-700 ${palette.bar}`}
                style={{ width: `${Math.min(100, Math.max(0, progress))}%` }}
              />
            </div>
          )}

          {delta !== undefined && delta !== null && (
            <span
              className={`inline-flex shrink-0 items-center gap-0.5 text-[10.5px] font-semibold ${
                delta > 0 ? 'text-emerald-600 dark:text-emerald-400' : delta < 0 ? 'text-rose-600 dark:text-rose-400' : 'text-slate-400'
              }`}
            >
              {delta > 0 ? (
                <ArrowUpRight className="h-3 w-3" />
              ) : delta < 0 ? (
                <ArrowDownRight className="h-3 w-3" />
              ) : (
                <Minus className="h-3 w-3" />
              )}
              {delta > 0 ? '+' : ''}
              {delta.toFixed(1)}% {deltaLabel || ''}
            </span>
          )}
        </div>
      )}
    </div>
  );
};
