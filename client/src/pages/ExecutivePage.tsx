import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  Banknote,
  CheckCircle2,
  HeartHandshake,
  Smartphone,
  TrendingUp,
  Users,
  Wallet,
} from 'lucide-react';
import { ExecutiveData, FilterState, PageId } from '../types';
import { formatMT, formatNumber, formatPct } from '../api';
import { KpiCard } from '../components/KpiCard';
import { EChartBox } from '../components/EChartBox';
import { ExecutionBar } from '../components/StatusBadge';

interface ExecutivePageProps {
  data: ExecutiveData | null;
  loading: boolean;
  darkMode: boolean;
  filters: FilterState;
  onFilterChange: (patch: Partial<FilterState>) => void;
  onNavigate: (page: PageId) => void;
}

export const ExecutivePage: React.FC<ExecutivePageProps> = ({
  data,
  loading,
  darkMode,
  filters,
  onFilterChange,
  onNavigate,
}) => {
  const [mapMetric, setMapMetric] = useState<'programmed' | 'paid' | 'notPaid' | 'households'>('programmed');
  const [progChartMode, setProgChartMode] = useState<'bar' | 'areas'>('bar');
  const [provScope, setProvScope] = useState<'all' | 'electronic'>('all');

  const textColor = darkMode ? '#cbd5e1' : '#334155';
  const mutedColor = darkMode ? '#64748b' : '#94a3b8';
  const gridLine = darkMode ? 'rgba(148,163,184,0.12)' : 'rgba(148,163,184,0.22)';
  const tooltipStyle = {
    backgroundColor: darkMode ? '#0f172a' : '#ffffff',
    borderColor: darkMode ? '#334155' : '#e2e8f0',
    textStyle: { color: darkMode ? '#f1f5f9' : '#0f172a', fontSize: 12 },
  };

  const kpis = data?.kpis;
  const electronicPaid = kpis?.electronicPaid ?? 0;
  const manualPaid = kpis?.manualPaid ?? 0;
  const electronicPctPaid =
    (kpis?.totalPaid || 0) > 0 ? Math.round((electronicPaid / (kpis?.totalPaid || 1)) * 1000) / 10 : 0;
  const manualPctPaid = Math.max(0, Math.round((100 - electronicPctPaid) * 10) / 10);

  // 1. Mapa de Pagamentos de Moçambique (Foco: Pago, Não Pago, Beneficiários Pagos)
  const mozMapOption = useMemo(() => {
    const provinces = data?.provinces || [];
    const seriesData = provinces.map((p) => ({
      name: p.province,
      value:
        mapMetric === 'programmed'
          ? p.programmed
          : mapMetric === 'paid'
            ? p.paid
            : mapMetric === 'notPaid'
              ? p.notPaid
              : p.paidHouseholds,
      programmed: p.programmed,
      paid: p.paid,
      notPaid: p.notPaid,
      executionRate: p.executionRate,
      households: p.households,
      paidHouseholds: p.paidHouseholds,
      unpaidHouseholds: p.unpaidHouseholds,
      maps: p.maps,
      reconciliationRate: p.reconciliationRate,
    }));
    const maxVal = Math.max(...seriesData.map((d) => d.value), 1);

    return {
      tooltip: {
        trigger: 'item',
        ...tooltipStyle,
        formatter: (params: Record<string, unknown>) => {
          const d = params.data as Record<string, number | string> | undefined;
          if (!d) return `<strong>${params.name}</strong><br/>Sem pagamentos no período`;
          return `
            <div style="min-width:210px">
              <div style="font-weight:700;font-size:13px;margin-bottom:4px;color:#0ea5e9">${params.name}</div>
              <div>Previsto: <strong>${formatMT(Number(d.programmed))}</strong></div>
              <div>Pago: <strong style="color:#10b981">${formatMT(Number(d.paid))}</strong> (${formatPct(Number(d.executionRate))})</div>
              <div>Não Pago: <strong style="color:#f43f5e">${formatMT(Number(d.notPaid))}</strong></div>
              <div>Beneficiários Pagos: <strong>${formatNumber(Number(d.paidHouseholds))}</strong> · Não Pagos: <strong>${formatNumber(Number(d.unpaidHouseholds))}</strong></div>
              <div style="margin-top:5px;font-size:10px;opacity:0.75">Clique para filtrar esta província</div>
            </div>
          `;
        },
      },
      visualMap: {
        min: 0,
        max: maxVal,
        left: 8,
        bottom: 8,
        itemWidth: 10,
        itemHeight: 80,
        calculable: false,
        text: ['Maior', 'Menor'],
        textStyle: { color: textColor, fontSize: 10 },
        inRange: {
          color:
            mapMetric === 'notPaid'
              ? ['#fef2f2', '#fecdd3', '#fb7185', '#e11d48', '#881337']
              : mapMetric === 'programmed'
                ? darkMode
                  ? ['#0c2238', '#075985', '#0284c7', '#0ea5e9', '#38bdf8']
                  : ['#e0f2fe', '#7dd3fc', '#0ea5e9', '#0369a1', '#0c4a6e']
                : darkMode
                  ? ['#0f2922', '#065f46', '#059669', '#10b981', '#34d399']
                  : ['#d1fae5', '#6ee7b7', '#10b981', '#047857', '#064e3b'],
        },
      },
      series: [
        {
          name: 'Moçambique',
          type: 'map',
          map: 'mozambique',
          roam: true,
          zoom: 1.12,
          selectedMode: 'single',
          label: {
            show: true,
            fontSize: 9.5,
            fontWeight: 600,
            color: darkMode ? '#f8fafc' : '#0f172a',
            textBorderColor: darkMode ? '#0b1120' : '#ffffff',
            textBorderWidth: 2.5,
            formatter: (p: { name: string }) =>
              p.name === 'Cidade de Maputo'
                ? ''
                : p.name === 'Maputo Província'
                  ? 'Maputo'
                  : p.name === 'Cabo Delgado'
                    ? 'C. Delgado'
                    : p.name,
          },
          labelLayout: { hideOverlap: true },
          itemStyle: {
            borderColor: darkMode ? '#0f172a' : '#ffffff',
            borderWidth: 1.2,
            areaColor: darkMode ? '#1e293b' : '#e2e8f0',
          },
          emphasis: {
            label: { show: true, color: '#ffffff', fontWeight: 'bold' },
            itemStyle: { areaColor: '#f59e0b', borderColor: '#ffffff', borderWidth: 1.8 },
          },
          select: {
            label: { show: true, color: '#ffffff', fontWeight: 'bold' },
            itemStyle: { areaColor: '#f59e0b' },
          },
          data: seriesData,
        },
      ],
    };
  }, [data, mapMetric, darkMode, textColor, tooltipStyle]);

  // 2. Evolução Mensal: Pago vs Não Pago + Previsto
  const monthlyOption = useMemo(() => {
    const months = data?.monthly || [];
    return {
      tooltip: {
        trigger: 'axis',
        axisPointer: { type: 'shadow' },
        ...tooltipStyle,
      },
      legend: {
        top: 0,
        textStyle: { color: textColor, fontSize: 11 },
      },
      grid: { left: 58, right: 48, top: 42, bottom: 28 },
      xAxis: {
        type: 'category',
        data: months.map((m) => m.label),
        axisLabel: { color: textColor, fontSize: 11 },
        axisLine: { lineStyle: { color: gridLine } },
      },
      yAxis: [
        {
          type: 'value',
          name: 'Meticais',
          nameTextStyle: { color: mutedColor, fontSize: 10 },
          axisLabel: {
            color: mutedColor,
            fontSize: 10,
            formatter: (v: number) =>
              v >= 1e9 ? `${(v / 1e9).toFixed(1)}B` : v >= 1e6 ? `${(v / 1e6).toFixed(0)}M` : v >= 1e3 ? `${(v / 1e3).toFixed(0)}k` : `${v}`,
          },
          splitLine: { lineStyle: { color: gridLine } },
        },
        {
          type: 'value',
          name: '% Pago',
          min: 0,
          max: 100,
          nameTextStyle: { color: mutedColor, fontSize: 10 },
          axisLabel: { color: mutedColor, fontSize: 10, formatter: '{value}%' },
          splitLine: { show: false },
        },
      ],
      series: [
        {
          name: 'Previsto (MT)',
          type: 'bar',
          barMaxWidth: 16,
          itemStyle: { color: 'rgba(14, 165, 233, 0.5)', borderRadius: [4, 4, 0, 0] },
          data: months.map((m) => Math.round(m.programmed)),
        },
        {
          name: 'Pago (MT)',
          type: 'bar',
          barMaxWidth: 16,
          itemStyle: { color: '#10b981', borderRadius: [4, 4, 0, 0] },
          data: months.map((m) => Math.round(m.paid)),
        },
        {
          name: 'Não Pago (MT)',
          type: 'bar',
          barMaxWidth: 16,
          itemStyle: { color: '#f43f5e', borderRadius: [4, 4, 0, 0] },
          data: months.map((m) => Math.round(m.unpaid)),
        },
        {
          name: '% Pago sobre Previsto',
          type: 'line',
          yAxisIndex: 1,
          smooth: true,
          symbolSize: 7,
          lineStyle: { width: 2.5, color: '#f59e0b' },
          itemStyle: { color: '#f59e0b' },
          data: months.map((m) => m.executionRate),
        },
      ],
    };
  }, [data, textColor, mutedColor, gridLine, tooltipStyle]);

  // 3. Programas Sociais: Pago vs Não Pago (Barras ou Áreas)
  const programsOption = useMemo(() => {
    const progs = (data?.programs || []).slice(0, 10);
    if (progChartMode === 'areas') {
      const palette = ['#059669', '#0ea5e9', '#f59e0b', '#8b5cf6', '#14b8a6', '#ec4899', '#6366f1', '#84cc16', '#f97316', '#06b6d4'];
      return {
        tooltip: {
          ...tooltipStyle,
          formatter: (p: Record<string, unknown>) => {
            const d = p.data as Record<string, unknown> | undefined;
            if (!d) return '';
            return `<strong>${d.name}</strong><br/>Pago: <b style="color:#10b981">${formatMT(Number(d.value))}</b><br/>Não Pago: <b style="color:#f43f5e">${formatMT(Number(d.notPaid))}</b><br/>Previsto: <b>${formatMT(Number(d.programmed))}</b><br/>Mapas: <b>${formatNumber(Number(d.maps))}</b>`;
          },
        },
        series: [
          {
            type: 'treemap',
            roam: false,
            breadcrumb: { show: false },
            label: {
              show: true,
              formatter: (p: { name: string; value: number }) => `${p.name}\n${formatMT(p.value)}`,
              fontSize: 11,
              fontWeight: 600,
            },
            itemStyle: { borderColor: darkMode ? '#0d1526' : '#ffffff', borderWidth: 2, gapWidth: 2 },
            data: progs.map((p, idx) => ({
              name: p.acronym,
              value: Math.max(1, Math.round(p.paid || p.programmed)),
              programId: p.id,
              programmed: p.programmed,
              notPaid: p.notPaid || 0,
              maps: p.maps,
              itemStyle: { color: palette[idx % palette.length] },
            })),
          },
        ],
      };
    }

    const rev = [...progs].reverse();
    return {
      tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' }, ...tooltipStyle },
      legend: { top: 0, textStyle: { color: textColor, fontSize: 11 } },
      grid: { left: 120, right: 24, top: 34, bottom: 20 },
      xAxis: {
        type: 'value',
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
        data: rev.map((p) => p.acronym),
        axisLabel: { color: textColor, fontSize: 11, width: 110, overflow: 'truncate' },
        axisLine: { lineStyle: { color: gridLine } },
      },
      series: [
        {
          name: 'Pago (MT)',
          type: 'bar',
          barMaxWidth: 13,
          itemStyle: { color: '#10b981', borderRadius: [0, 4, 4, 0] },
          data: rev.map((p) => ({ value: Math.round(p.paid), programId: p.id })),
        },
        {
          name: 'Não Pago (MT)',
          type: 'bar',
          barMaxWidth: 13,
          itemStyle: { color: '#f43f5e', borderRadius: [0, 4, 4, 0] },
          data: rev.map((p) => ({ value: Math.round(p.notPaid || 0), programId: p.id })),
        },
      ],
    };
  }, [data, progChartMode, darkMode, textColor, mutedColor, gridLine, tooltipStyle]);

  // 4. Etapas dos Mapas de Pagamento (Funil)
  const funnelOption = useMemo(() => {
    const pipe = data?.pipeline || [];
    const colors = ['#0284c7', '#0ea5e9', '#14b8a6', '#10b981', '#059669', '#047857'];
    return {
      tooltip: {
        trigger: 'item',
        ...tooltipStyle,
        formatter: (p: { name: string; value: number }) =>
          `<strong>${p.name}</strong><br/>Mapas: <b>${formatNumber(p.value)}</b>`,
      },
      series: [
        {
          type: 'funnel',
          left: '8%',
          right: '8%',
          top: 10,
          bottom: 10,
          minSize: '25%',
          maxSize: '96%',
          sort: 'none',
          gap: 4,
          label: {
            show: true,
            position: 'inside',
            color: '#ffffff',
            fontWeight: 600,
            fontSize: 11,
            formatter: (p: { name: string; value: number }) => `${p.name}: ${formatNumber(p.value)}`,
          },
          itemStyle: { borderColor: darkMode ? '#0d1526' : '#ffffff', borderWidth: 2, borderRadius: 6 },
          data: pipe.map((st, idx) => ({
            name: st.stage,
            value: st.count,
            itemStyle: { color: colors[idx % colors.length] },
          })),
        },
      ],
    };
  }, [data, darkMode, tooltipStyle]);

  // 5. Como Foi Pago: Numerário (Manual) vs Transferência Electrónica (PAYMENT_TYPE = 1)
  const channelsOption = useMemo(() => {
    const chans = data?.channels || [];
    return {
      tooltip: {
        trigger: 'item',
        ...tooltipStyle,
        formatter: (p: { name: string; value: number; percent: number }) =>
          `<strong>${p.name}</strong><br/>Valor Pago: <b style="color:#10b981">${formatMT(p.value)}</b> (${p.percent}%)`,
      },
      legend: { bottom: 0, textStyle: { color: textColor, fontSize: 10.5 } },
      series: [
        {
          type: 'pie',
          radius: ['50%', '74%'],
          center: ['50%', '43%'],
          avoidLabelOverlap: true,
          itemStyle: { borderRadius: 6, borderColor: darkMode ? '#0d1526' : '#ffffff', borderWidth: 2 },
          label: { show: false },
          data: chans.map((c) => ({
            name: c.type === 1 ? 'Transferência Electrónica' : 'Numerário (Manual)',
            value: Math.round(c.paid),
            paymentType: c.type,
            itemStyle: { color: c.type === 1 ? '#0ea5e9' : '#10b981' },
          })),
        },
      ],
    };
  }, [data, darkMode, textColor, tooltipStyle]);

  // 6. Beneficiários por Género (Desagregação Exacta Garantida)
  const genderOption = useMemo(() => {
    const g = kpis?.gender;
    return {
      tooltip: {
        trigger: 'item',
        ...tooltipStyle,
        formatter: (p: { name: string; value: number; percent: number }) =>
          `<strong>${p.name}</strong><br/>Beneficiários: <b>${formatNumber(p.value)}</b> (${p.percent}%)`,
      },
      legend: { bottom: 0, textStyle: { color: textColor, fontSize: 10.5 } },
      series: [
        {
          type: 'pie',
          radius: ['50%', '74%'],
          center: ['50%', '43%'],
          itemStyle: { borderRadius: 6, borderColor: darkMode ? '#0d1526' : '#ffffff', borderWidth: 2 },
          label: {
            show: true,
            position: 'center',
            formatter: () => `{val|${formatPct(g?.womenPct || 0)}}\n{lbl|Mulheres}`,
            rich: {
              val: { fontSize: 17, fontWeight: 700, color: '#ec4899', lineHeight: 22 },
              lbl: { fontSize: 10, color: mutedColor },
            },
          },
          data: [
            { name: 'Mulheres', value: g?.women || 0, itemStyle: { color: '#ec4899' } },
            { name: 'Homens', value: g?.men || 0, itemStyle: { color: '#0ea5e9' } },
          ],
        },
      ],
    };
  }, [kpis, darkMode, textColor, mutedColor, tooltipStyle]);

  // 7. Evolução Anual: Pago vs Não Pago vs Previsto (2018-2026)
  const annualOption = useMemo(() => {
    const annual = data?.annual || [];
    return {
      tooltip: { trigger: 'axis', ...tooltipStyle },
      legend: { top: 0, textStyle: { color: textColor, fontSize: 11 } },
      grid: { left: 58, right: 20, top: 36, bottom: 24 },
      xAxis: {
        type: 'category',
        data: annual.map((a) => String(a.year)),
        axisLabel: { color: textColor, fontSize: 11 },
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
          name: 'Previsto (MT)',
          type: 'line',
          smooth: true,
          lineStyle: { width: 2, type: 'dashed', color: '#0ea5e9' },
          itemStyle: { color: '#0ea5e9' },
          data: annual.map((a) => Math.round(a.programmed)),
        },
        {
          name: 'Pago (MT)',
          type: 'line',
          smooth: true,
          areaStyle: { color: 'rgba(16, 185, 129, 0.22)' },
          lineStyle: { width: 2.5, color: '#10b981' },
          itemStyle: { color: '#10b981' },
          data: annual.map((a) => Math.round(a.paid)),
        },
        {
          name: 'Não Pago (MT)',
          type: 'line',
          smooth: true,
          areaStyle: { color: 'rgba(244, 63, 94, 0.14)' },
          lineStyle: { width: 2, color: '#f43f5e' },
          itemStyle: { color: '#f43f5e' },
          data: annual.map((a) => Math.round(a.notPaid || 0)),
        },
      ],
    };
  }, [data, textColor, mutedColor, gridLine, tooltipStyle]);

  const providersList = data?.providers || [];

  // 8. Gráfico Invertido (Barras Horizontais) por Provedor de Pagamento
  const providersBarOption = useMemo(() => {
    const raw =
      provScope === 'electronic'
        ? providersList.filter((p) => p.isElectronic)
        : providersList;
    const list = [...raw].sort((a, b) => b.paid - a.paid).slice(0, 8);

    return {
      tooltip: {
        trigger: 'axis',
        axisPointer: { type: 'shadow' },
        ...tooltipStyle,
        formatter: (
          params: Array<{
            name: string;
            value: number;
            data: {
              paid: number;
              notPaid: number;
              programmed: number;
              paidHH: number;
              maps: number;
              share: number;
              isElectronic: boolean;
            };
          }>
        ) => {
          const item = params[0]?.data;
          if (!item) return '';
          return `
            <div style="min-width:210px">
              <div style="font-weight:700;font-size:12px;margin-bottom:4px;color:${item.isElectronic ? '#0ea5e9' : '#10b981'}">${params[0].name}</div>
              <div>Pago: <strong style="color:#10b981">${formatMT(item.paid)}</strong> (${formatPct(item.share)})</div>
              <div>Não Pago: <strong style="color:#f43f5e">${formatMT(item.notPaid)}</strong></div>
              <div>Previsto: <strong>${formatMT(item.programmed)}</strong></div>
              <div>Agregados Pagos: <strong>${formatNumber(item.paidHH)}</strong> · Mapas: <strong>${formatNumber(item.maps)}</strong></div>
              <div style="margin-top:4px;font-size:10px;opacity:0.75">Clique para filtrar por este provedor</div>
            </div>
          `;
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
            v >= 1e9 ? `${(v / 1e9).toFixed(1)}B` : v >= 1e6 ? `${(v / 1e6).toFixed(0)}M` : v >= 1e3 ? `${(v / 1e3).toFixed(0)}k` : `${v}`,
        },
        splitLine: { lineStyle: { color: gridLine } },
      },
      yAxis: {
        type: 'category',
        inverse: true,
        data: list.map((p) => p.name),
        axisLabel: { color: textColor, fontSize: 11.5, fontWeight: 600, width: 170, overflow: 'truncate' },
        axisLine: { lineStyle: { color: gridLine } },
      },
      series: [
        {
          name: 'Valor Pago (MT)',
          type: 'bar',
          barMaxWidth: 28,
          label: {
            show: true,
            position: 'right',
            color: textColor,
            fontSize: 11,
            fontWeight: 700,
            formatter: (p: { value: number }) => formatMT(p.value),
          },
          data: list.map((p) => ({
            value: p.paid,
            pspId: p.id,
            isElectronic: p.isElectronic,
            paid: p.paid,
            notPaid: p.notPaid,
            programmed: p.programmed,
            paidHH: p.paidHouseholds,
            maps: p.maps,
            share: p.share,
            itemStyle: {
              color: p.isElectronic ? '#0ea5e9' : '#10b981',
              borderRadius: [0, 6, 6, 0],
            },
          })),
        },
      ],
    };
  }, [providersList, provScope, textColor, mutedColor, gridLine, tooltipStyle]);

  return (
    <div className="space-y-4">
      {/* LINHA 1: 6 CARTÕES DE NÚMEROS COMPACTOS — Ordem: Valor Previsto -> Efectivamente Pago -> Não Pago -> Agregados -> Modalidade -> Género */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
        <KpiCard
          label="Valor Previsto nos Mapas"
          value={formatMT(kpis?.totalProgrammed)}
          subvalue={`${formatNumber(kpis?.totalMaps)} mapas · ${formatNumber(kpis?.reconciledMaps)} reconciliados (${formatPct(kpis?.reconciliationRate)})`}
          delta={kpis?.yoy?.programmedDelta}
          deltaLabel={kpis?.yoy?.previousYear ? `face a ${kpis.yoy.previousYear}` : ''}
          progress={kpis?.reconciliationRate}
          accent="blue"
          icon={<Wallet className="h-3.5 w-3.5" />}
          darkMode={darkMode}
          loading={loading}
          onClick={() => onNavigate('explorer')}
        />

        <KpiCard
          label="Total Efectivamente Pago"
          value={formatMT(kpis?.totalPaid)}
          subvalue={`Média ${formatMT(kpis?.avgPerHousehold)} / agregado · ${formatPct(kpis?.executionRate)} do previsto`}
          delta={kpis?.yoy?.paidDelta}
          deltaLabel={kpis?.yoy?.previousYear ? `face a ${kpis.yoy.previousYear}` : ''}
          progress={kpis?.executionRate}
          accent="emerald"
          icon={<Banknote className="h-3.5 w-3.5" />}
          darkMode={darkMode}
          loading={loading}
        />

        <KpiCard
          label="Total Não Pago"
          value={formatMT(kpis?.totalNotPaid)}
          subvalue={`${formatNumber(kpis?.unpaidHouseholds)} agregados não pagos · ${formatNumber(kpis?.noRightHouseholds)} sem direito`}
          accent="rose"
          icon={<AlertCircle className="h-3.5 w-3.5" />}
          darkMode={darkMode}
          loading={loading}
          onClick={() => onNavigate('operations')}
        />

        <KpiCard
          label="Agregados Pagos"
          value={formatNumber(kpis?.paidHouseholds)}
          subvalue={`de ${formatNumber(kpis?.totalHouseholds)} previstos nos mapas (${formatPct(kpis?.coverageRate)} pagos)`}
          delta={kpis?.yoy?.paidHouseholdsDelta}
          deltaLabel={kpis?.yoy?.previousYear ? `face a ${kpis.yoy.previousYear}` : ''}
          progress={kpis?.coverageRate}
          accent="cyan"
          icon={<Users className="h-3.5 w-3.5" />}
          darkMode={darkMode}
          loading={loading}
        />

        <KpiCard
          label="Como Foi Pago (Modalidade)"
          value={
            <div className="grid grid-cols-2 gap-3 pt-0.5">
              <div className="min-w-0">
                <div className="font-sans text-[10px] font-semibold text-slate-400">
                  Numerário ({formatPct(manualPctPaid)})
                </div>
                <div className="text-sm sm:text-[15px] font-extrabold leading-tight">
                  {formatMT(manualPaid)}
                </div>
              </div>
              <div className="min-w-0 border-l border-slate-200/80 dark:border-slate-800 pl-3">
                <div className="font-sans text-[10px] font-semibold text-sky-500">
                  Electrónica ({formatPct(electronicPctPaid)})
                </div>
                <div className="text-sm sm:text-[15px] font-extrabold leading-tight text-sky-600 dark:text-sky-400">
                  {formatMT(electronicPaid)}
                </div>
              </div>
            </div>
          }
          progress={electronicPctPaid}
          accent="violet"
          icon={<Smartphone className="h-3.5 w-3.5" />}
          darkMode={darkMode}
          loading={loading}
          onClick={() => onNavigate('operations')}
        />

        <KpiCard
          label={
            kpis?.gender.basis === 'expected'
              ? 'Beneficiários por Género (Previstos)'
              : 'Beneficiários Pagos por Género'
          }
          value={
            <div className="grid grid-cols-2 gap-3 pt-0.5">
              <div className="min-w-0">
                <div className="font-sans text-[10px] font-semibold text-pink-500">
                  Mulheres ({formatPct(kpis?.gender.womenPct)})
                </div>
                <div className="text-sm sm:text-[15px] font-extrabold leading-tight text-pink-600 dark:text-pink-400">
                  {formatNumber(kpis?.gender.women)}
                </div>
              </div>
              <div className="min-w-0 border-l border-slate-200/80 dark:border-slate-800 pl-3">
                <div className="font-sans text-[10px] font-semibold text-sky-500">
                  Homens ({formatPct(kpis?.gender.menPct)})
                </div>
                <div className="text-sm sm:text-[15px] font-extrabold leading-tight text-sky-600 dark:text-sky-400">
                  {formatNumber(kpis?.gender.men)}
                </div>
              </div>
            </div>
          }
          progress={kpis?.gender.womenPct}
          accent="amber"
          icon={<HeartHandshake className="h-3.5 w-3.5" />}
          darkMode={darkMode}
          loading={loading}
        />
      </div>

      {/* LINHA 2: Gráficos Principais Amplos (Mapa + Evolução Mensal) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <EChartBox
          className="lg:col-span-5"
          title="Mapa · Moçambique"
          subtitle="Clique numa província para filtrar"
          option={mozMapOption}
          height={325}
          darkMode={darkMode}
          loading={loading}
          registerMozMap
          empty={!loading && (data?.provinces?.length || 0) === 0}
          onChartClick={(p) => {
            const name = String(p.name || '');
            if (name) {
              onFilterChange({
                province: filters.province === name ? null : name,
                delegationId: null,
              });
            }
          }}
          headerRight={
            <div className="flex rounded-md border border-slate-200 dark:border-slate-700 overflow-hidden text-[10.5px]">
              {(
                [
                  { id: 'programmed', lbl: 'Previsto' },
                  { id: 'paid', lbl: 'Pago' },
                  { id: 'notPaid', lbl: 'Não Pago' },
                  { id: 'households', lbl: 'Beneficiários' },
                ] as const
              ).map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setMapMetric(m.id)}
                  className={`px-2 py-0.5 font-semibold transition ${
                    mapMetric === m.id
                      ? 'bg-emerald-600 text-white'
                      : darkMode
                        ? 'bg-slate-900 text-slate-400 hover:text-white'
                        : 'bg-slate-50 text-slate-600 hover:bg-slate-100'
                  }`}
                >
                  {m.lbl}
                </button>
              ))}
            </div>
          }
        />

        <EChartBox
          className="lg:col-span-7"
          title="Evolução Mensal"
          subtitle="Clique num mês para filtrar"
          badge={filters.year ? String(filters.year) : 'Todos'}
          option={monthlyOption}
          height={325}
          darkMode={darkMode}
          loading={loading}
          empty={!loading && (data?.monthly || []).every((m) => m.programmed === 0 && m.paid === 0)}
          onChartClick={(p) => {
            const idx = Number(p.dataIndex);
            if (Number.isFinite(idx) && idx >= 0 && idx < 12) {
              const targetMonth = idx + 1;
              const exists = filters.months.includes(targetMonth);
              const nextMonths = exists
                ? filters.months.filter((m) => m !== targetMonth)
                : [...filters.months, targetMonth].sort((a, b) => a - b);
              onFilterChange({ months: nextMonths });
            }
          }}
        />
      </div>

      {/* LINHA 3: Gráfico Invertido por Provedor + Pago vs Não Pago por Programa (2 gráficos espaçosos) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <EChartBox
          className="lg:col-span-6"
          title="Por Provedor de Pagamento"
          subtitle="Clique numa barra para filtrar por provedor"
          option={providersBarOption}
          height={300}
          darkMode={darkMode}
          loading={loading}
          empty={
            !loading &&
            (provScope === 'electronic'
              ? providersList.filter((p) => p.isElectronic).length === 0
              : providersList.length === 0)
          }
          onChartClick={(p) => {
            const d = p.data as { pspId?: number; isElectronic?: boolean } | undefined;
            if (!d) return;
            if (d.isElectronic && d.pspId && d.pspId > 0) {
              onFilterChange({
                pspId: filters.pspId === d.pspId ? null : d.pspId,
                paymentType: filters.pspId === d.pspId ? null : 1,
              });
            } else if (d.isElectronic === false) {
              onFilterChange({
                paymentType: filters.paymentType === 0 ? null : 0,
                pspId: null,
              });
            }
          }}
          headerRight={
            <div className="flex rounded-md border border-slate-200 dark:border-slate-700 overflow-hidden text-[10.5px]">
              <button
                type="button"
                onClick={() => setProvScope('all')}
                className={`px-2 py-0.5 font-semibold transition ${
                  provScope === 'all'
                    ? 'bg-emerald-600 text-white'
                    : darkMode
                      ? 'bg-slate-900 text-slate-400 hover:text-white'
                      : 'bg-slate-50 text-slate-600 hover:bg-slate-100'
                }`}
              >
                Todos
              </button>
              <button
                type="button"
                onClick={() => setProvScope('electronic')}
                className={`px-2 py-0.5 font-semibold transition ${
                  provScope === 'electronic'
                    ? 'bg-sky-600 text-white'
                    : darkMode
                      ? 'bg-slate-900 text-slate-400 hover:text-white'
                      : 'bg-slate-50 text-slate-600 hover:bg-slate-100'
                }`}
              >
                Electrónicos
              </button>
            </div>
          }
        />

        <EChartBox
          className="lg:col-span-6"
          title="Por Programa Social"
          subtitle="Clique num programa para filtrar"
          option={programsOption}
          height={300}
          darkMode={darkMode}
          loading={loading}
          empty={!loading && (data?.programs?.length || 0) === 0}
          onChartClick={(p) => {
            const d = p.data as { programId?: number } | undefined;
            if (d?.programId) {
              onFilterChange({
                programId: filters.programId === d.programId ? null : d.programId,
              });
            }
          }}
          headerRight={
            <div className="flex rounded-md border border-slate-200 dark:border-slate-700 overflow-hidden text-[10.5px]">
              <button
                type="button"
                onClick={() => setProgChartMode('bar')}
                className={`px-2 py-0.5 font-semibold ${
                  progChartMode === 'bar'
                    ? 'bg-emerald-600 text-white'
                    : darkMode
                      ? 'bg-slate-900 text-slate-400'
                      : 'bg-slate-50 text-slate-600'
                }`}
              >
                Barras
              </button>
              <button
                type="button"
                onClick={() => setProgChartMode('areas')}
                className={`px-2 py-0.5 font-semibold ${
                  progChartMode === 'areas'
                    ? 'bg-emerald-600 text-white'
                    : darkMode
                      ? 'bg-slate-900 text-slate-400'
                      : 'bg-slate-50 text-slate-600'
                }`}
              >
                Áreas
              </button>
            </div>
          }
        />
      </div>

      {/* LINHA 4: Género + Como Foi Pago + Evolução Histórica */}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-12 gap-4">
        <EChartBox
          className="xl:col-span-3"
          title="Por Género"
          subtitle={`${formatNumber(kpis?.gender.women)} Mulheres · ${formatNumber(kpis?.gender.men)} Homens`}
          option={genderOption}
          height={280}
          darkMode={darkMode}
          loading={loading}
          empty={!loading && (kpis?.gender.men || 0) + (kpis?.gender.women || 0) === 0}
        />

        <EChartBox
          className="xl:col-span-3"
          title="Modalidade"
          subtitle="Numerário vs Transferência Electrónica"
          option={channelsOption}
          height={280}
          darkMode={darkMode}
          loading={loading}
          empty={!loading && (data?.channels?.length || 0) === 0}
          onChartClick={(p) => {
            const d = p.data as { paymentType?: number } | undefined;
            if (d?.paymentType !== undefined) {
              onFilterChange({
                paymentType: filters.paymentType === d.paymentType ? null : d.paymentType,
              });
            }
          }}
        />

        <EChartBox
          className="md:col-span-2 xl:col-span-6"
          title="Evolução Anual"
          subtitle="Clique num ano para consultar"
          badge="2018 – 2026"
          option={annualOption}
          height={280}
          darkMode={darkMode}
          loading={loading}
          empty={!loading && (data?.annual?.length || 0) === 0}
          onChartClick={(p) => {
            const yr = Number(p.name);
            if (Number.isFinite(yr) && yr >= 2018) {
              onFilterChange({ year: yr });
            }
          }}
        />
      </div>

      {/* LINHA 5: Etapas do Ciclo + Principais Delegações */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
        <EChartBox
          className="xl:col-span-4"
          title="Etapas dos Mapas"
          subtitle="Da emissão até à reconciliação"
          option={funnelOption}
          height={310}
          darkMode={darkMode}
          loading={loading}
          empty={!loading && (data?.pipeline?.[0]?.count || 0) === 0}
        />

        {/* Principais Delegações */}
        <div
          className={`bi-card xl:col-span-8 rounded-2xl border overflow-hidden flex flex-col ${
            darkMode
              ? 'bg-[#0d1526]/95 border-slate-800/90 shadow-lg shadow-black/20'
              : 'bg-white border-slate-200/80 shadow-sm'
          }`}
        >
          <div className="flex items-center justify-between gap-2 border-b px-4 py-2.5 border-slate-200/80 dark:border-slate-800">
            <h3 className="text-xs sm:text-[13.5px] font-bold flex items-center gap-1.5 truncate" title="Clique numa delegação para filtrar">
              <TrendingUp className="h-3.5 w-3.5 text-emerald-500 shrink-0" />
              Top 10 Delegações
            </h3>
            <button
              type="button"
              onClick={() => onNavigate('geography')}
              className="text-[11px] font-semibold text-emerald-600 dark:text-emerald-400 hover:underline transition shrink-0"
            >
              Todas (31) →
            </button>
          </div>

          <div className="overflow-x-auto flex-1">
            <table className="w-full text-left text-[11px]">
              <thead className={darkMode ? 'bg-slate-900/70 text-slate-400' : 'bg-slate-50 text-slate-500'}>
                <tr>
                  <th className="px-3 py-2 font-semibold">#</th>
                  <th className="px-3 py-2 font-semibold">Delegação</th>
                  <th className="px-3 py-2 font-semibold">Província</th>
                  <th className="px-3 py-2 font-semibold text-right">Mapas</th>
                  <th className="px-3 py-2 font-semibold text-right">Agregados Pagos</th>
                  <th className="px-3 py-2 font-semibold text-right">Não Pagos</th>
                  <th className="px-3 py-2 font-semibold text-right">Valor Pago (MT)</th>
                  <th className="px-3 py-2 font-semibold text-right">Não Pago (MT)</th>
                  <th className="px-3 py-2 font-semibold">Taxa Pago</th>
                  <th className="px-3 py-2 font-semibold text-right">Reconciliação</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200/60 dark:divide-slate-800/70">
                {(data?.topDelegations || []).map((d, idx) => (
                  <tr
                    key={d.id}
                    onClick={() =>
                      onFilterChange({
                        delegationId: filters.delegationId === d.id ? null : d.id,
                      })
                    }
                    className={`cursor-pointer transition ${
                      filters.delegationId === d.id
                        ? 'bg-emerald-500/15'
                        : darkMode
                          ? 'hover:bg-slate-800/50'
                          : 'hover:bg-slate-50'
                    }`}
                  >
                    <td className="px-3 py-1.5 font-mono-num text-slate-400">{idx + 1}</td>
                    <td className="px-3 py-1.5 font-semibold">{d.name}</td>
                    <td className="px-3 py-1.5 text-slate-400">{d.province}</td>
                    <td className="px-3 py-1.5 font-mono-num text-right">{formatNumber(d.maps)}</td>
                    <td className="px-3 py-1.5 font-mono-num text-right text-emerald-500 font-semibold">
                      {formatNumber(d.paidHouseholds)}
                    </td>
                    <td className="px-3 py-1.5 font-mono-num text-right text-rose-500">
                      {formatNumber(d.unpaidHouseholds || 0)}
                    </td>
                    <td className="px-3 py-1.5 font-mono-num text-right font-semibold text-emerald-500 whitespace-nowrap">
                      {formatMT(d.paid)}
                    </td>
                    <td className="px-3 py-1.5 font-mono-num text-right text-rose-500 whitespace-nowrap">
                      {formatMT(d.notPaid || 0)}
                    </td>
                    <td className="px-3 py-1.5">
                      <ExecutionBar rate={d.executionRate} darkMode={darkMode} />
                    </td>
                    <td className="px-3 py-1.5 text-right">
                      <span className="inline-flex items-center gap-1 font-mono-num text-[11px] font-semibold">
                        <CheckCircle2 className="h-3 w-3 text-emerald-500" />
                        {formatPct(d.reconciliationRate)}
                      </span>
                    </td>
                  </tr>
                ))}
                {!loading && (data?.topDelegations?.length || 0) === 0 && (
                  <tr>
                    <td colSpan={10} className="px-4 py-6 text-center text-slate-400">
                      Sem delegações com pagamentos para os filtros selecionados.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
};
