import React, { useMemo } from 'react';
import { Award, Layers, Users } from 'lucide-react';
import { FilterState, ProgramsData } from '../types';
import { formatMT, formatNumber, formatPct } from '../api';
import { KpiCard } from '../components/KpiCard';
import { EChartBox } from '../components/EChartBox';
import { ExecutionBar } from '../components/StatusBadge';

interface ProgramsPageProps {
  data: ProgramsData | null;
  loading: boolean;
  darkMode: boolean;
  filters: FilterState;
  onFilterChange: (patch: Partial<FilterState>) => void;
}

export const ProgramsPage: React.FC<ProgramsPageProps> = ({
  data,
  loading,
  darkMode,
  filters,
  onFilterChange,
}) => {
  const textColor = darkMode ? '#cbd5e1' : '#334155';
  const mutedColor = darkMode ? '#64748b' : '#94a3b8';
  const gridLine = darkMode ? 'rgba(148,163,184,0.12)' : 'rgba(148,163,184,0.22)';
  const tooltipStyle = {
    backgroundColor: darkMode ? '#0f172a' : '#ffffff',
    borderColor: darkMode ? '#334155' : '#e2e8f0',
    textStyle: { color: darkMode ? '#f1f5f9' : '#0f172a', fontSize: 12 },
  };

  const totals = useMemo(() => {
    const progs = data?.programs || [];
    const budget = progs.reduce((a, b) => a + b.budget, 0);
    const programmed = progs.reduce((a, b) => a + b.programmed, 0);
    const paid = progs.reduce((a, b) => a + b.paid, 0);
    const activeProgs = progs.length;
    const tgs = data?.targetGroups || [];
    const included = tgs.reduce((a, b) => a + b.includedBeneficiaries, 0);
    const excluded = tgs.reduce((a, b) => a + b.excludedBeneficiaries, 0);
    return {
      budget,
      programmed,
      paid,
      activeProgs,
      budgetExec: budget > 0 ? (paid / budget) * 100 : 0,
      included,
      excluded,
    };
  }, [data]);

  // 1. Orçamento vs Programado vs Pago por Programa
  const budgetOption = useMemo(() => {
    const progs = (data?.programs || []).filter((p) => p.budget > 0 || p.programmed > 0).slice(0, 10);
    return {
      tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' }, ...tooltipStyle },
      legend: { top: 0, textStyle: { color: textColor, fontSize: 11 } },
      grid: { left: 58, right: 20, top: 48, bottom: 68 },
      xAxis: {
        type: 'category',
        data: progs.map((p) => p.acronym),
        axisLabel: { color: textColor, fontSize: 10, rotate: 24, interval: 0 },
        axisLine: { lineStyle: { color: gridLine } },
      },
      yAxis: {
        type: 'value',
        axisLabel: {
          color: mutedColor,
          fontSize: 10,
          formatter: (v: number) => (v >= 1e9 ? `${(v / 1e9).toFixed(1)}B` : `${(v / 1e6).toFixed(0)}M`),
        },
        splitLine: { lineStyle: { color: gridLine } },
      },
      series: [
        {
          name: 'Previsto nos Mapas (MT)',
          type: 'bar',
          barMaxWidth: 16,
          itemStyle: { color: '#0ea5e9', borderRadius: [4, 4, 0, 0] },
          data: progs.map((p) => Math.round(p.programmed)),
        },
        {
          name: 'Pago (MT)',
          type: 'bar',
          barMaxWidth: 16,
          itemStyle: { color: '#10b981', borderRadius: [4, 4, 0, 0] },
          data: progs.map((p) => Math.round(p.paid)),
        },
        {
          name: 'Não Pago (MT)',
          type: 'bar',
          barMaxWidth: 16,
          itemStyle: { color: '#f43f5e', borderRadius: [4, 4, 0, 0] },
          data: progs.map((p) => Math.round(p.notPaid)),
        },
      ],
    };
  }, [data, textColor, mutedColor, gridLine, tooltipStyle]);

  // 2. Fluxo Financeiro: Programa -> Tipo de Pagamento -> Estado
  const flowOption = useMemo(() => {
    const sk = data?.sankey;
    return {
      tooltip: {
        trigger: 'item',
        ...tooltipStyle,
        formatter: (p: { dataType: string; name: string; value: number }) =>
          p.dataType === 'edge'
            ? `${p.name}<br/>Valor: <strong style="color:#10b981">${formatMT(p.value)}</strong>`
            : `<strong>${p.name}</strong><br/>Total: <b>${formatMT(p.value)}</b>`,
      },
      series: [
        {
          type: 'sankey',
          emphasis: { focus: 'adjacency' },
          left: 10,
          right: 135,
          top: 10,
          bottom: 10,
          nodeGap: 10,
          nodeWidth: 16,
          label: { color: textColor, fontSize: 11, fontWeight: 500 },
          lineStyle: { color: 'gradient', curveness: 0.5, opacity: 0.35 },
          data: sk?.nodes || [],
          links: sk?.links || [],
        },
      ],
    };
  }, [data, textColor, tooltipStyle]);

  // 3. Grupos-Alvo por Género
  const targetGenderOption = useMemo(() => {
    const tgs = (data?.targetGroups || []).slice(0, 10).reverse();
    return {
      tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' }, ...tooltipStyle },
      legend: { top: 0, textStyle: { color: textColor, fontSize: 11 } },
      grid: { left: 165, right: 24, top: 34, bottom: 20 },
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
        data: tgs.map((t) => `${t.description} (${t.program})`),
        axisLabel: { color: textColor, fontSize: 10, width: 155, overflow: 'truncate' },
      },
      series: [
        {
          name: 'Mulheres',
          type: 'bar',
          stack: 'gender',
          barMaxWidth: 18,
          itemStyle: { color: '#ec4899' },
          data: tgs.map((t) => t.women),
        },
        {
          name: 'Homens',
          type: 'bar',
          stack: 'gender',
          barMaxWidth: 18,
          itemStyle: { color: '#0ea5e9', borderRadius: [0, 4, 4, 0] },
          data: tgs.map((t) => t.men),
        },
      ],
    };
  }, [data, textColor, mutedColor, gridLine, tooltipStyle]);

  return (
    <div className="space-y-3">
      {/* Cartões de Resumo — Ordem: Valor Previsto -> Total Pago -> Beneficiários */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
        <KpiCard
          label="Valor Previsto nos Mapas"
          value={formatMT(totals.programmed)}
          subvalue={`Orçamento registado: ${formatMT(totals.budget)}`}
          accent="blue"
          icon={<Layers className="h-4 w-4" />}
          darkMode={darkMode}
          loading={loading}
        />
        <KpiCard
          label="Total Pago nos Programas"
          value={formatMT(totals.paid)}
          subvalue={`${formatNumber(totals.activeProgs)} programas sociais com pagamentos activos`}
          progress={totals.programmed > 0 ? (totals.paid / totals.programmed) * 100 : 0}
          accent="emerald"
          icon={<Award className="h-4 w-4" />}
          darkMode={darkMode}
          loading={loading}
        />
        <KpiCard
          label="Beneficiários Incluídos vs Excluídos"
          value={`+${formatNumber(totals.included)} incluídos`}
          subvalue={`${formatNumber(totals.excluded)} excluídos no período seleccionado`}
          accent="amber"
          icon={<Users className="h-4 w-4" />}
          darkMode={darkMode}
          loading={loading}
        />
      </div>

      {/* Pago vs Não Pago vs Previsto + Fluxo de Pagamentos */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <EChartBox
          className="lg:col-span-6"
          title="Por Programa Social"
          subtitle="Pago, não pago e previsto em cada programa"
          option={budgetOption}
          height={325}
          darkMode={darkMode}
          loading={loading}
          empty={!loading && (data?.programs.length || 0) === 0}
        />

        <EChartBox
          className="lg:col-span-6"
          title="Fluxo: Programa → Modalidade → Estado"
          subtitle="Distribuição dos valores pagos entre Numerário, Transferência Electrónica e estado"
          option={flowOption}
          height={325}
          darkMode={darkMode}
          loading={loading}
          empty={!loading && (data?.sankey.links.length || 0) === 0}
        />
      </div>

      {/* Grupos-Alvo + Fontes de Financiamento */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <EChartBox
          className="lg:col-span-8"
          title="Grupos-Alvo por Género"
          subtitle="Mulheres vs Homens por grupo vulnerável"
          option={targetGenderOption}
          height={310}
          darkMode={darkMode}
          loading={loading}
          empty={!loading && (data?.targetGroups.length || 0) === 0}
        />

        <div
          className={`bi-card lg:col-span-4 rounded-2xl border p-5 flex flex-col ${
            darkMode ? 'bg-[#0d1526]/95 border-slate-800/90' : 'bg-white border-slate-200/80 shadow-sm'
          }`}
        >
          <h3 className="text-sm font-semibold">Fontes de Financiamento</h3>
          <p className="text-xs text-slate-400 mb-4">Orçamento do Estado e Parceiros de Cooperação</p>
          <div className="space-y-3 flex-1 overflow-y-auto">
            {(data?.fundSources || []).map((fs) => (
              <div
                key={fs.name}
                className={`rounded-xl border p-3 ${darkMode ? 'border-slate-800 bg-slate-900/60' : 'border-slate-200 bg-slate-50'}`}
              >
                <div className="flex items-center justify-between gap-2 text-xs font-semibold">
                  <span>{fs.name}</span>
                  <span className="font-mono-num text-emerald-500 whitespace-nowrap">{formatMT(fs.programmed)}</span>
                </div>
                <div className="mt-1 flex items-center justify-between gap-2 text-[11px] text-slate-400">
                  <span>{formatNumber(fs.maps)} mapas</span>
                  <span className="whitespace-nowrap">Pago: {formatMT(fs.paid)}</span>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Tabela Completa de Programas Sociais */}
      <div
        className={`bi-card rounded-2xl border overflow-hidden ${
          darkMode ? 'bg-[#0d1526]/95 border-slate-800/90' : 'bg-white border-slate-200/80 shadow-sm'
        }`}
      >
        <div className="border-b px-5 py-3.5 border-slate-200/80 dark:border-slate-800">
          <h3 className="text-sm sm:text-[15px] font-semibold">
            Resumo Completo por Programa Social (Clique para filtrar)
          </h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className={darkMode ? 'bg-slate-900/70 text-slate-400' : 'bg-slate-50 text-slate-500'}>
              <tr>
                <th className="px-4 py-3 font-semibold">Programa Social</th>
                <th className="px-4 py-3 font-semibold text-right">Mapas</th>
                <th className="px-4 py-3 font-semibold text-right">Previsto</th>
                <th className="px-4 py-3 font-semibold text-right">Valor Pago</th>
                <th className="px-4 py-3 font-semibold text-right">Não Pago</th>
                <th className="px-4 py-3 font-semibold">Taxa Pago</th>
                <th className="px-4 py-3 font-semibold text-right">Agregados Pagos</th>
                <th className="px-4 py-3 font-semibold text-right">Valor Médio</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200/60 dark:divide-slate-800/70">
              {(data?.programs || []).map((p) => (
                <tr
                  key={p.id}
                  onClick={() => onFilterChange({ programId: filters.programId === p.id ? null : p.id })}
                  className={`cursor-pointer transition ${
                    filters.programId === p.id
                      ? 'bg-emerald-500/15'
                      : darkMode
                        ? 'hover:bg-slate-800/40'
                        : 'hover:bg-slate-50'
                  }`}
                >
                  <td className="px-4 py-2.5">
                    <div className="font-semibold">{p.acronym}</div>
                    <div className="text-[10px] text-slate-400 truncate max-w-[260px]">{p.description}</div>
                  </td>
                  <td className="px-4 py-2.5 font-mono-num text-right">{formatNumber(p.maps)}</td>
                  <td className="px-4 py-2.5 font-mono-num text-right whitespace-nowrap">{formatMT(p.programmed)}</td>
                  <td className="px-4 py-2.5 font-mono-num text-right font-semibold text-emerald-500 whitespace-nowrap">
                    {formatMT(p.paid)}
                  </td>
                  <td className="px-4 py-2.5 font-mono-num text-right text-rose-500 whitespace-nowrap">
                    {formatMT(p.notPaid)}
                  </td>
                  <td className="px-4 py-2.5"><ExecutionBar rate={p.executionRate} darkMode={darkMode} /></td>
                  <td className="px-4 py-2.5 font-mono-num text-right">
                    {formatNumber(p.paidHouseholds)}{' '}
                    <span className="text-[10px] text-slate-400">({formatPct(p.coverageRate)})</span>
                  </td>
                  <td className="px-4 py-2.5 font-mono-num text-right">{formatMT(p.avgTicket)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
