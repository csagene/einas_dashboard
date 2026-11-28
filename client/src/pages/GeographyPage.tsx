import React, { useEffect, useMemo, useState } from 'react';
import { Building2, ChevronRight, Globe2, MapPin, Navigation, Search } from 'lucide-react';
import { DistrictDrilldown, FilterState, GeographyData } from '../types';
import { apiFetch, buildQueryParams, formatMT, formatNumber, formatPct } from '../api';
import { EChartBox } from '../components/EChartBox';
import { ExecutionBar } from '../components/StatusBadge';

interface GeographyPageProps {
  data: GeographyData | null;
  loading: boolean;
  darkMode: boolean;
  filters: FilterState;
  onFilterChange: (patch: Partial<FilterState>) => void;
}

export const GeographyPage: React.FC<GeographyPageProps> = ({
  data,
  loading,
  darkMode,
  filters,
  onFilterChange,
}) => {
  const [tab, setTab] = useState<'provinces' | 'delegations' | 'districts'>('provinces');
  const [search, setSearch] = useState('');
  const [selectedDistrict, setSelectedDistrict] = useState<{ id: number; name: string; province: string } | null>(null);
  const [drilldown, setDrilldown] = useState<DistrictDrilldown | null>(null);
  const [drillLoading, setDrillLoading] = useState(false);

  useEffect(() => {
    if (!selectedDistrict) {
      setDrilldown(null);
      return;
    }
    setDrillLoading(true);
    const ctrl = new AbortController();
    apiFetch<DistrictDrilldown>(
      `/api/geography/district/${selectedDistrict.id}${buildQueryParams(filters)}`,
      ctrl.signal
    )
      .then((res) => setDrilldown(res))
      .catch(() => {})
      .finally(() => setDrillLoading(false));
    return () => ctrl.abort();
  }, [selectedDistrict, filters]);

  const textColor = darkMode ? '#cbd5e1' : '#334155';
  const mutedColor = darkMode ? '#64748b' : '#94a3b8';
  const tooltipStyle = {
    backgroundColor: darkMode ? '#0f172a' : '#ffffff',
    borderColor: darkMode ? '#334155' : '#e2e8f0',
    textStyle: { color: darkMode ? '#f1f5f9' : '#0f172a', fontSize: 12 },
  };

  // Choropleth Map
  const mapOption = useMemo(() => {
    const provs = data?.provinces || [];
    const maxVal = Math.max(...provs.map((p) => p.paid), 1);
    return {
      tooltip: {
        trigger: 'item',
        ...tooltipStyle,
        formatter: (params: Record<string, unknown>) => {
          const d = params.data as GeographyData['provinces'][0] | undefined;
          if (!d) return `<strong>${params.name}</strong><br/>Sem dados`;
          return `
            <div style="min-width:210px">
              <div style="font-weight:700;font-size:13px;color:#10b981;margin-bottom:4px">${params.name}</div>
              <div>Delegações: <b>${d.delegations}</b> · Distritos: <b>${d.districts}</b> · Postos: <b>${d.stations}</b></div>
              <div>Pago: <b style="color:#10b981">${formatMT(d.paid)}</b> (${formatPct(d.executionRate)})</div>
              <div>Não Pago: <b style="color:#f43f5e">${formatMT(d.notPaid)}</b> · Previsto: <b>${formatMT(d.programmed)}</b></div>
              <div>Beneficiários Pagos: <b>${formatNumber(d.paidHouseholds)}</b> / ${formatNumber(d.households)}</div>
              <div>Mulheres: <b>${formatPct(d.womenPct)}</b> · Electrónico: <b>${formatPct(d.electronicPct)}</b></div>
            </div>
          `;
        },
      },
      visualMap: {
        min: 0,
        max: maxVal,
        left: 10,
        bottom: 10,
        text: ['Maior Volume', 'Menor'],
        textStyle: { color: textColor, fontSize: 10 },
        inRange: {
          color: darkMode
            ? ['#0f2922', '#065f46', '#059669', '#10b981', '#34d399']
            : ['#dcfce7', '#86efac', '#10b981', '#047857', '#064e3b'],
        },
      },
      series: [
        {
          type: 'map',
          map: 'mozambique',
          roam: true,
          zoom: 1.12,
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
            label: { show: true, color: '#fff', fontWeight: 'bold' },
            itemStyle: { areaColor: '#f59e0b' },
          },
          data: provs.map((p) => ({ ...p, name: p.province, value: p.paid })),
        },
      ],
    };
  }, [data, darkMode, textColor, tooltipStyle]);

  // Heatmap (Províncias x Meses)
  const heatmapOption = useMemo(() => {
    const provs = data?.heatmap.provinces || [];
    const items = data?.heatmap.data || [];
    const months = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'];
    const provIdx = new Map(provs.map((p, i) => [p, i]));
    const matrix = items.map((it) => [it.month - 1, provIdx.get(it.province) ?? 0, Math.round(it.paid)]);
    const maxVal = Math.max(...items.map((it) => it.paid), 1);

    return {
      tooltip: {
        position: 'top',
        ...tooltipStyle,
        formatter: (p: { value: [number, number, number] }) => {
          const [mIdx, pIdx, val] = p.value;
          return `<strong>${provs[pIdx]} · ${months[mIdx]}</strong><br/>Valor Pago: <b style="color:#10b981">${formatMT(val)}</b>`;
        },
      },
      grid: { left: 112, right: 20, top: 14, bottom: 52 },
      xAxis: {
        type: 'category',
        data: months,
        axisLabel: { color: textColor, fontSize: 11 },
        splitArea: { show: true },
      },
      yAxis: {
        type: 'category',
        data: provs,
        axisLabel: { color: textColor, fontSize: 11 },
        splitArea: { show: true },
      },
      visualMap: {
        min: 0,
        max: maxVal,
        calculable: false,
        orient: 'horizontal',
        left: 'center',
        bottom: 4,
        itemWidth: 12,
        itemHeight: 160,
        textStyle: { color: mutedColor, fontSize: 10 },
        inRange: {
          color: darkMode
            ? ['#0f172a', '#064e3b', '#059669', '#10b981', '#f59e0b']
            : ['#f1f5f9', '#bbf7d0', '#34d399', '#059669', '#065f46'],
        },
      },
      series: [
        {
          type: 'heatmap',
          data: matrix,
          itemStyle: { borderRadius: 4, borderColor: darkMode ? '#0d1526' : '#ffffff', borderWidth: 2 },
        },
      ],
    };
  }, [data, darkMode, textColor, mutedColor, tooltipStyle]);

  const q = search.trim().toLowerCase();
  const filteredProvinces = (data?.provinces || []).filter((p) => !q || p.province.toLowerCase().includes(q));
  const filteredDelegations = (data?.delegations || []).filter(
    (d) => !q || d.name.toLowerCase().includes(q) || d.province.toLowerCase().includes(q)
  );
  const filteredDistricts = (data?.districts || []).filter(
    (d) =>
      !q ||
      d.name.toLowerCase().includes(q) ||
      d.province.toLowerCase().includes(q) ||
      d.delegation.toLowerCase().includes(q)
  );

  return (
    <div className="space-y-3">
      {/* Row 1: Mapa + Distribuição Mensal por Província */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-3">
        <EChartBox
          className="lg:col-span-5"
          title="Por Província"
          subtitle="Clique numa província para filtrar"
          badge="Moçambique"
          option={mapOption}
          height={350}
          darkMode={darkMode}
          loading={loading}
          registerMozMap
          empty={!loading && (data?.provinces?.length || 0) === 0}
          onChartClick={(p) => {
            const name = String(p.name || '');
            if (name) {
              onFilterChange({ province: filters.province === name ? null : name, delegationId: null });
            }
          }}
        />

        <EChartBox
          className="lg:col-span-7"
          title="Pagamentos Mensais por Província"
          subtitle="Valor pago por província ao longo dos 12 meses"
          badge="11 × 12"
          option={heatmapOption}
          height={350}
          darkMode={darkMode}
          loading={loading}
          empty={!loading && (data?.heatmap.provinces.length || 0) === 0}
        />
      </div>

      {/* Row 2: Hierarchical Territorial Table (Provinces / 31 Delegations / Districts) */}
      <div
        className={`bi-card rounded-2xl border overflow-hidden ${
          darkMode ? 'bg-[#0d1526]/95 border-slate-800/90' : 'bg-white border-slate-200/80 shadow-sm'
        }`}
      >
        <div className="flex flex-wrap items-center justify-between gap-3 border-b px-5 py-3.5 border-slate-200/80 dark:border-slate-800">
          <div className="flex flex-wrap items-center gap-2">
            {(
              [
                { id: 'provinces', label: `Províncias (${data?.provinces.length || 0})`, icon: Globe2 },
                { id: 'delegations', label: `Delegações (${data?.delegations.length || 0})`, icon: Building2 },
                { id: 'districts', label: `Distritos (${data?.districts.length || 0})`, icon: MapPin },
              ] as const
            ).map((t) => {
              const Icon = t.icon;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setTab(t.id)}
                  className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-semibold transition ${
                    tab === t.id
                      ? 'bg-emerald-600 text-white shadow-sm'
                      : darkMode
                        ? 'bg-slate-800/80 text-slate-300 hover:bg-slate-700'
                        : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  {t.label}
                </button>
              );
            })}
          </div>

          <div className="relative w-full sm:w-64">
            <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Filtrar território…"
              className={`w-full rounded-xl border py-1.5 pl-8 pr-3 text-xs outline-none focus:ring-2 focus:ring-emerald-500/40 ${
                darkMode ? 'bg-slate-900 border-slate-700 text-slate-100' : 'bg-slate-50 border-slate-200'
              }`}
            />
          </div>
        </div>

        <div className="overflow-x-auto max-h-[460px] overflow-y-auto">
          {tab === 'provinces' && (
            <table className="w-full text-left text-xs">
              <thead className={`sticky top-0 z-10 ${darkMode ? 'bg-slate-900 text-slate-400' : 'bg-slate-50 text-slate-500'}`}>
                <tr>
                  <th className="px-4 py-3 font-semibold">Província</th>
                  <th className="px-4 py-3 font-semibold text-right">Delegações</th>
                  <th className="px-4 py-3 font-semibold text-right">Distritos</th>
                  <th className="px-4 py-3 font-semibold text-right">Postos</th>
                  <th className="px-4 py-3 font-semibold text-right">Mapas</th>
                  <th className="px-4 py-3 font-semibold text-right">Previsto</th>
                  <th className="px-4 py-3 font-semibold text-right">Valor Pago</th>
                  <th className="px-4 py-3 font-semibold text-right">Não Pago</th>
                  <th className="px-4 py-3 font-semibold">Taxa Pago</th>
                  <th className="px-4 py-3 font-semibold text-right">Mulheres</th>
                  <th className="px-4 py-3 font-semibold text-right">Electrónico</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200/60 dark:divide-slate-800/70">
                {filteredProvinces.map((p) => (
                  <tr
                    key={p.province}
                    onClick={() => onFilterChange({ province: filters.province === p.province ? null : p.province, delegationId: null })}
                    className={`cursor-pointer transition ${
                      filters.province === p.province
                        ? 'bg-emerald-500/15'
                        : darkMode
                          ? 'hover:bg-slate-800/40'
                          : 'hover:bg-slate-50'
                    }`}
                  >
                    <td className="px-4 py-2.5 font-semibold">{p.province}</td>
                    <td className="px-4 py-2.5 font-mono-num text-right">{p.delegations}</td>
                    <td className="px-4 py-2.5 font-mono-num text-right">{p.districts}</td>
                    <td className="px-4 py-2.5 font-mono-num text-right">{formatNumber(p.stations)}</td>
                    <td className="px-4 py-2.5 font-mono-num text-right">{formatNumber(p.maps)}</td>
                    <td className="px-4 py-2.5 font-mono-num text-right whitespace-nowrap">{formatMT(p.programmed)}</td>
                    <td className="px-4 py-2.5 font-mono-num text-right font-semibold text-emerald-500 whitespace-nowrap">{formatMT(p.paid)}</td>
                    <td className="px-4 py-2.5 font-mono-num text-right text-rose-500 whitespace-nowrap">{formatMT(p.notPaid)}</td>
                    <td className="px-4 py-2.5"><ExecutionBar rate={p.executionRate} darkMode={darkMode} /></td>
                    <td className="px-4 py-2.5 font-mono-num text-right text-pink-500 font-medium">{formatPct(p.womenPct)}</td>
                    <td className="px-4 py-2.5 font-mono-num text-right text-sky-500 font-medium">{formatPct(p.electronicPct)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}

          {tab === 'delegations' && (
            <table className="w-full text-left text-xs">
              <thead className={`sticky top-0 z-10 ${darkMode ? 'bg-slate-900 text-slate-400' : 'bg-slate-50 text-slate-500'}`}>
                <tr>
                  <th className="px-4 py-3 font-semibold">Código</th>
                  <th className="px-4 py-3 font-semibold">Delegação INAS</th>
                  <th className="px-4 py-3 font-semibold">Província</th>
                  <th className="px-4 py-3 font-semibold text-right">Mapas</th>
                  <th className="px-4 py-3 font-semibold text-right">Agregados Pagos</th>
                  <th className="px-4 py-3 font-semibold text-right">Previsto</th>
                  <th className="px-4 py-3 font-semibold text-right">Valor Pago</th>
                  <th className="px-4 py-3 font-semibold text-right">Não Pago</th>
                  <th className="px-4 py-3 font-semibold">Taxa Pago</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200/60 dark:divide-slate-800/70">
                {filteredDelegations.map((d) => (
                  <tr
                    key={d.id}
                    onClick={() => onFilterChange({ delegationId: filters.delegationId === d.id ? null : d.id })}
                    className={`cursor-pointer transition ${
                      filters.delegationId === d.id
                        ? 'bg-emerald-500/15'
                        : darkMode
                          ? 'hover:bg-slate-800/40'
                          : 'hover:bg-slate-50'
                    }`}
                  >
                    <td className="px-4 py-2.5 font-mono-num text-slate-400">{d.code}</td>
                    <td className="px-4 py-2.5 font-semibold">{d.name}</td>
                    <td className="px-4 py-2.5 text-slate-400">{d.province}</td>
                    <td className="px-4 py-2.5 font-mono-num text-right">{formatNumber(d.maps)}</td>
                    <td className="px-4 py-2.5 font-mono-num text-right">{formatNumber(d.paidHouseholds)}</td>
                    <td className="px-4 py-2.5 font-mono-num text-right whitespace-nowrap">{formatMT(d.programmed)}</td>
                    <td className="px-4 py-2.5 font-mono-num text-right font-semibold text-emerald-500 whitespace-nowrap">{formatMT(d.paid)}</td>
                    <td className="px-4 py-2.5 font-mono-num text-right text-rose-500 whitespace-nowrap">{formatMT(d.notPaid)}</td>
                    <td className="px-4 py-2.5"><ExecutionBar rate={d.executionRate} darkMode={darkMode} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}

          {tab === 'districts' && (
            <table className="w-full text-left text-xs">
              <thead className={`sticky top-0 z-10 ${darkMode ? 'bg-slate-900 text-slate-400' : 'bg-slate-50 text-slate-500'}`}>
                <tr>
                  <th className="px-4 py-3 font-semibold">Distrito (Clique para ver detalhe)</th>
                  <th className="px-4 py-3 font-semibold">Província</th>
                  <th className="px-4 py-3 font-semibold">Delegação</th>
                  <th className="px-4 py-3 font-semibold text-right">Postos</th>
                  <th className="px-4 py-3 font-semibold text-right">Mapas</th>
                  <th className="px-4 py-3 font-semibold text-right">Valor Pago</th>
                  <th className="px-4 py-3 font-semibold text-right">Previsto</th>
                  <th className="px-4 py-3 font-semibold">Taxa Pago</th>
                  <th className="px-4 py-3" />
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200/60 dark:divide-slate-800/70">
                {filteredDistricts.map((d) => (
                  <tr
                    key={`${d.id}-${d.delegation}`}
                    onClick={() => setSelectedDistrict({ id: d.id, name: d.name, province: d.province })}
                    className={`cursor-pointer transition ${
                      selectedDistrict?.id === d.id
                        ? 'bg-emerald-500/15'
                        : darkMode
                          ? 'hover:bg-slate-800/40'
                          : 'hover:bg-slate-50'
                    }`}
                  >
                    <td className="px-4 py-2.5 font-semibold">{d.name}</td>
                    <td className="px-4 py-2.5 text-slate-400">{d.province}</td>
                    <td className="px-4 py-2.5 text-slate-400">{d.delegation}</td>
                    <td className="px-4 py-2.5 font-mono-num text-right">{d.stations}</td>
                    <td className="px-4 py-2.5 font-mono-num text-right">{formatNumber(d.maps)}</td>
                    <td className="px-4 py-2.5 font-mono-num text-right font-semibold text-emerald-500 whitespace-nowrap">{formatMT(d.paid)}</td>
                    <td className="px-4 py-2.5 font-mono-num text-right whitespace-nowrap">{formatMT(d.programmed)}</td>
                    <td className="px-4 py-2.5"><ExecutionBar rate={d.executionRate} darkMode={darkMode} /></td>
                    <td className="px-4 py-2.5 text-right text-emerald-500">
                      <ChevronRight className="h-4 w-4 inline" />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>

      {/* District Deep Drill-Down Panel */}
      {selectedDistrict && (
        <div
          className={`bi-card rounded-2xl border p-5 space-y-4 ${
            darkMode ? 'bg-[#0d1526] border-emerald-500/40' : 'bg-emerald-50/40 border-emerald-200'
          }`}
        >
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-sm sm:text-base font-bold flex items-center gap-2 text-emerald-500">
                <Navigation className="h-4 w-4" />
                Detalhe por Distrito · {selectedDistrict.name} ({selectedDistrict.province})
              </h3>
              <p className="text-xs text-slate-400">
                Detalhe por Postos Administrativos e Postos de Pagamento activos neste distrito
              </p>
            </div>
            <button
              type="button"
              onClick={() => setSelectedDistrict(null)}
              className="rounded-lg border px-2.5 py-1 text-xs font-semibold border-slate-300 dark:border-slate-700"
            >
              Fechar
            </button>
          </div>

          {drillLoading ? (
            <div className="py-8 text-center text-xs text-slate-400">A carregar Postos Administrativos e Postos de Pagamento…</div>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              <div className={`rounded-xl border overflow-hidden ${darkMode ? 'bg-slate-900/60 border-slate-800' : 'bg-white border-slate-200'}`}>
                <div className="border-b px-4 py-2.5 text-xs font-semibold border-slate-200 dark:border-slate-800">
                  Postos Administrativos ({drilldown?.adminPosts.length || 0})
                </div>
                <div className="max-h-64 overflow-y-auto">
                  <table className="w-full text-left text-xs">
                    <thead className={darkMode ? 'bg-slate-900 text-slate-400' : 'bg-slate-50 text-slate-500'}>
                      <tr>
                        <th className="px-3 py-2">Posto Administrativo</th>
                        <th className="px-3 py-2 text-right">Beneficiários</th>
                        <th className="px-3 py-2 text-right">Pago</th>
                        <th className="px-3 py-2">Taxa Pago</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200/60 dark:divide-slate-800/70">
                      {(drilldown?.adminPosts || []).map((a) => (
                        <tr key={a.id}>
                          <td className="px-3 py-2 font-medium">{a.name}</td>
                          <td className="px-3 py-2 font-mono-num text-right">{formatNumber(a.paidBeneficiaries)}</td>
                          <td className="px-3 py-2 font-mono-num text-right text-emerald-500 whitespace-nowrap">{formatMT(a.paid)}</td>
                          <td className="px-3 py-2"><ExecutionBar rate={a.executionRate} darkMode={darkMode} /></td>
                        </tr>
                      ))}
                      {(drilldown?.adminPosts.length || 0) === 0 && (
                        <tr><td colSpan={4} className="px-3 py-6 text-center text-slate-400">Sem registos de relatório por grupo-alvo.</td></tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </div>

              <div className={`rounded-xl border overflow-hidden ${darkMode ? 'bg-slate-900/60 border-slate-800' : 'bg-white border-slate-200'}`}>
                <div className="border-b px-4 py-2.5 text-xs font-semibold border-slate-200 dark:border-slate-800">
                  Postos de Pagamento ({drilldown?.stations.length || 0})
                </div>
                <div className="max-h-64 overflow-y-auto">
                  <table className="w-full text-left text-xs">
                    <thead className={darkMode ? 'bg-slate-900 text-slate-400' : 'bg-slate-50 text-slate-500'}>
                      <tr>
                        <th className="px-3 py-2">Posto de Pagamento</th>
                        <th className="px-3 py-2 text-right">Mapas</th>
                        <th className="px-3 py-2 text-right">Pago</th>
                        <th className="px-3 py-2">Taxa Pago</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200/60 dark:divide-slate-800/70">
                      {(drilldown?.stations || []).map((s) => (
                        <tr key={s.id}>
                          <td className="px-3 py-2 font-medium">{s.name}</td>
                          <td className="px-3 py-2 font-mono-num text-right">{formatNumber(s.maps)}</td>
                          <td className="px-3 py-2 font-mono-num text-right text-emerald-500 whitespace-nowrap">{formatMT(s.paid)}</td>
                          <td className="px-3 py-2"><ExecutionBar rate={s.executionRate} darkMode={darkMode} /></td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
