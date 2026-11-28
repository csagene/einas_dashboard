import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Building,
  CheckCircle2,
  Clock,
  ExternalLink,
  FileCheck2,
  GitBranch,
  ShieldCheck,
  Smartphone,
  Zap,
} from 'lucide-react';
import { FilterState, OperationsData, ProvidersData } from '../types';
import { formatDate, formatMT, formatNumber, formatPct } from '../api';
import { KpiCard } from '../components/KpiCard';
import { EChartBox } from '../components/EChartBox';
import { ExecutionBar, MapStatusBadge } from '../components/StatusBadge';

interface OperationsPageProps {
  opsData: OperationsData | null;
  provData: ProvidersData | null;
  loading: boolean;
  darkMode: boolean;
  filters: FilterState;
  onFilterChange: (patch: Partial<FilterState>) => void;
  onOpenMap: (id: number) => void;
}

export const OperationsPage: React.FC<OperationsPageProps> = ({
  opsData,
  provData,
  loading,
  darkMode,
  filters,
  onFilterChange,
  onOpenMap,
}) => {
  const [subTab, setSubTab] = useState<'tramitacao' | 'provedores'>('tramitacao');

  const textColor = darkMode ? '#cbd5e1' : '#334155';
  const mutedColor = darkMode ? '#64748b' : '#94a3b8';
  const gridLine = darkMode ? 'rgba(148,163,184,0.12)' : 'rgba(148,163,184,0.22)';
  const tooltipStyle = {
    backgroundColor: darkMode ? '#0f172a' : '#ffffff',
    borderColor: darkMode ? '#334155' : '#e2e8f0',
    textStyle: { color: darkMode ? '#f1f5f9' : '#0f172a', fontSize: 12 },
  };

  // --- Gráficos de Tramitação & Reconciliação ---
  const pipelineOption = useMemo(() => {
    const stages = opsData?.pipeline || [];
    return {
      tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' }, ...tooltipStyle },
      grid: { left: 56, right: 20, top: 26, bottom: 52 },
      xAxis: {
        type: 'category',
        data: stages.map((s) => s.stage),
        axisLabel: { color: textColor, fontSize: 10, rotate: 16, interval: 0 },
      },
      yAxis: {
        type: 'value',
        axisLabel: { color: mutedColor, fontSize: 10 },
        splitLine: { lineStyle: { color: gridLine } },
      },
      series: [
        {
          name: 'Nº de Mapas',
          type: 'bar',
          barMaxWidth: 38,
          itemStyle: {
            borderRadius: [6, 6, 0, 0],
            color: (params: { dataIndex: number }) =>
              ['#0284c7', '#0ea5e9', '#14b8a6', '#10b981', '#059669', '#047857'][params.dataIndex % 6],
          },
          label: { show: true, position: 'top', color: textColor, fontSize: 11, fontWeight: 600 },
          data: stages.map((s) => s.maps),
        },
      ],
    };
  }, [opsData, textColor, mutedColor, gridLine, tooltipStyle]);

  const availOption = useMemo(() => {
    const items = opsData?.fundAvailability || [];
    const colors = ['#10b981', '#f59e0b', '#0ea5e9', '#f43f5e'];
    return {
      tooltip: {
        trigger: 'item',
        ...tooltipStyle,
        formatter: (p: { name: string; value: number; percent: number }) =>
          `<strong>${p.name}</strong><br/>Requisições: <b>${formatNumber(p.value)}</b> (${p.percent}%)`,
      },
      legend: { bottom: 0, textStyle: { color: textColor, fontSize: 11 } },
      series: [
        {
          type: 'pie',
          radius: ['50%', '75%'],
          center: ['50%', '43%'],
          itemStyle: { borderRadius: 8, borderColor: darkMode ? '#0d1526' : '#ffffff', borderWidth: 2 },
          label: { show: false },
          data: items.map((it, idx) => ({
            name: it.label,
            value: it.count,
            itemStyle: { color: colors[idx % colors.length] },
          })),
        },
      ],
    };
  }, [opsData, darkMode, textColor, tooltipStyle]);

  const complianceOption = useMemo(() => {
    const items = opsData?.paymentCompliance || [];
    return {
      tooltip: {
        trigger: 'item',
        ...tooltipStyle,
        formatter: (p: { name: string; value: number; percent: number }) =>
          `<strong>${p.name}</strong><br/>Reconciliações: <b>${formatNumber(p.value)}</b> (${p.percent}%)`,
      },
      legend: { bottom: 0, textStyle: { color: textColor, fontSize: 11 } },
      series: [
        {
          type: 'pie',
          radius: ['50%', '75%'],
          center: ['50%', '43%'],
          itemStyle: { borderRadius: 8, borderColor: darkMode ? '#0d1526' : '#ffffff', borderWidth: 2 },
          label: { show: false },
          data: items.map((it) => ({
            name: it.label,
            value: it.count,
            itemStyle: { color: it.status === 2 ? '#10b981' : it.status === 1 ? '#f43f5e' : '#f59e0b' },
          })),
        },
      ],
    };
  }, [opsData, darkMode, textColor, tooltipStyle]);

  // --- Gráficos de Provedores & Electrónico vs Numerário ---
  const pspSummary = useMemo(() => {
    const psps = provData?.providers || [];
    const electronic = psps.filter((p) => p.isElectronic);
    const elecVal = electronic.reduce((a, b) => a + b.paid, 0);
    const totalVal = psps.reduce((a, b) => a + b.paid, 0);
    const elecPaidHH = electronic.reduce((a, b) => a + b.paidHouseholds, 0);
    const elecHH = electronic.reduce((a, b) => a + b.households, 0);
    return {
      totalPsps: psps.length,
      electronicPsps: electronic.length,
      elecVal,
      elecShare: totalVal > 0 ? (elecVal / totalVal) * 100 : 0,
      elecSuccess: elecHH > 0 ? (elecPaidHH / elecHH) * 100 : 0,
    };
  }, [provData]);

  const trendOption = useMemo(() => {
    const tr = provData?.channelTrend || [];
    return {
      tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' }, ...tooltipStyle },
      legend: { top: 0, textStyle: { color: textColor, fontSize: 11 } },
      grid: { left: 58, right: 48, top: 42, bottom: 26 },
      xAxis: {
        type: 'category',
        data: tr.map((t) => String(t.year)),
        axisLabel: { color: textColor, fontSize: 11 },
      },
      yAxis: [
        {
          type: 'value',
          axisLabel: {
            color: mutedColor,
            fontSize: 10,
            formatter: (v: number) => (v >= 1e9 ? `${(v / 1e9).toFixed(1)}B` : `${(v / 1e6).toFixed(0)}M`),
          },
          splitLine: { lineStyle: { color: gridLine } },
        },
        {
          type: 'value',
          min: 0,
          max: 100,
          axisLabel: { color: mutedColor, fontSize: 10, formatter: '{value}%' },
          splitLine: { show: false },
        },
      ],
      series: [
        {
          name: 'Numerário (Manual)',
          type: 'bar',
          stack: 'vol',
          barMaxWidth: 26,
          itemStyle: { color: '#64748b' },
          data: tr.map((t) => Math.round(t.manualValue)),
        },
        {
          name: 'Transferência Electrónica',
          type: 'bar',
          stack: 'vol',
          barMaxWidth: 26,
          itemStyle: { color: '#0ea5e9', borderRadius: [4, 4, 0, 0] },
          data: tr.map((t) => Math.round(t.electronicValue)),
        },
        {
          name: '% Electrónica',
          type: 'line',
          yAxisIndex: 1,
          smooth: true,
          symbolSize: 7,
          lineStyle: { width: 2.5, color: '#f59e0b' },
          itemStyle: { color: '#f59e0b' },
          data: tr.map((t) => t.electronicShare),
        },
      ],
    };
  }, [provData, textColor, mutedColor, gridLine, tooltipStyle]);

  const reasonsOption = useMemo(() => {
    const rs = (provData?.failureReasons || []).slice(0, 8).reverse();
    return {
      tooltip: {
        trigger: 'axis',
        axisPointer: { type: 'shadow' },
        ...tooltipStyle,
        formatter: (params: Array<{ name: string; value: number; data: { valMT: number } }>) => {
          const p = params[0];
          if (!p) return '';
          return `<strong>${p.name}</strong><br/>Ocorrências: <b>${formatNumber(p.value)}</b><br/>Valor Não Pago: <b>${formatMT(p.data.valMT)}</b>`;
        },
      },
      grid: { left: 165, right: 24, top: 14, bottom: 20 },
      xAxis: {
        type: 'value',
        splitNumber: 4,
        axisLabel: {
          color: mutedColor,
          fontSize: 10,
          formatter: (v: number) => (v >= 1000 ? `${(v / 1000).toFixed(0)}k` : `${v}`),
        },
        splitLine: { lineStyle: { color: gridLine } },
      },
      yAxis: {
        type: 'category',
        data: rs.map((r) => r.reason),
        axisLabel: { color: textColor, fontSize: 11, width: 155, overflow: 'truncate' },
      },
      series: [
        {
          type: 'bar',
          barMaxWidth: 20,
          itemStyle: { color: '#f43f5e', borderRadius: [0, 5, 5, 0] },
          data: rs.map((r) => ({ value: r.count, valMT: r.value })),
        },
      ],
    };
  }, [provData, textColor, mutedColor, gridLine, tooltipStyle]);

  // Gráfico Invertido (Barras Horizontais) de Divisão por Provedor (Valor Pago)
  const providerBarOption = useMemo(() => {
    const psps = [...(provData?.providers || [])]
      .filter((p) => p.paid > 0 || p.programmed > 0)
      .sort((a, b) => b.paid - a.paid)
      .slice(0, 8);
    return {
      tooltip: {
        trigger: 'axis',
        axisPointer: { type: 'shadow' },
        ...tooltipStyle,
        formatter: (params: Array<{ name: string; value: number; data: { isElec: boolean; paidHH: number; maps: number } }>) => {
          const p = params[0];
          if (!p) return '';
          return `<strong>${p.name}</strong><br/>Valor Pago: <b style="color:#10b981">${formatMT(p.value)}</b><br/>Agregados Pagos: <b>${formatNumber(p.data.paidHH)}</b> · Mapas: <b>${formatNumber(p.data.maps)}</b>`;
        },
      },
      grid: { left: 12, right: 135, top: 10, bottom: 22, containLabel: true },
      xAxis: {
        type: 'value',
        splitNumber: 4,
        axisLabel: {
          color: mutedColor,
          fontSize: 10,
          formatter: (v: number) =>
            v >= 1e9 ? `${(v / 1e9).toFixed(1)}B` : v >= 1e6 ? `${(v / 1e6).toFixed(0)}M` : `${(v / 1e3).toFixed(0)}k`,
        },
        splitLine: { lineStyle: { color: gridLine } },
      },
      yAxis: {
        type: 'category',
        inverse: true,
        data: psps.map((p) => p.name),
        axisLabel: { color: textColor, fontSize: 11.5, fontWeight: 600, width: 170, overflow: 'truncate' },
      },
      series: [
        {
          name: 'Valor Pago (MT)',
          type: 'bar',
          barMaxWidth: 26,
          label: {
            show: true,
            position: 'right',
            color: textColor,
            fontSize: 11,
            fontWeight: 700,
            formatter: (p: { value: number }) => formatMT(p.value),
          },
          data: psps.map((p) => ({
            value: p.paid,
            pspId: p.id,
            isElec: p.isElectronic,
            paidHH: p.paidHouseholds,
            maps: p.maps,
            itemStyle: {
              color: p.isElectronic ? '#0ea5e9' : '#10b981',
              borderRadius: [0, 6, 6, 0],
            },
          })),
        },
      ],
    };
  }, [provData, textColor, mutedColor, gridLine, tooltipStyle]);

  return (
    <div className="space-y-3">
      {/* Selector Limpo entre Tramitação & Provedores */}
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => setSubTab('tramitacao')}
          className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-semibold transition ${
            subTab === 'tramitacao'
              ? 'bg-emerald-600 text-white shadow-sm shadow-emerald-600/30'
              : darkMode
                ? 'bg-[#0d1526] border border-slate-800 text-slate-300 hover:bg-slate-800'
                : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-50'
          }`}
        >
          <GitBranch className="h-3.5 w-3.5" />
          Tramitação, Fundos & Pendentes
        </button>

        <button
          type="button"
          onClick={() => setSubTab('provedores')}
          className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-semibold transition ${
            subTab === 'provedores'
              ? 'bg-emerald-600 text-white shadow-sm shadow-emerald-600/30'
              : darkMode
                ? 'bg-[#0d1526] border border-slate-800 text-slate-300 hover:bg-slate-800'
                : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-50'
          }`}
        >
          <Smartphone className="h-3.5 w-3.5" />
          Transferência Electrónica vs Numerário & Provedores
        </button>
      </div>

      {/* SEPARADOR 1: TRAMITAÇÃO, FUNDOS & PENDENTES */}
      {subTab === 'tramitacao' && (
        <div className="space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3">
            <KpiCard
              label="Prazo: Criação → Requisição"
              value={`${opsData?.sla.avgDaysToFundReq ?? 0} dias`}
              subvalue="Tempo médio para requisitar fundos"
              accent="blue"
              icon={<Clock className="h-4 w-4" />}
              darkMode={darkMode}
              loading={loading}
            />
            <KpiCard
              label="Prazo: Autorização"
              value={`${opsData?.sla.avgDaysToAuth ?? 0} dias`}
              subvalue="Tempo médio até autorização de pagamento"
              accent="violet"
              icon={<ShieldCheck className="h-4 w-4" />}
              darkMode={darkMode}
              loading={loading}
            />
            <KpiCard
              label="Prazo até Reconciliação"
              value={`${opsData?.sla.avgDaysToReconcile ?? 0} dias`}
              subvalue="Tempo médio de fecho do mapa"
              accent="emerald"
              icon={<FileCheck2 className="h-4 w-4" />}
              darkMode={darkMode}
              loading={loading}
            />
            <KpiCard
              label="Mapas Abertos >30 Dias"
              value={formatNumber(opsData?.sla.stalledOver30Days)}
              subvalue={`Valor pendente: ${formatMT(opsData?.sla.stalledValueOver30Days)}`}
              accent="rose"
              icon={<AlertTriangle className="h-4 w-4" />}
              darkMode={darkMode}
              loading={loading}
            />
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            <EChartBox
              className="lg:col-span-6"
              title="Etapas de Tramitação"
              subtitle="Da criação até à reconciliação concluída"
              option={pipelineOption}
              height={305}
              darkMode={darkMode}
              loading={loading}
              empty={!loading && (opsData?.pipeline.length || 0) === 0}
            />

            <EChartBox
              className="lg:col-span-3"
              title="Fundos Libertados"
              subtitle="Percentagem disponibilizada"
              option={availOption}
              height={305}
              darkMode={darkMode}
              loading={loading}
              empty={!loading && (opsData?.fundAvailability.length || 0) === 0}
            />

            <EChartBox
              className="lg:col-span-3"
              title="Conformidade"
              subtitle="Situação das reconciliações"
              option={complianceOption}
              height={305}
              darkMode={darkMode}
              loading={loading}
              empty={!loading && (opsData?.paymentCompliance.length || 0) === 0}
            />
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div
              className={`bi-card rounded-2xl border p-5 ${
                darkMode ? 'bg-[#0d1526]/95 border-slate-800/90' : 'bg-white border-slate-200/80 shadow-sm'
              }`}
            >
              <h3 className="text-sm font-semibold mb-3 flex items-center gap-2">
                <CheckCircle2 className="h-4 w-4 text-emerald-500" />
                Pagamentos Normais vs Antecipados
              </h3>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className={darkMode ? 'bg-slate-900/70 text-slate-400' : 'bg-slate-50 text-slate-500'}>
                    <tr>
                      <th className="px-3 py-2">Categoria</th>
                      <th className="px-3 py-2">Autorização</th>
                      <th className="px-3 py-2 text-right">Mapas</th>
                      <th className="px-3 py-2 text-right">Previsto</th>
                      <th className="px-3 py-2 text-right">Pago</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200/60 dark:divide-slate-800/70">
                    {(opsData?.advancePayments || []).map((a, i) => (
                      <tr key={i}>
                        <td className="px-3 py-2 font-semibold">{a.category}</td>
                        <td className="px-3 py-2 text-slate-400">{a.authStatus}</td>
                        <td className="px-3 py-2 font-mono-num text-right">{formatNumber(a.maps)}</td>
                        <td className="px-3 py-2 font-mono-num text-right whitespace-nowrap">{formatMT(a.programmed)}</td>
                        <td className="px-3 py-2 font-mono-num text-right text-emerald-500 font-semibold whitespace-nowrap">
                          {formatMT(a.paid)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            <div
              className={`bi-card rounded-2xl border p-5 ${
                darkMode ? 'bg-[#0d1526]/95 border-slate-800/90' : 'bg-white border-slate-200/80 shadow-sm'
              }`}
            >
              <h3 className="text-sm font-semibold mb-3 flex items-center gap-2">
                <ShieldCheck className="h-4 w-4 text-sky-500" />
                Conformidade de Fundos Requisitados
              </h3>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className={darkMode ? 'bg-slate-900/70 text-slate-400' : 'bg-slate-50 text-slate-500'}>
                    <tr>
                      <th className="px-3 py-2">Requisição</th>
                      <th className="px-3 py-2">Disponibilização</th>
                      <th className="px-3 py-2 text-right">Mapas</th>
                      <th className="px-3 py-2 text-right">Valor (MT)</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200/60 dark:divide-slate-800/70">
                    {(opsData?.fundCompliance || []).map((f, i) => (
                      <tr key={i}>
                        <td className="px-3 py-2 font-semibold">{f.reqStatus}</td>
                        <td className="px-3 py-2">{f.availStatus}</td>
                        <td className="px-3 py-2 font-mono-num text-right">{formatNumber(f.count)}</td>
                        <td className="px-3 py-2 font-mono-num text-right font-semibold whitespace-nowrap">{formatMT(f.value)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>

          <div
            className={`bi-card rounded-2xl border overflow-hidden ${
              darkMode ? 'bg-[#0d1526]/95 border-slate-800/90' : 'bg-white border-slate-200/80 shadow-sm'
            }`}
          >
            <div className="border-b px-5 py-3.5 border-slate-200/80 dark:border-slate-800">
              <h3 className="text-sm sm:text-[15px] font-semibold flex items-center gap-2">
                <AlertTriangle className="h-4 w-4 text-amber-500" />
                Mapas Pendentes de Reconciliação com Maior Valor
              </h3>
              <p className="text-xs text-slate-400">Clique num mapa para consultar os seus beneficiários</p>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className={darkMode ? 'bg-slate-900/70 text-slate-400' : 'bg-slate-50 text-slate-500'}>
                  <tr>
                    <th className="px-3 py-3 font-semibold w-[185px] max-w-[195px]">Código do Mapa</th>
                    <th className="px-3 py-3 font-semibold">Delegação / Província</th>
                    <th className="px-3 py-3 font-semibold">Programa</th>
                    <th className="px-3 py-3 font-semibold">Estado</th>
                    <th className="px-3 py-3 font-semibold text-right">Agregados</th>
                    <th className="px-3 py-3 font-semibold text-right">Valor em Aberto</th>
                    <th className="px-3 py-3 font-semibold text-right">Criado em</th>
                    <th className="px-3 py-3 font-semibold text-right">Dias</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200/60 dark:divide-slate-800/70">
                  {(opsData?.bottlenecks || []).map((b) => (
                    <tr
                      key={b.id}
                      onClick={() => onOpenMap(b.id)}
                      className={`cursor-pointer transition ${darkMode ? 'hover:bg-slate-800/50' : 'hover:bg-slate-50'}`}
                    >
                      <td className="px-3 py-2.5 w-[185px] max-w-[195px] align-top">
                        <div className="font-mono-num text-[11px] font-semibold text-emerald-500 leading-snug flex items-start gap-1">
                          <span className="break-all">{b.code}</span>
                          <ExternalLink className="h-3 w-3 opacity-60 shrink-0 mt-0.5" />
                        </div>
                      </td>
                      <td className="px-3 py-2.5 align-top">
                        <div className="font-medium">{b.delegation}</div>
                        <div className="text-[10px] text-slate-400">{b.province}</div>
                      </td>
                      <td className="px-3 py-2.5 font-semibold align-top">{b.program}</td>
                      <td className="px-3 py-2.5 align-top"><MapStatusBadge status={b.status} label={b.statusLabel} /></td>
                      <td className="px-3 py-2.5 font-mono-num text-right align-top whitespace-nowrap">{formatNumber(b.households)}</td>
                      <td className="px-3 py-2.5 font-mono-num text-right font-bold align-top whitespace-nowrap">{formatMT(b.totalCash)}</td>
                      <td className="px-3 py-2.5 font-mono-num text-right text-slate-400 align-top whitespace-nowrap">{formatDate(b.creationDate)}</td>
                      <td className="px-3 py-2.5 font-mono-num text-right align-top whitespace-nowrap">
                        <span
                          className={`inline-flex rounded-full px-2 py-0.5 text-[11px] font-bold ${
                            b.daysOpen > 60
                              ? 'bg-rose-500/15 text-rose-500'
                              : b.daysOpen > 30
                                ? 'bg-amber-500/15 text-amber-500'
                                : 'bg-slate-500/15 text-slate-400'
                          }`}
                        >
                          {b.daysOpen} dias
                        </span>
                      </td>
                    </tr>
                  ))}
                  {!loading && (opsData?.bottlenecks.length || 0) === 0 && (
                    <tr>
                      <td colSpan={8} className="px-4 py-8 text-center text-emerald-500 font-medium">
                        Todos os mapas deste filtro estão reconciliados.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* SEPARADOR 2: TRANSFERÊNCIA ELECTRÓNICA VS NUMERÁRIO & PROVEDORES */}
      {subTab === 'provedores' && (
        <div className="space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <KpiCard
              label="Provedores de Pagamento"
              value={formatNumber(pspSummary.totalPsps)}
              subvalue={`${pspSummary.electronicPsps} operadoras de transferência electrónica activas`}
              accent="blue"
              icon={<Building className="h-4 w-4" />}
              darkMode={darkMode}
              loading={loading}
            />
            <KpiCard
              label="Total Pago Via Transferência Electrónica"
              value={formatMT(pspSummary.elecVal)}
              subvalue={`Peso no total pago: ${formatPct(pspSummary.elecShare)}`}
              progress={pspSummary.elecShare}
              accent="emerald"
              icon={<Smartphone className="h-4 w-4" />}
              darkMode={darkMode}
              loading={loading}
            />
            <KpiCard
              label="Taxa de Sucesso Electrónico"
              value={formatPct(pspSummary.elecSuccess)}
              subvalue="Beneficiários pagos com sucesso via operadoras"
              progress={pspSummary.elecSuccess}
              accent="cyan"
              icon={<Zap className="h-4 w-4" />}
              darkMode={darkMode}
              loading={loading}
            />
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            <EChartBox
              className="lg:col-span-6"
              title="Por Provedor de Pagamento"
              subtitle="Clique num provedor para filtrar"
              option={providerBarOption}
              height={310}
              darkMode={darkMode}
              loading={loading}
              empty={!loading && (provData?.providers.length || 0) === 0}
              onChartClick={(p) => {
                const d = p.data as { pspId?: number } | undefined;
                if (d?.pspId && d.pspId > 0) {
                  onFilterChange({ pspId: filters.pspId === d.pspId ? null : d.pspId });
                }
              }}
            />

            <EChartBox
              className="lg:col-span-6"
              title="Numerário vs Electrónica"
              subtitle="Comparação anual do valor pago"
              option={trendOption}
              height={310}
              darkMode={darkMode}
              loading={loading}
              empty={!loading && (provData?.channelTrend.length || 0) === 0}
            />
          </div>

          <EChartBox
            title="Motivos de Não Pagamento"
            subtitle="Observações nos pagamentos não efectuados"
            option={reasonsOption}
            height={285}
            darkMode={darkMode}
            loading={loading}
            empty={!loading && (provData?.failureReasons.length || 0) === 0}
          />

          <div
            className={`bi-card rounded-2xl border overflow-hidden ${
              darkMode ? 'bg-[#0d1526]/95 border-slate-800/90' : 'bg-white border-slate-200/80 shadow-sm'
            }`}
          >
            <div className="border-b px-5 py-3.5 border-slate-200/80 dark:border-slate-800">
              <h3 className="text-sm sm:text-[15px] font-semibold">
                Desempenho por Provedor de Pagamento (Clique para filtrar)
              </h3>
            </div>
            <div className="overflow-x-auto max-h-[360px] overflow-y-auto">
              <table className="w-full text-left text-xs">
                <thead className={`sticky top-0 z-10 ${darkMode ? 'bg-slate-900 text-slate-400' : 'bg-slate-50 text-slate-500'}`}>
                  <tr>
                    <th className="px-4 py-3 font-semibold">Provedor</th>
                    <th className="px-4 py-3 font-semibold">Tipo</th>
                    <th className="px-4 py-3 font-semibold text-right">Mapas</th>
                    <th className="px-4 py-3 font-semibold text-right">Pagos</th>
                    <th className="px-4 py-3 font-semibold text-right">Não Pagos</th>
                    <th className="px-4 py-3 font-semibold text-right">Valor Pago</th>
                    <th className="px-4 py-3 font-semibold text-right">Previsto</th>
                    <th className="px-4 py-3 font-semibold">Taxa Pago</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200/60 dark:divide-slate-800/70">
                  {(provData?.providers || []).map((p) => (
                    <tr
                      key={`${p.id}-${p.name}`}
                      onClick={() => p.id > 0 && onFilterChange({ pspId: filters.pspId === p.id ? null : p.id })}
                      className={`transition ${p.id > 0 ? 'cursor-pointer' : ''} ${
                        filters.pspId === p.id
                          ? 'bg-emerald-500/15'
                          : darkMode
                            ? 'hover:bg-slate-800/40'
                            : 'hover:bg-slate-50'
                      }`}
                    >
                      <td className="px-4 py-2.5 font-semibold flex items-center gap-2">
                        {p.isElectronic && (
                          <span className="inline-flex rounded-md bg-emerald-500/15 px-1.5 py-0.5 text-[10px] font-bold text-emerald-500">
                            ELECTRÓNICO
                          </span>
                        )}
                        {p.name}
                      </td>
                      <td className="px-4 py-2.5 text-slate-400">{p.isElectronic ? 'Electrónico' : 'Numerário (Manual)'}</td>
                      <td className="px-4 py-2.5 font-mono-num text-right">{formatNumber(p.maps)}</td>
                      <td className="px-4 py-2.5 font-mono-num text-right text-emerald-500">{formatNumber(p.paidHouseholds)}</td>
                      <td className="px-4 py-2.5 font-mono-num text-right text-rose-500">{formatNumber(p.unpaidHouseholds)}</td>
                      <td className="px-4 py-2.5 font-mono-num text-right font-semibold text-emerald-500 whitespace-nowrap">{formatMT(p.paid)}</td>
                      <td className="px-4 py-2.5 font-mono-num text-right whitespace-nowrap">{formatMT(p.programmed)}</td>
                      <td className="px-4 py-2.5"><ExecutionBar rate={p.executionRate} darkMode={darkMode} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div
            className={`bi-card rounded-2xl border overflow-hidden ${
              darkMode ? 'bg-[#0d1526]/95 border-slate-800/90' : 'bg-white border-slate-200/80 shadow-sm'
            }`}
          >
            <div className="border-b px-5 py-3.5 border-slate-200/80 dark:border-slate-800">
              <h3 className="text-sm sm:text-[15px] font-semibold">
                Principais Postos de Pagamento Mais Activos
              </h3>
            </div>
            <div className="overflow-x-auto max-h-[340px] overflow-y-auto">
              <table className="w-full text-left text-xs">
                <thead className={`sticky top-0 z-10 ${darkMode ? 'bg-slate-900 text-slate-400' : 'bg-slate-50 text-slate-500'}`}>
                  <tr>
                    <th className="px-4 py-3 font-semibold">Código</th>
                    <th className="px-4 py-3 font-semibold">Posto de Pagamento</th>
                    <th className="px-4 py-3 font-semibold">Delegação / Província</th>
                    <th className="px-4 py-3 font-semibold text-right">Mapas</th>
                    <th className="px-4 py-3 font-semibold text-right">Agregados</th>
                    <th className="px-4 py-3 font-semibold text-right">Valor Pago</th>
                    <th className="px-4 py-3 font-semibold text-right">Previsto</th>
                    <th className="px-4 py-3 font-semibold">Taxa Pago</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200/60 dark:divide-slate-800/70">
                  {(provData?.stations || []).map((s) => (
                    <tr key={s.id} className={darkMode ? 'hover:bg-slate-800/40' : 'hover:bg-slate-50'}>
                      <td className="px-4 py-2 font-mono-num text-slate-400">{s.code}</td>
                      <td className="px-4 py-2 font-semibold">{s.name}</td>
                      <td className="px-4 py-2 text-slate-400">{s.delegation} · {s.province}</td>
                      <td className="px-4 py-2 font-mono-num text-right">{formatNumber(s.maps)}</td>
                      <td className="px-4 py-2 font-mono-num text-right">{formatNumber(s.households)}</td>
                      <td className="px-4 py-2 font-mono-num text-right text-emerald-500 font-semibold whitespace-nowrap">{formatMT(s.paid)}</td>
                      <td className="px-4 py-2 font-mono-num text-right whitespace-nowrap">{formatMT(s.programmed)}</td>
                      <td className="px-4 py-2"><ExecutionBar rate={s.executionRate} darkMode={darkMode} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
