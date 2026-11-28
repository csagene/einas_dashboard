import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowUpDown,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  FileSearch,
  Search,
  UserSearch,
} from 'lucide-react';
import { FilterState, MapsPageResponse } from '../types';
import { apiFetch, buildQueryParams, formatDate, formatMT, formatNumber } from '../api';
import { BeneficiaryStatusBadge, ExecutionBar, MapStatusBadge } from '../components/StatusBadge';

interface ExplorerPageProps {
  filters: FilterState;
  darkMode: boolean;
  onOpenMap: (id: number) => void;
}

interface GlobalBeneficiaryResult {
  id: number;
  mapId: number;
  mapCode: string;
  year: number;
  month: string;
  program: string;
  delegation: string;
  householdCode: string;
  receiverName: string;
  nuib: string | null;
  accountNumber: string | null;
  cashToPay: number;
  paidCash: number;
  paymentStatus: string;
  paymentStatusLabel: string;
  receiptNumber: string | null;
  remarks: string | null;
  creationDate: string;
}

export const ExplorerPage: React.FC<ExplorerPageProps> = ({ filters, darkMode, onOpenMap }) => {
  const [mode, setMode] = useState<'maps' | 'beneficiary'>('maps');

  // Maps state
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(25);
  const [sortBy, setSortBy] = useState('creationDate');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');
  const [searchCode, setSearchCode] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [mapsData, setMapsData] = useState<MapsPageResponse | null>(null);
  const [mapsLoading, setMapsLoading] = useState(false);

  // Beneficiary global search state
  const [benQuery, setBenQuery] = useState('');
  const [benResults, setBenResults] = useState<GlobalBeneficiaryResult[]>([]);
  const [benLoading, setBenLoading] = useState(false);
  const [benError, setBenError] = useState<string | null>(null);
  const [benSearched, setBenSearched] = useState(false);

  useEffect(() => {
    const t = setTimeout(() => {
      setDebouncedSearch(searchCode.trim());
      setPage(1);
    }, 350);
    return () => clearTimeout(t);
  }, [searchCode]);

  useEffect(() => {
    setPage(1);
  }, [filters]);

  useEffect(() => {
    if (mode !== 'maps') return;
    setMapsLoading(true);
    const ctrl = new AbortController();
    const qs = buildQueryParams(filters, {
      page,
      pageSize,
      sortBy,
      sortDir,
      search: debouncedSearch || null,
    });
    apiFetch<MapsPageResponse>(`/api/maps${qs}`, ctrl.signal)
      .then((res) => setMapsData(res))
      .catch(() => {})
      .finally(() => setMapsLoading(false));
    return () => ctrl.abort();
  }, [mode, filters, page, pageSize, sortBy, sortDir, debouncedSearch]);

  const toggleSort = (col: string) => {
    if (sortBy === col) {
      setSortDir((d) => (d === 'desc' ? 'asc' : 'desc'));
    } else {
      setSortBy(col);
      setSortDir('desc');
    }
    setPage(1);
  };

  const handleBeneficiarySearch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (benQuery.trim().length < 4) {
      setBenError('Introduza pelo menos 4 caracteres (ex.: Código do Agregado ou NUIB).');
      return;
    }
    setBenLoading(true);
    setBenError(null);
    setBenSearched(true);
    try {
      const res = await apiFetch<{ items: GlobalBeneficiaryResult[] }>(
        `/api/beneficiaries/search?q=${encodeURIComponent(benQuery.trim())}`
      );
      setBenResults(res.items);
    } catch (err: unknown) {
      setBenError(err instanceof Error ? err.message : String(err));
    } finally {
      setBenLoading(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* Sub-mode switcher */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setMode('maps')}
            className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-semibold transition ${
              mode === 'maps'
                ? 'bg-emerald-600 text-white shadow-sm shadow-emerald-600/30'
                : darkMode
                  ? 'bg-[#0d1526] border border-slate-800 text-slate-300 hover:bg-slate-800'
                  : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-50'
            }`}
          >
            <FileSearch className="h-4 w-4" />
            Mapas de Pagamento ({formatNumber(mapsData?.pagination.total || 0)})
          </button>

          <button
            type="button"
            onClick={() => setMode('beneficiary')}
            className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-semibold transition ${
              mode === 'beneficiary'
                ? 'bg-emerald-600 text-white shadow-sm shadow-emerald-600/30'
                : darkMode
                  ? 'bg-[#0d1526] border border-slate-800 text-slate-300 hover:bg-slate-800'
                  : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-50'
            }`}
          >
            <UserSearch className="h-4 w-4" />
            Consultar Pagamentos de Beneficiário
          </button>
        </div>

        {mode === 'maps' && (
          <div className="flex items-center gap-2 w-full sm:w-auto">
            <div className="relative flex-1 sm:w-72">
              <Search className="pointer-events-none absolute left-3 top-2.5 h-3.5 w-3.5 text-slate-400" />
              <input
                type="text"
                value={searchCode}
                onChange={(e) => setSearchCode(e.target.value)}
                placeholder="Pesquisar por código do mapa…"
                className={`w-full rounded-xl border py-2 pl-9 pr-3 text-xs outline-none focus:ring-2 focus:ring-emerald-500/40 ${
                  darkMode ? 'bg-[#0d1526] border-slate-700 text-slate-100' : 'bg-white border-slate-200'
                }`}
              />
            </div>
            <select
              value={pageSize}
              onChange={(e) => {
                setPageSize(Number(e.target.value));
                setPage(1);
              }}
              className={`rounded-xl border px-2.5 py-2 text-xs font-semibold outline-none ${
                darkMode ? 'bg-[#0d1526] border-slate-700 text-slate-100' : 'bg-white border-slate-200'
              }`}
            >
              <option value={25}>25 / pág.</option>
              <option value={50}>50 / pág.</option>
              <option value={100}>100 / pág.</option>
            </select>
          </div>
        )}
      </div>

      {/* MODE 1: Maps Explorer */}
      {mode === 'maps' && (
        <div
          className={`bi-card rounded-2xl border overflow-hidden ${
            darkMode ? 'bg-[#0d1526]/95 border-slate-800/90' : 'bg-white border-slate-200/80 shadow-sm'
          }`}
        >
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className={darkMode ? 'bg-slate-900/80 text-slate-400' : 'bg-slate-50 text-slate-500'}>
                <tr>
                  <th className="px-3 py-3 font-semibold w-[185px] max-w-[195px] cursor-pointer hover:text-emerald-500" onClick={() => toggleSort('code')}>
                    <span className="inline-flex items-center gap-1">Código do Mapa <ArrowUpDown className="h-3 w-3" /></span>
                  </th>
                  <th className="px-4 py-3 font-semibold">Território / Delegação</th>
                  <th className="px-4 py-3 font-semibold">Programa · Período</th>
                  <th className="px-4 py-3 font-semibold">Tipo / Provedor</th>
                  <th className="px-4 py-3 font-semibold cursor-pointer hover:text-emerald-500" onClick={() => toggleSort('status')}>
                    <span className="inline-flex items-center gap-1">Estado <ArrowUpDown className="h-3 w-3" /></span>
                  </th>
                  <th className="px-4 py-3 font-semibold text-right cursor-pointer hover:text-emerald-500" onClick={() => toggleSort('households')}>
                    <span className="inline-flex items-center gap-1">Agregados <ArrowUpDown className="h-3 w-3" /></span>
                  </th>
                  <th className="px-4 py-3 font-semibold text-right cursor-pointer hover:text-emerald-500" onClick={() => toggleSort('totalCash')}>
                    <span className="inline-flex items-center gap-1">Previsto <ArrowUpDown className="h-3 w-3" /></span>
                  </th>
                  <th className="px-4 py-3 font-semibold text-right cursor-pointer hover:text-emerald-500" onClick={() => toggleSort('totalPaid')}>
                    <span className="inline-flex items-center gap-1">Pago <ArrowUpDown className="h-3 w-3" /></span>
                  </th>
                  <th className="px-4 py-3 font-semibold">Taxa Pago</th>
                  <th className="px-4 py-3 font-semibold text-right cursor-pointer hover:text-emerald-500" onClick={() => toggleSort('creationDate')}>
                    <span className="inline-flex items-center gap-1">Criado <ArrowUpDown className="h-3 w-3" /></span>
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200/60 dark:divide-slate-800/70">
                {mapsLoading ? (
                  <tr>
                    <td colSpan={10} className="px-4 py-12 text-center text-slate-400">
                      A carregar mapas de pagamento…
                    </td>
                  </tr>
                ) : (mapsData?.items.length || 0) === 0 ? (
                  <tr>
                    <td colSpan={10} className="px-4 py-12 text-center text-slate-400">
                      Nenhum mapa encontrado com os filtros aplicados.
                    </td>
                  </tr>
                ) : (
                  mapsData!.items.map((m) => (
                    <tr
                      key={m.id}
                      onClick={() => onOpenMap(m.id)}
                      className={`cursor-pointer transition ${darkMode ? 'hover:bg-slate-800/50' : 'hover:bg-slate-50'}`}
                    >
                      <td className="px-3 py-2.5 w-[185px] max-w-[195px] align-top">
                        <div className="font-mono-num text-[11px] font-semibold text-emerald-500 leading-snug flex items-start gap-1">
                          <span className="break-all" title={m.code}>{m.code}</span>
                          {m.hasScaleAnomaly && (
                            <span title="Anomalia de escala 100x corrigida automaticamente">
                              <AlertTriangle className="h-3.5 w-3.5 text-amber-500 shrink-0 mt-0.5" />
                            </span>
                          )}
                          <ExternalLink className="h-3 w-3 opacity-50 shrink-0 mt-0.5" />
                        </div>
                      </td>
                      <td className="px-4 py-2.5">
                        <div className="font-medium">{m.delegation}</div>
                        <div className="text-[10px] text-slate-400">{m.district} · {m.province}</div>
                      </td>
                      <td className="px-4 py-2.5">
                        <div className="font-semibold">{m.program}</div>
                        <div className="text-[10px] text-slate-400 truncate max-w-[160px]" title={`${m.month} / ${m.year}`}>
                          {m.month} · {m.year}
                        </div>
                      </td>
                      <td className="px-4 py-2.5">
                        <div className="text-[11px]">{m.paymentTypeLabel}</div>
                        <div className="text-[10px] text-slate-400 truncate max-w-[140px]">{m.pspName}</div>
                      </td>
                      <td className="px-4 py-2.5">
                        <MapStatusBadge status={m.status} label={m.statusLabel} />
                      </td>
                      <td className="px-4 py-2.5 font-mono-num text-right whitespace-nowrap">
                        <span className="font-semibold">{formatNumber(m.paidHouseholds)}</span>
                        <span className="text-slate-400"> / {formatNumber(m.households)}</span>
                      </td>
                      <td className="px-4 py-2.5 font-mono-num text-right whitespace-nowrap">{formatMT(m.totalCash)}</td>
                      <td className="px-4 py-2.5 font-mono-num text-right font-semibold text-emerald-500 whitespace-nowrap">
                        {formatMT(m.totalPaid)}
                      </td>
                      <td className="px-4 py-2.5">
                        <ExecutionBar rate={m.executionRate} darkMode={darkMode} />
                      </td>
                      <td className="px-4 py-2.5 font-mono-num text-right text-slate-400 whitespace-nowrap">
                        {formatDate(m.creationDate)}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          {/* Pagination Footer */}
          {mapsData && (
            <div className="flex flex-wrap items-center justify-between gap-2 border-t px-5 py-3 text-xs border-slate-200/80 dark:border-slate-800">
              <span className="text-slate-400">
                A mostrar página <strong className={darkMode ? 'text-white' : 'text-slate-900'}>{mapsData.pagination.page}</strong> de{' '}
                <strong className={darkMode ? 'text-white' : 'text-slate-900'}>{Math.max(1, mapsData.pagination.totalPages)}</strong> ·{' '}
                <span className="font-mono-num">{formatNumber(mapsData.pagination.total)}</span> mapas no total
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={page <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  className="inline-flex items-center gap-1 rounded-lg border px-3 py-1.5 font-semibold disabled:opacity-40 border-slate-300 dark:border-slate-700"
                >
                  <ChevronLeft className="h-3.5 w-3.5" /> Anterior
                </button>
                <button
                  type="button"
                  disabled={page >= mapsData.pagination.totalPages}
                  onClick={() => setPage((p) => p + 1)}
                  className="inline-flex items-center gap-1 rounded-lg border px-3 py-1.5 font-semibold disabled:opacity-40 border-slate-300 dark:border-slate-700"
                >
                  Seguinte <ChevronRight className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* MODE 2: Global Beneficiary Payment History Search */}
      {mode === 'beneficiary' && (
        <div className="space-y-4">
          <form
            onSubmit={handleBeneficiarySearch}
            className={`bi-card rounded-2xl border p-5 flex flex-col sm:flex-row gap-3 items-stretch sm:items-end ${
              darkMode ? 'bg-[#0d1526]/95 border-slate-800/90' : 'bg-white border-slate-200/80 shadow-sm'
            }`}
          >
            <div className="flex-1">
              <label className="mb-1.5 block text-xs font-semibold">
                Código do Agregado Familiar ou NUIB do Receptor Principal
              </label>
              <div className="relative">
                <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
                <input
                  type="text"
                  value={benQuery}
                  onChange={(e) => setBenQuery(e.target.value)}
                  placeholder="Ex.: 0102030405 ou número NUIB…"
                  className={`w-full rounded-xl border py-2 pl-10 pr-3 text-sm outline-none focus:ring-2 focus:ring-emerald-500/40 ${
                    darkMode ? 'bg-slate-900 border-slate-700 text-white' : 'bg-slate-50 border-slate-200'
                  }`}
                />
              </div>
            </div>
            <button
              type="submit"
              disabled={benLoading}
              className="rounded-xl bg-emerald-600 px-5 py-2.5 text-xs font-bold text-white shadow-sm hover:bg-emerald-500 disabled:opacity-50 transition"
            >
              {benLoading ? 'A pesquisar…' : 'Pesquisar Histórico'}
            </button>
          </form>

          {benError && (
            <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-3.5 text-xs text-rose-400">
              {benError}
            </div>
          )}

          {benSearched && !benLoading && (
            <div
              className={`bi-card rounded-2xl border overflow-hidden ${
                darkMode ? 'bg-[#0d1526]/95 border-slate-800/90' : 'bg-white border-slate-200/80 shadow-sm'
              }`}
            >
              <div className="border-b px-5 py-3 text-xs font-semibold border-slate-200 dark:border-slate-800">
                Histórico de Pagamentos Encontrados ({benResults.length})
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className={darkMode ? 'bg-slate-900/70 text-slate-400' : 'bg-slate-50 text-slate-500'}>
                    <tr>
                      <th className="px-3 py-2.5">Agregado / Receptor</th>
                      <th className="px-3 py-2.5 w-[185px] max-w-[195px]">Mapa de Pagamento</th>
                      <th className="px-4 py-2.5">Programa / Período</th>
                      <th className="px-4 py-2.5">Delegação</th>
                      <th className="px-3 py-2.5 text-right">A Pagar</th>
                      <th className="px-3 py-2.5 text-right">Pago</th>
                      <th className="px-3 py-2.5">Estado</th>
                      <th className="px-3 py-2.5">Recibo</th>
                      <th className="px-3 py-2.5">Observações</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200/60 dark:divide-slate-800/70">
                    {benResults.map((r) => (
                      <tr
                        key={r.id}
                        onClick={() => onOpenMap(r.mapId)}
                        className={`cursor-pointer transition ${darkMode ? 'hover:bg-slate-800/40' : 'hover:bg-slate-50'}`}
                      >
                        <td className="px-3 py-2.5 align-top">
                          <div className="font-mono-num font-semibold">{r.householdCode}</div>
                          <div className="text-[11px] text-slate-400">{r.receiverName}</div>
                        </td>
                        <td className="px-3 py-2.5 w-[185px] max-w-[195px] align-top font-mono-num text-[11px] leading-snug text-emerald-500 font-semibold break-all">
                          {r.mapCode}
                        </td>
                        <td className="px-3 py-2.5 align-top">
                          <div className="font-semibold">{r.program}</div>
                          <div className="text-[10px] text-slate-400">{r.month} / {r.year}</div>
                        </td>
                        <td className="px-3 py-2.5 text-slate-400 align-top">{r.delegation}</td>
                        <td className="px-3 py-2.5 font-mono-num text-right whitespace-nowrap align-top">{formatMT(r.cashToPay)}</td>
                        <td className="px-3 py-2.5 font-mono-num text-right font-semibold text-emerald-500 whitespace-nowrap align-top">{formatMT(r.paidCash)}</td>
                        <td className="px-3 py-2.5 align-top whitespace-nowrap"><BeneficiaryStatusBadge status={r.paymentStatus} label={r.paymentStatusLabel} /></td>
                        <td className="px-3 py-2.5 font-mono-num text-[11px] text-slate-400 whitespace-nowrap align-top">{r.receiptNumber || '—'}</td>
                        <td className="px-3 py-2.5 text-[11px] text-slate-500 dark:text-slate-300 max-w-[240px] break-words whitespace-normal align-top">{r.remarks || '—'}</td>
                      </tr>
                    ))}
                    {benResults.length === 0 && (
                      <tr>
                        <td colSpan={9} className="px-4 py-10 text-center text-slate-400">
                          Nenhum registo de pagamento encontrado para "{benQuery}".
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
