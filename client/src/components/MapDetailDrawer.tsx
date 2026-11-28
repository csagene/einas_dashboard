import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Building2,
  Calendar,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  CreditCard,
  FileText,
  MapPin,
  Search,
  Users,
  X,
} from 'lucide-react';
import { BeneficiaryPaymentRow, MapDetailResponse } from '../types';
import { apiFetch, formatDate, formatMT, formatNumber, formatPct } from '../api';
import { BeneficiaryStatusBadge, ExecutionBar, MapStatusBadge } from './StatusBadge';

interface MapDetailDrawerProps {
  mapId: number | null;
  darkMode: boolean;
  onClose: () => void;
}

export const MapDetailDrawer: React.FC<MapDetailDrawerProps> = ({ mapId, darkMode, onClose }) => {
  const [detail, setDetail] = useState<MapDetailResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [beneficiaries, setBeneficiaries] = useState<BeneficiaryPaymentRow[]>([]);
  const [benPage, setBenPage] = useState(1);
  const [benTotal, setBenTotal] = useState(0);
  const [benTotalPages, setBenTotalPages] = useState(1);
  const [benStatus, setBenStatus] = useState('all');
  const [benSearch, setBenSearch] = useState('');
  const [benLoading, setBenLoading] = useState(false);

  useEffect(() => {
    if (!mapId) {
      setDetail(null);
      return;
    }
    setLoading(true);
    setError(null);
    setBenPage(1);
    setBenStatus('all');
    setBenSearch('');

    const ctrl = new AbortController();
    apiFetch<MapDetailResponse>(`/api/maps/${mapId}`, ctrl.signal)
      .then((res) => setDetail(res))
      .catch((e) => {
        if (e.name !== 'AbortError') setError(e.message);
      })
      .finally(() => setLoading(false));

    return () => ctrl.abort();
  }, [mapId]);

  useEffect(() => {
    if (!mapId) return;
    setBenLoading(true);
    const ctrl = new AbortController();
    const qs = new URLSearchParams({
      page: String(benPage),
      pageSize: '20',
      ...(benStatus !== 'all' ? { status: benStatus } : {}),
      ...(benSearch.trim() ? { search: benSearch.trim() } : {}),
    });

    apiFetch<{ items: BeneficiaryPaymentRow[]; pagination: { total: number; totalPages: number } }>(
      `/api/maps/${mapId}/beneficiaries?${qs.toString()}`,
      ctrl.signal
    )
      .then((res) => {
        setBeneficiaries(res.items);
        setBenTotal(res.pagination.total);
        setBenTotalPages(res.pagination.totalPages);
      })
      .catch(() => {})
      .finally(() => setBenLoading(false));

    return () => ctrl.abort();
  }, [mapId, benPage, benStatus, benSearch]);

  useEffect(() => {
    if (!mapId) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [mapId, onClose]);

  if (!mapId) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 bg-black/65 backdrop-blur-[2px]"
      onClick={onClose}
    >
      <div
        className={`relative flex max-h-[92vh] w-full max-w-6xl flex-col overflow-hidden rounded-2xl border shadow-2xl ${
          darkMode ? 'bg-[#0a1220] border-slate-800 text-slate-100' : 'bg-white border-slate-200 text-slate-900'
        }`}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div
          className={`flex items-center justify-between gap-3 border-b px-5 py-4 ${
            darkMode ? 'border-slate-800 bg-[#0d1526]' : 'border-slate-200 bg-slate-50'
          }`}
        >
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <FileText className="h-4 w-4 text-emerald-500 shrink-0" />
              <h2 className="font-mono-num text-sm sm:text-base font-bold truncate">
                {detail?.map.code || `Mapa #${mapId}`}
              </h2>
              {detail && <MapStatusBadge status={detail.map.status} label={detail.map.statusLabel} />}
            </div>
            <p className="mt-0.5 text-xs text-slate-400">
              Detalhe Completo do Mapa de Pagamento e Lista de Beneficiários
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className={`rounded-xl p-2 transition ${
              darkMode ? 'hover:bg-slate-800 text-slate-400' : 'hover:bg-slate-200 text-slate-600'
            }`}
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          {loading && (
            <div className="flex flex-col items-center justify-center py-16">
              <div className="h-9 w-9 animate-spin rounded-full border-2 border-emerald-500 border-t-transparent" />
              <p className="mt-3 text-xs text-slate-400">A carregar detalhes completos do mapa…</p>
            </div>
          )}

          {error && (
            <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-4 text-sm text-rose-400">
              Erro ao carregar mapa: {error}
            </div>
          )}

          {detail && !loading && (
            <>
              {/* Aviso de Diferença de Registo */}
              {detail.map.hasScaleAnomaly && (
                <div className="flex items-start gap-3 rounded-xl border border-amber-500/40 bg-amber-500/10 p-3.5 text-xs">
                  <AlertTriangle className="h-4 w-4 text-amber-500 shrink-0 mt-0.5" />
                  <div>
                    <p className="font-semibold text-amber-600 dark:text-amber-400">
                      Valor Pago Ajustado para Escala Correcta
                    </p>
                    <p className="mt-0.5 text-slate-500 dark:text-slate-400">
                      Este mapa apresenta um valor pago registado acima do previsto ({formatMT(detail.map.totalCash, 2)}). O painel exibe o valor corrigido de <strong>{formatMT(detail.map.totalPaid, 2)}</strong>.
                    </p>
                  </div>
                </div>
              )}

              {/* Resumo Financeiro */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div className={`rounded-xl border p-3 ${darkMode ? 'border-slate-800 bg-slate-900/60' : 'border-slate-200 bg-slate-50'}`}>
                  <span className="text-[10px] font-semibold uppercase text-slate-400">Valor Previsto</span>
                  <div className="font-mono-num mt-1 text-base font-bold">{formatMT(detail.map.totalCash)}</div>
                </div>
                <div className={`rounded-xl border p-3 ${darkMode ? 'border-slate-800 bg-slate-900/60' : 'border-slate-200 bg-slate-50'}`}>
                  <span className="text-[10px] font-semibold uppercase text-slate-400">Valor Pago</span>
                  <div className="font-mono-num mt-1 text-base font-bold text-emerald-500">
                    {formatMT(detail.map.totalPaid)}
                  </div>
                </div>
                <div className={`rounded-xl border p-3 ${darkMode ? 'border-slate-800 bg-slate-900/60' : 'border-slate-200 bg-slate-50'}`}>
                  <span className="text-[10px] font-semibold uppercase text-slate-400">Agregados (Pagos / Previstos)</span>
                  <div className="font-mono-num mt-1 text-base font-bold">
                    {formatNumber(detail.map.paidHouseholds)}{' '}
                    <span className="text-xs font-normal text-slate-400">/ {formatNumber(detail.map.households)}</span>
                  </div>
                </div>
                <div className={`rounded-xl border p-3 ${darkMode ? 'border-slate-800 bg-slate-900/60' : 'border-slate-200 bg-slate-50'}`}>
                  <span className="text-[10px] font-semibold uppercase text-slate-400">Taxa de Pagamento</span>
                  <div className="mt-2">
                    <ExecutionBar rate={detail.map.executionRate} darkMode={darkMode} />
                  </div>
                </div>
              </div>

              {/* Metadata + Fund Request / Reconciliation */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className={`rounded-xl border p-4 space-y-2.5 text-xs ${darkMode ? 'border-slate-800 bg-[#0d1526]' : 'border-slate-200 bg-white'}`}>
                  <h3 className="font-semibold text-sm flex items-center gap-1.5 text-emerald-500">
                    <MapPin className="h-4 w-4" /> Contexto Territorial & Programa
                  </h3>
                  <div className="grid grid-cols-2 gap-y-2 gap-x-3">
                    <div><span className="text-slate-400 block">Província</span><strong>{detail.map.province}</strong></div>
                    <div><span className="text-slate-400 block">Distrito</span><strong>{detail.map.district}</strong></div>
                    <div className="col-span-2"><span className="text-slate-400 block">Delegação</span><strong>{detail.map.delegation}</strong></div>
                    <div><span className="text-slate-400 block">Programa Social</span><strong>{detail.map.program}</strong></div>
                    <div><span className="text-slate-400 block">Período</span><strong>{detail.map.month} / {detail.map.year}</strong></div>
                    <div><span className="text-slate-400 block">Tipo de Pagamento</span><strong>{detail.map.paymentTypeLabel}</strong></div>
                    <div><span className="text-slate-400 block">Provedor de Pagamento</span><strong>{detail.map.pspName}</strong></div>
                    {detail.map.stationName && (
                      <div className="col-span-2"><span className="text-slate-400 block">Posto de Pagamento</span><strong>{detail.map.stationName}</strong></div>
                    )}
                    {detail.map.targetGroup && (
                      <div><span className="text-slate-400 block">Grupo-Alvo</span><strong>{detail.map.targetGroup}</strong></div>
                    )}
                    {detail.map.fundSource && (
                      <div><span className="text-slate-400 block">Fonte de Fundo</span><strong>{detail.map.fundSource}</strong></div>
                    )}
                  </div>
                </div>

                <div className={`rounded-xl border p-4 space-y-2.5 text-xs ${darkMode ? 'border-slate-800 bg-[#0d1526]' : 'border-slate-200 bg-white'}`}>
                  <h3 className="font-semibold text-sm flex items-center gap-1.5 text-sky-500">
                    <CreditCard className="h-4 w-4" /> Requisição de Fundos & Reconciliação
                  </h3>
                  <div className="grid grid-cols-2 gap-y-2 gap-x-3">
                    <div>
                      <span className="text-slate-400 flex items-center gap-1"><Calendar className="h-3 w-3" /> Criação do Mapa</span>
                      <strong>{formatDate(detail.map.creationDate)}</strong>
                    </div>
                    <div>
                      <span className="text-slate-400 block">Última Actualização</span>
                      <strong>{formatDate(detail.map.updateDate)}</strong>
                    </div>
                    {detail.fundRequest ? (
                      <>
                        <div className="col-span-2">
                          <span className="text-slate-400 block">Requisição de Fundos</span>
                          <strong className="font-mono-num break-all">{detail.fundRequest.code}</strong>
                        </div>
                        <div>
                          <span className="text-slate-400 block">Fundos Disponibilizados</span>
                          <strong className="text-emerald-500">{detail.fundRequest.availablePercentage}%</strong>
                        </div>
                        <div>
                          <span className="text-slate-400 block">Conformidade Fundos</span>
                          <strong className="inline-flex items-center gap-1">
                            <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500" />
                            {detail.fundRequest.complianceStatus === 2 ? 'Conforme' : 'Pendente'}
                          </strong>
                        </div>
                        <div>
                          <span className="text-slate-400 block">Valor Reconciliado</span>
                          <strong className="font-mono-num">{formatMT(detail.fundRequest.reconciledCash)}</strong>
                        </div>
                        <div>
                          <span className="text-slate-400 block">Conformidade Reconciliação</span>
                          <strong>
                            {detail.fundRequest.paymentComplianceStatus === 2
                              ? 'Conforme'
                              : detail.fundRequest.paymentId
                                ? 'Pendente'
                                : 'Sem Reconciliação'}
                          </strong>
                        </div>
                      </>
                    ) : (
                      <div className="col-span-2 text-slate-400 py-2">
                        Nenhuma requisição de fundos associada a este mapa até ao momento.
                      </div>
                    )}
                  </div>
                </div>
              </div>

              {/* Beneficiary Status Breakdown Pills */}
              {detail.beneficiaryBreakdown.length > 0 && (
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setBenStatus('all');
                      setBenPage(1);
                    }}
                    className={`rounded-xl border px-3 py-1.5 text-xs font-semibold transition ${
                      benStatus === 'all'
                        ? 'border-emerald-500 bg-emerald-500/15 text-emerald-500'
                        : darkMode
                          ? 'border-slate-800 bg-slate-900/60 text-slate-300'
                          : 'border-slate-200 bg-slate-50 text-slate-700'
                    }`}
                  >
                    Todos ({formatNumber(detail.beneficiaryBreakdown.reduce((a, b) => a + b.count, 0))})
                  </button>
                  {detail.beneficiaryBreakdown.map((b) => (
                    <button
                      key={b.status}
                      type="button"
                      onClick={() => {
                        setBenStatus(b.status);
                        setBenPage(1);
                      }}
                      className={`rounded-xl border px-3 py-1.5 text-xs font-semibold transition ${
                        benStatus === b.status
                          ? 'border-emerald-500 bg-emerald-500/15 text-emerald-500'
                          : darkMode
                            ? 'border-slate-800 bg-slate-900/60 text-slate-300'
                            : 'border-slate-200 bg-slate-50 text-slate-700'
                      }`}
                    >
                      {b.label}: <span className="font-mono-num">{formatNumber(b.count)}</span>
                    </button>
                  ))}
                </div>
              )}

              {/* Beneficiaries Table */}
              <div className={`rounded-2xl border overflow-hidden ${darkMode ? 'border-slate-800 bg-[#0d1526]' : 'border-slate-200 bg-white'}`}>
                <div className="flex flex-wrap items-center justify-between gap-2 border-b p-3.5 border-slate-200 dark:border-slate-800">
                  <div className="flex items-center gap-2">
                    <Users className="h-4 w-4 text-emerald-500" />
                    <h3 className="text-sm font-semibold">
                      Beneficiários do Mapa ({formatNumber(benTotal)})
                    </h3>
                  </div>
                  <div className="relative w-full sm:w-64">
                    <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-slate-400" />
                    <input
                      type="text"
                      value={benSearch}
                      onChange={(e) => {
                        setBenSearch(e.target.value);
                        setBenPage(1);
                      }}
                      placeholder="Pesquisar código, nome, NUIB, conta…"
                      className={`w-full rounded-xl border py-1.5 pl-8 pr-3 text-xs outline-none focus:ring-2 focus:ring-emerald-500/40 ${
                        darkMode
                          ? 'bg-slate-900 border-slate-700 text-slate-100'
                          : 'bg-slate-50 border-slate-200 text-slate-800'
                      }`}
                    />
                  </div>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className={darkMode ? 'bg-slate-900/80 text-slate-400' : 'bg-slate-50 text-slate-500'}>
                      <tr>
                        <th className="px-3 py-2.5 font-semibold">Agregado</th>
                        <th className="px-3 py-2.5 font-semibold">Beneficiário / Receptor</th>
                        <th className="px-3 py-2.5 font-semibold">Conta / Bairro</th>
                        <th className="px-3 py-2.5 font-semibold text-right">A Pagar</th>
                        <th className="px-3 py-2.5 font-semibold text-right">Pago</th>
                        <th className="px-3 py-2.5 font-semibold">Estado</th>
                        <th className="px-3 py-2.5 font-semibold">Recibo</th>
                        <th className="px-3 py-2.5 font-semibold">Observações</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200/60 dark:divide-slate-800/70">
                      {benLoading ? (
                        <tr>
                          <td colSpan={8} className="px-4 py-8 text-center text-slate-400">
                            A carregar beneficiários…
                          </td>
                        </tr>
                      ) : beneficiaries.length === 0 ? (
                        <tr>
                          <td colSpan={8} className="px-4 py-8 text-center text-slate-400">
                            Nenhum beneficiário encontrado com este filtro.
                          </td>
                        </tr>
                      ) : (
                        beneficiaries.map((b) => (
                          <tr
                            key={b.id}
                            className={darkMode ? 'hover:bg-slate-800/40' : 'hover:bg-slate-50'}
                          >
                            <td className="px-3 py-2 font-mono-num font-medium whitespace-nowrap align-top">
                              {b.householdCode}
                            </td>
                            <td className="px-3 py-2 align-top">
                              <div className="font-medium">{b.fullName}</div>
                              <div className="text-[10px] text-slate-400">
                                {b.gender === 'F' ? 'Feminino' : b.gender === 'M' ? 'Masculino' : '—'}
                                {b.nuib ? ` · NUIB ${b.nuib}` : ''}
                              </div>
                            </td>
                            <td className="px-3 py-2 text-[11px] align-top">
                              {b.accountNumber && (
                                <div className="font-mono-num text-emerald-500">{b.accountNumber}</div>
                              )}
                              <div className="text-slate-400">{b.neighborhood || '—'}</div>
                            </td>
                            <td className="px-3 py-2 font-mono-num text-right whitespace-nowrap align-top">
                              {formatMT(b.cashToPay)}
                            </td>
                            <td className="px-3 py-2 font-mono-num text-right font-semibold text-emerald-500 whitespace-nowrap align-top">
                              {formatMT(b.paidCash)}
                            </td>
                            <td className="px-3 py-2 align-top whitespace-nowrap">
                              <BeneficiaryStatusBadge status={b.paymentStatus} label={b.paymentStatusLabel} />
                            </td>
                            <td className="px-3 py-2 font-mono-num text-[11px] text-slate-400 whitespace-nowrap align-top">
                              {b.receiptNumber || '—'}
                            </td>
                            <td className="px-3 py-2 text-[11px] text-slate-500 dark:text-slate-300 max-w-[260px] break-words whitespace-normal align-top">
                              {b.remarks || '—'}
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>

                {/* Pagination */}
                <div className="flex items-center justify-between border-t px-4 py-2.5 text-xs border-slate-200 dark:border-slate-800">
                  <span className="text-slate-400">
                    Página {benPage} de {Math.max(1, benTotalPages)} ({formatNumber(benTotal)} registos)
                  </span>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      disabled={benPage <= 1}
                      onClick={() => setBenPage((p) => Math.max(1, p - 1))}
                      className="rounded-lg border px-2 py-1 disabled:opacity-40 border-slate-300 dark:border-slate-700"
                    >
                      <ChevronLeft className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      disabled={benPage >= benTotalPages}
                      onClick={() => setBenPage((p) => Math.min(benTotalPages, p + 1))}
                      className="rounded-lg border px-2 py-1 disabled:opacity-40 border-slate-300 dark:border-slate-700"
                    >
                      <ChevronRight className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
