import React, { useState } from 'react';
import {
  CalendarRange,
  ChevronDown,
  ChevronUp,
  Download,
  FileSpreadsheet,
  Filter,
  Printer,
  RotateCcw,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import { FilterState, FiltersMetadata } from '../types';
import { buildQueryParams } from '../api';

interface FilterBarProps {
  filters: FilterState;
  meta: FiltersMetadata | null;
  darkMode: boolean;
  onChange: (patch: Partial<FilterState>) => void;
  onReset: () => void;
}

const MONTH_OPTIONS = [
  { value: 1, label: 'Janeiro', short: 'Jan' },
  { value: 2, label: 'Fevereiro', short: 'Fev' },
  { value: 3, label: 'Março', short: 'Mar' },
  { value: 4, label: 'Abril', short: 'Abr' },
  { value: 5, label: 'Maio', short: 'Mai' },
  { value: 6, label: 'Junho', short: 'Jun' },
  { value: 7, label: 'Julho', short: 'Jul' },
  { value: 8, label: 'Agosto', short: 'Ago' },
  { value: 9, label: 'Setembro', short: 'Set' },
  { value: 10, label: 'Outubro', short: 'Out' },
  { value: 11, label: 'Novembro', short: 'Nov' },
  { value: 12, label: 'Dezembro', short: 'Dez' },
];

const MONTH_PRESETS: Array<{ label: string; months: number[] }> = [
  { label: 'Todos', months: [] },
  { label: '1º Trim.', months: [1, 2, 3] },
  { label: '2º Trim.', months: [4, 5, 6] },
  { label: '3º Trim.', months: [7, 8, 9] },
  { label: '4º Trim.', months: [10, 11, 12] },
  { label: '1º Sem.', months: [1, 2, 3, 4, 5, 6] },
  { label: '2º Sem.', months: [7, 8, 9, 10, 11, 12] },
];

export interface ActiveFilterChip {
  key: string;
  category: string;
  value: string;
  shortValue?: string;
  clear: () => void;
}

export function formatMonthsSummary(months: number[], compact = false): string {
  if (!months || months.length === 0 || months.length === 12) return 'Todos os Meses';
  const sorted = [...months].sort((a, b) => a - b);
  if (sorted.length === 1) {
    const found = MONTH_OPTIONS.find((m) => m.value === sorted[0]);
    return (compact ? found?.short : found?.label) || `Mês ${sorted[0]}`;
  }
  const isContiguous = sorted.every((m, idx) => idx === 0 || m === sorted[idx - 1] + 1);
  if (isContiguous) {
    const first = MONTH_OPTIONS.find((m) => m.value === sorted[0])?.short || sorted[0];
    const last = MONTH_OPTIONS.find((m) => m.value === sorted[sorted.length - 1])?.short || sorted[sorted.length - 1];
    return compact ? `${first}–${last}` : `${first} – ${last} (${sorted.length} meses)`;
  }
  const list = sorted
    .map((v) => MONTH_OPTIONS.find((m) => m.value === v)?.short || v)
    .join(', ');
  if (compact && sorted.length > 3) {
    const firstTwo = sorted
      .slice(0, 2)
      .map((v) => MONTH_OPTIONS.find((m) => m.value === v)?.short || v)
      .join(', ');
    return `${firstTwo} +${sorted.length - 2}`;
  }
  return list;
}

export function buildActiveFilterChips(
  filters: FilterState,
  meta: FiltersMetadata | null,
  onChange: (patch: Partial<FilterState>) => void
): ActiveFilterChip[] {
  const selectedMonths = filters.months || [];
  const chips: ActiveFilterChip[] = [];

  if (filters.year) {
    chips.push({
      key: 'year',
      category: 'Ano',
      value: String(filters.year),
      clear: () => onChange({ year: null }),
    });
  }
  if (selectedMonths.length > 0) {
    chips.push({
      key: 'months',
      category: selectedMonths.length === 1 ? 'Mês' : 'Meses',
      value: formatMonthsSummary(selectedMonths, false),
      shortValue: formatMonthsSummary(selectedMonths, true),
      clear: () => onChange({ months: [] }),
    });
  }
  if (filters.province) {
    chips.push({
      key: 'province',
      category: 'Província',
      value: filters.province,
      clear: () => onChange({ province: null, delegationId: null, districtId: null }),
    });
  }
  if (filters.delegationId) {
    const d = meta?.delegations.find((x) => x.id === filters.delegationId);
    chips.push({
      key: 'delegation',
      category: 'Delegação',
      value: d?.shortName || String(filters.delegationId),
      clear: () => onChange({ delegationId: null }),
    });
  }
  if (filters.programId) {
    const p = meta?.programs.find((x) => x.id === filters.programId);
    chips.push({
      key: 'program',
      category: 'Programa',
      value: p?.acronym || String(filters.programId),
      clear: () => onChange({ programId: null }),
    });
  }
  if (filters.paymentType !== null) {
    chips.push({
      key: 'type',
      category: 'Tipo',
      value: filters.paymentType === 1 ? 'Transferência Electrónica' : 'Numerário (Manual)',
      shortValue: filters.paymentType === 1 ? 'Electrónico' : 'Numerário',
      clear: () => onChange({ paymentType: null }),
    });
  }
  if (filters.status !== null) {
    const s = meta?.statuses.find((x) => x.value === filters.status);
    chips.push({
      key: 'status',
      category: 'Estado',
      value: s?.label || String(filters.status),
      clear: () => onChange({ status: null }),
    });
  }
  if (filters.pspId) {
    const p = meta?.psps.find((x) => x.id === filters.pspId);
    chips.push({
      key: 'psp',
      category: 'Provedor',
      value: p?.name || String(filters.pspId),
      clear: () => onChange({ pspId: null }),
    });
  }
  if (filters.fundSourceId) {
    const f = meta?.fundSources.find((x) => x.id === filters.fundSourceId);
    chips.push({
      key: 'fs',
      category: 'Fonte',
      value: f?.description || String(filters.fundSourceId),
      clear: () => onChange({ fundSourceId: null }),
    });
  }

  return chips;
}

export const FilterBar: React.FC<FilterBarProps> = ({
  filters,
  meta,
  darkMode,
  onChange,
  onReset,
}) => {
  const [expanded, setExpanded] = useState(false);

  const selectedMonths = filters.months || [];
  const rangeStart = selectedMonths.length > 0 ? Math.min(...selectedMonths) : '';
  const rangeEnd = selectedMonths.length > 0 ? Math.max(...selectedMonths) : '';

  const toggleMonth = (m: number) => {
    const exists = selectedMonths.includes(m);
    const next = exists
      ? selectedMonths.filter((x) => x !== m)
      : [...selectedMonths, m].sort((a, b) => a - b);
    onChange({ months: next.length === 12 ? [] : next });
  };

  const applyRange = (startVal: number | '', endVal: number | '') => {
    if (startVal === '' && endVal === '') {
      onChange({ months: [] });
      return;
    }
    const s = startVal === '' ? Number(endVal) : Number(startVal);
    const e = endVal === '' ? Number(startVal) : Number(endVal);
    const lo = Math.min(s, e);
    const hi = Math.max(s, e);
    const arr: number[] = [];
    for (let i = lo; i <= hi; i++) arr.push(i);
    onChange({ months: arr.length === 12 ? [] : arr });
  };

  const filteredDelegations = (meta?.delegations || []).filter(
    (d) => !filters.province || d.province === filters.province
  );

  const activeChips = buildActiveFilterChips(filters, meta, onChange);

  const selectCls = `w-full rounded-lg border px-2 py-1.5 text-[11px] font-medium outline-none transition focus:ring-2 focus:ring-emerald-500/40 ${
    darkMode
      ? 'bg-slate-900/90 border-slate-700/80 text-slate-100'
      : 'bg-slate-50 border-slate-200 text-slate-800 hover:bg-white'
  }`;

  const exportUrl = (format: 'xlsx' | 'csv') =>
    `/api/export/maps${buildQueryParams(filters, { format })}`;

  const quickYears = (meta?.years || []).map((y) => y.year);

  return (
    <div
      className={`no-print rounded-xl border p-2.5 sm:p-3 transition-colors ${
        darkMode
          ? 'bg-[#0d1526]/95 border-slate-800/90 shadow-lg shadow-black/20'
          : 'bg-white border-slate-200/80 shadow-sm'
      }`}
    >
      {/* Linha Superior: Anos + Exportação + Mais Filtros */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1">
          <span
            className={`inline-flex items-center gap-1 mr-1 text-[11px] font-semibold ${
              darkMode ? 'text-slate-300' : 'text-slate-600'
            }`}
          >
            <Filter className="h-3 w-3 text-emerald-500" />
            Ano de Pagamento:
          </span>

          <button
            type="button"
            onClick={() => onChange({ year: null })}
            className={`rounded-md px-2 py-0.5 text-[11px] font-semibold transition ${
              filters.year === null
                ? 'bg-emerald-600 text-white shadow-sm shadow-emerald-600/30'
                : darkMode
                  ? 'bg-slate-800/80 text-slate-300 hover:bg-slate-700'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
            }`}
          >
            Todos
          </button>

          {quickYears.map((yr) => (
            <button
              key={yr}
              type="button"
              onClick={() => onChange({ year: yr })}
              className={`font-mono-num rounded-md px-2 py-0.5 text-[11px] font-semibold transition ${
                filters.year === yr
                  ? 'bg-emerald-600 text-white shadow-sm shadow-emerald-600/30'
                  : darkMode
                    ? 'bg-slate-800/80 text-slate-300 hover:bg-slate-700'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
              }`}
            >
              {yr}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-1">
          <button
            type="button"
            onClick={() => setExpanded((v) => !v)}
            className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition ${
              selectedMonths.length > 0 || expanded
                ? 'border-emerald-500/50 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400'
                : darkMode
                  ? 'border-slate-700 bg-slate-800/70 text-slate-200 hover:bg-slate-800'
                  : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
            }`}
          >
            <SlidersHorizontal className="h-3 w-3" />
            {selectedMonths.length > 0 ? `Meses: ${formatMonthsSummary(selectedMonths)}` : 'Meses & Mais Filtros'}
            {expanded ? <ChevronUp className="h-3 w-3" /> : <ChevronDown className="h-3 w-3" />}
          </button>

          <a
            href={exportUrl('xlsx')}
            className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-[11px] font-semibold transition ${
              darkMode
                ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300 hover:bg-emerald-500/20'
                : 'border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100'
            }`}
            title="Exportar lista de pagamentos em Excel"
          >
            <FileSpreadsheet className="h-3 w-3" />
            <span className="hidden sm:inline">Excel</span>
          </a>

          <a
            href={exportUrl('csv')}
            className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-[11px] font-semibold transition ${
              darkMode
                ? 'border-slate-700 bg-slate-800/70 text-slate-300 hover:bg-slate-800'
                : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
            }`}
            title="Exportar lista em CSV"
          >
            <Download className="h-3 w-3" />
            <span className="hidden sm:inline">CSV</span>
          </a>

          <button
            type="button"
            onClick={() => window.print()}
            className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-[11px] font-semibold transition ${
              darkMode
                ? 'border-slate-700 bg-slate-800/70 text-slate-300 hover:bg-slate-800'
                : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
            }`}
            title="Imprimir ou guardar em PDF"
          >
            <Printer className="h-3 w-3" />
            <span className="hidden md:inline">Imprimir</span>
          </button>

          <button
            type="button"
            onClick={onReset}
            className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-[11px] font-semibold transition ${
              darkMode
                ? 'border-slate-700 bg-slate-800/70 text-slate-300 hover:text-rose-400'
                : 'border-slate-200 bg-slate-50 text-slate-600 hover:text-rose-600'
            }`}
            title="Limpar filtros"
          >
            <RotateCcw className="h-3 w-3" />
          </button>
        </div>
      </div>

      {/* Filtros Principais — 6 colunas compactas numa única linha */}
      <div className="mt-2 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2">
        <div>
          <label className="mb-0.5 block text-[10px] font-semibold text-slate-500 dark:text-slate-400">
            Província
          </label>
          <select
            value={filters.province || ''}
            onChange={(e) =>
              onChange({
                province: e.target.value || null,
                delegationId: null,
                districtId: null,
              })
            }
            className={selectCls}
          >
            <option value="">Todas (11)</option>
            {(meta?.provinces || []).map((p) => (
              <option key={p} value={p}>
                {p}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="mb-0.5 block text-[10px] font-semibold text-slate-500 dark:text-slate-400">
            Delegação INAS
          </label>
          <select
            value={filters.delegationId ?? ''}
            onChange={(e) =>
              onChange({ delegationId: e.target.value ? Number(e.target.value) : null })
            }
            className={selectCls}
          >
            <option value="">Todas ({filteredDelegations.length})</option>
            {filteredDelegations.map((d) => (
              <option key={d.id} value={d.id}>
                {d.shortName} ({d.province})
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="mb-0.5 block text-[10px] font-semibold text-slate-500 dark:text-slate-400">
            Programa Social
          </label>
          <select
            value={filters.programId ?? ''}
            onChange={(e) =>
              onChange({ programId: e.target.value ? Number(e.target.value) : null })
            }
            className={selectCls}
          >
            <option value="">Todos os Programas</option>
            {(meta?.programs || []).map((p) => (
              <option key={p.id} value={p.id}>
                {p.acronym} ({p.mapsCount.toLocaleString('pt-MZ')})
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="mb-0.5 block text-[10px] font-semibold text-slate-500 dark:text-slate-400">
            Tipo de Pagamento
          </label>
          <select
            value={filters.paymentType ?? ''}
            onChange={(e) =>
              onChange({ paymentType: e.target.value !== '' ? Number(e.target.value) : null })
            }
            className={selectCls}
          >
            <option value="">Todos</option>
            <option value="0">Numerário (Manual)</option>
            <option value="1">Transferência Electrónica</option>
          </select>
        </div>

        <div>
          <label className="mb-0.5 block text-[10px] font-semibold text-slate-500 dark:text-slate-400">
            Provedor de Pagamento
          </label>
          <select
            value={filters.pspId ?? ''}
            onChange={(e) => onChange({ pspId: e.target.value ? Number(e.target.value) : null })}
            className={selectCls}
          >
            <option value="">Todos os Provedores</option>
            {(meta?.psps || []).map((p) => (
              <option key={p.id} value={p.id}>
                {p.isElectronic ? `${p.name} (Electrónico)` : p.name}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="mb-0.5 block text-[10px] font-semibold text-slate-500 dark:text-slate-400">
            Estado do Mapa
          </label>
          <select
            value={filters.status ?? ''}
            onChange={(e) =>
              onChange({ status: e.target.value !== '' ? Number(e.target.value) : null })
            }
            className={selectCls}
          >
            <option value="">Todos os Estados</option>
            {(meta?.statuses || []).map((s) => (
              <option key={s.value} value={s.value}>
                {s.label}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Filtros Adicionais — Intervalo / Múltiplos Meses de Referência e Fonte de Financiamento */}
      {expanded && (
        <div className="mt-2.5 grid grid-cols-1 lg:grid-cols-12 gap-3 border-t pt-2.5 border-slate-200/70 dark:border-slate-800">
          <div className="lg:col-span-9 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="inline-flex items-center gap-1.5 text-[10.5px] font-semibold text-slate-500 dark:text-slate-400">
                <CalendarRange className="h-3.5 w-3.5 text-emerald-500" />
                Mês de Referência (Seleccione vários meses ou um intervalo):
                <span className="font-bold text-emerald-600 dark:text-emerald-400">
                  {formatMonthsSummary(selectedMonths)}
                </span>
              </label>

              {/* Atalhos rápidos de intervalo */}
              <div className="flex flex-wrap items-center gap-1">
                {MONTH_PRESETS.map((preset) => {
                  const isActive =
                    preset.months.length === selectedMonths.length &&
                    preset.months.every((m, i) => m === selectedMonths[i]);
                  return (
                    <button
                      key={preset.label}
                      type="button"
                      onClick={() => onChange({ months: preset.months })}
                      className={`rounded-md px-2 py-0.5 text-[10px] font-semibold transition ${
                        isActive
                          ? 'bg-emerald-600 text-white'
                          : darkMode
                            ? 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                            : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                      }`}
                    >
                      {preset.label}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Selector de Intervalo (De -> Até) + Botões dos 12 Meses */}
            <div className="flex flex-wrap items-center gap-2">
              <div className="flex items-center gap-1.5 shrink-0">
                <span className="text-[10.5px] font-semibold text-slate-400">De:</span>
                <select
                  value={rangeStart}
                  onChange={(e) => applyRange(e.target.value ? Number(e.target.value) : '', rangeEnd)}
                  className={`rounded-lg border px-2 py-1 text-[11px] font-medium outline-none focus:ring-2 focus:ring-emerald-500/40 ${
                    darkMode
                      ? 'bg-slate-900 border-slate-700 text-slate-100'
                      : 'bg-slate-50 border-slate-200 text-slate-800'
                  }`}
                >
                  <option value="">Início</option>
                  {MONTH_OPTIONS.map((m) => (
                    <option key={m.value} value={m.value}>
                      {m.label}
                    </option>
                  ))}
                </select>
                <span className="text-[10.5px] font-semibold text-slate-400">Até:</span>
                <select
                  value={rangeEnd}
                  onChange={(e) => applyRange(rangeStart, e.target.value ? Number(e.target.value) : '')}
                  className={`rounded-lg border px-2 py-1 text-[11px] font-medium outline-none focus:ring-2 focus:ring-emerald-500/40 ${
                    darkMode
                      ? 'bg-slate-900 border-slate-700 text-slate-100'
                      : 'bg-slate-50 border-slate-200 text-slate-800'
                  }`}
                >
                  <option value="">Fim</option>
                  {MONTH_OPTIONS.map((m) => (
                    <option key={m.value} value={m.value}>
                      {m.label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex flex-wrap items-center gap-1">
                {MONTH_OPTIONS.map((m) => {
                  const active = selectedMonths.includes(m.value);
                  return (
                    <button
                      key={m.value}
                      type="button"
                      onClick={() => toggleMonth(m.value)}
                      title={`Alternar ${m.label}`}
                      className={`rounded-md border px-2 py-1 text-[10.5px] font-semibold transition ${
                        active
                          ? 'border-emerald-500 bg-emerald-600 text-white shadow-xs'
                          : darkMode
                            ? 'border-slate-700/80 bg-slate-900/70 text-slate-300 hover:border-emerald-500/50 hover:text-white'
                            : 'border-slate-200 bg-slate-50 text-slate-600 hover:border-emerald-300 hover:bg-emerald-50'
                      }`}
                    >
                      {m.short}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          <div className="lg:col-span-3">
            <label className="mb-1 block text-[10.5px] font-semibold text-slate-500 dark:text-slate-400">
              Fonte de Financiamento
            </label>
            <select
              value={filters.fundSourceId ?? ''}
              onChange={(e) =>
                onChange({ fundSourceId: e.target.value ? Number(e.target.value) : null })
              }
              className={selectCls}
            >
              <option value="">Todas as Fontes</option>
              {(meta?.fundSources || []).map((f) => (
                <option key={f.id} value={f.id}>
                  {f.description}
                </option>
              ))}
            </select>
          </div>
        </div>
      )}

      {/* Etiquetas de Filtros Activos */}
      {activeChips.length > 0 && (
        <div className="mt-2 flex flex-wrap items-center gap-1 pt-1.5 border-t border-slate-200/60 dark:border-slate-800/80">
          <span className="text-[10px] font-semibold text-slate-400 mr-1">
            Filtros activos:
          </span>
          {activeChips.map((chip) => (
            <button
              key={chip.key}
              type="button"
              onClick={chip.clear}
              className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-medium transition ${
                darkMode
                  ? 'border-emerald-500/35 bg-emerald-500/15 text-emerald-300 hover:bg-rose-500/20 hover:border-rose-500/40 hover:text-rose-300'
                  : 'border-emerald-200 bg-emerald-50 text-emerald-800 hover:bg-rose-50 hover:border-rose-200 hover:text-rose-700'
              }`}
            >
              <span className="opacity-70">{chip.category}:</span>
              <span className="font-semibold">{chip.value}</span>
              <X className="h-2.5 w-2.5" />
            </button>
          ))}
        </div>
      )}
    </div>
  );
};
