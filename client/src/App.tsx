import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronUp,
  FileSearch,
  Filter,
  GitBranch,
  Globe2,
  Layers,
  LayoutDashboard,
  Menu,
  Moon,
  RefreshCw,
  RotateCcw,
  Sun,
  X,
} from 'lucide-react';
import {
  ExecutiveData,
  FilterState,
  FiltersMetadata,
  GeographyData,
  OperationsData,
  PageId,
  ProgramsData,
  ProvidersData,
} from './types';
import { apiFetch, buildQueryParams, formatDateTime } from './api';
import { buildActiveFilterChips, FilterBar } from './components/FilterBar';
import { MapDetailDrawer } from './components/MapDetailDrawer';
import { ExecutivePage } from './pages/ExecutivePage';
import { GeographyPage } from './pages/GeographyPage';
import { ProgramsPage } from './pages/ProgramsPage';
import { OperationsPage } from './pages/OperationsPage';
import { ExplorerPage } from './pages/ExplorerPage';

const DEFAULT_FILTERS: FilterState = {
  year: 2026,
  months: [],
  province: null,
  delegationId: null,
  districtId: null,
  programId: null,
  paymentType: null,
  status: null,
  pspId: null,
  fundSourceId: null,
};

const NAV_GROUPS: Array<{
  title: string;
  items: Array<{
    id: PageId;
    label: string;
    shortDesc: string;
    icon: React.ComponentType<{ className?: string }>;
  }>;
}> = [
  {
    title: 'Análise de Pagamentos',
    items: [
      { id: 'executive', label: 'Visão Geral', shortDesc: 'Resumo de pagamentos', icon: LayoutDashboard },
      { id: 'geography', label: 'Por Território', shortDesc: 'Províncias e delegações', icon: Globe2 },
      { id: 'programs', label: 'Por Programa', shortDesc: 'Programas sociais', icon: Layers },
    ],
  },
  {
    title: 'Operações & Consulta',
    items: [
      { id: 'operations', label: 'Tramitação & Provedores', shortDesc: 'Fundos e electrónico', icon: GitBranch },
      { id: 'explorer', label: 'Mapas & Beneficiários', shortDesc: 'Consulta e histórico', icon: FileSearch },
    ],
  },
];

const NAV_ITEMS = NAV_GROUPS.flatMap((g) => g.items);

export default function App() {
  const [activePage, setActivePage] = useState<PageId>('executive');
  const [darkMode, setDarkMode] = useState<boolean>(false);
  const [sidebarOpen, setSidebarOpen] = useState<boolean>(false);
  const [filters, setFilters] = useState<FilterState>(DEFAULT_FILTERS);
  const [refreshTick, setRefreshTick] = useState<number>(0);

  const [filtersMeta, setFiltersMeta] = useState<FiltersMetadata | null>(null);
  const [selectedMapId, setSelectedMapId] = useState<number | null>(null);

  // Dados reais das páginas de pagamentos
  const [execData, setExecData] = useState<ExecutiveData | null>(null);
  const [geoData, setGeoData] = useState<GeographyData | null>(null);
  const [progData, setProgData] = useState<ProgramsData | null>(null);
  const [opsData, setOpsData] = useState<OperationsData | null>(null);
  const [provData, setProvData] = useState<ProvidersData | null>(null);

  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [lastUpdated, setLastUpdated] = useState<string | null>(null);
  const [showStickyFilters, setShowStickyFilters] = useState<boolean>(false);
  const filterBarRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const el = filterBarRef.current;
    if (!el) return;
    const observer = new IntersectionObserver(
      ([entry]) => {
        setShowStickyFilters(!entry.isIntersecting && entry.boundingClientRect.bottom < 90);
      },
      { threshold: 0, rootMargin: '-56px 0px 0px 0px' }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', darkMode);
  }, [darkMode]);

  const loadMeta = useCallback((force = false) => {
    apiFetch<FiltersMetadata>(`/api/filters${force ? '?refresh=1' : ''}`)
      .then((m) => setFiltersMeta(m))
      .catch(() => {});
  }, []);

  useEffect(() => {
    loadMeta(false);
  }, [loadMeta]);

  useEffect(() => {
    if (activePage === 'explorer') {
      setLoading(false);
      setError(null);
      return;
    }

    const ctrl = new AbortController();
    setLoading(true);
    setError(null);

    const qs = buildQueryParams(filters, { refresh: refreshTick > 0 ? 1 : null });

    if (activePage === 'operations') {
      Promise.all([
        apiFetch<OperationsData>(`/api/operations${qs}`, ctrl.signal),
        apiFetch<ProvidersData>(`/api/providers${qs}`, ctrl.signal),
      ])
        .then(([ops, prov]) => {
          setOpsData(ops);
          setProvData(prov);
          if (ops._meta?.cachedAt) setLastUpdated(ops._meta.cachedAt);
        })
        .catch((err) => {
          if (err.name !== 'AbortError') setError(err instanceof Error ? err.message : String(err));
        })
        .finally(() => {
          if (!ctrl.signal.aborted) setLoading(false);
        });
      return () => ctrl.abort();
    }

    const endpointMap: Record<'executive' | 'geography' | 'programs', string> = {
      executive: '/api/executive',
      geography: '/api/geography',
      programs: '/api/programs',
    };

    apiFetch<Record<string, unknown>>(`${endpointMap[activePage]}${qs}`, ctrl.signal)
      .then((res) => {
        const meta = res._meta as { cachedAt?: string } | undefined;
        if (meta?.cachedAt) setLastUpdated(meta.cachedAt);

        if (activePage === 'executive') setExecData(res as unknown as ExecutiveData);
        else if (activePage === 'geography') setGeoData(res as unknown as GeographyData);
        else if (activePage === 'programs') setProgData(res as unknown as ProgramsData);
      })
      .catch((err) => {
        if (err.name !== 'AbortError') {
          setError(err instanceof Error ? err.message : String(err));
        }
      })
      .finally(() => {
        if (!ctrl.signal.aborted) setLoading(false);
      });

    return () => ctrl.abort();
  }, [activePage, filters, refreshTick]);

  const handleFilterChange = useCallback((patch: Partial<FilterState>) => {
    setFilters((prev) => ({ ...prev, ...patch }));
  }, []);

  const handleResetFilters = useCallback(() => {
    setFilters({ ...DEFAULT_FILTERS, year: filtersMeta?.defaultYear || 2026 });
  }, [filtersMeta]);

  const handleForceRefresh = async () => {
    try {
      await fetch('/api/cache/clear', { method: 'POST' });
    } catch {
      // ignorar
    }
    loadMeta(true);
    setRefreshTick((t) => t + 1);
  };

  const currentNav = NAV_ITEMS.find((n) => n.id === activePage) || NAV_ITEMS[0];

  const activeChips = useMemo(
    () => buildActiveFilterChips(filters, filtersMeta, handleFilterChange),
    [filters, filtersMeta, handleFilterChange]
  );

  const defaultYear = filtersMeta?.defaultYear || 2026;
  const hasCustomFilters =
    filters.year !== defaultYear ||
    (filters.months && filters.months.length > 0) ||
    Boolean(
      filters.province ||
        filters.delegationId ||
        filters.districtId ||
        filters.programId ||
        filters.pspId ||
        filters.fundSourceId
    ) ||
    filters.paymentType !== null ||
    filters.status !== null;

  const sidebarContent = (
    <div className="flex h-full flex-col bg-[#0f1a17] text-slate-200 select-none">
      {/* Cabeçalho Institucional — Logótipo INAS, IP + Identificação por baixo */}
      <div className="relative border-b border-white/[0.06] px-4 pt-5 pb-4 text-center">
        <button
          type="button"
          onClick={() => setSidebarOpen(false)}
          className="lg:hidden absolute right-2.5 top-2.5 rounded-md p-1.5 text-slate-400 hover:bg-white/5 hover:text-slate-200 transition"
          aria-label="Fechar menu"
        >
          <X className="h-4 w-4" />
        </button>

        <div className="mx-auto w-32 rounded-lg bg-white px-2 py-1.5">
          <img
            src="/images/logo_inas.png"
            alt="INAS, IP"
            className="mx-auto h-12 w-full object-contain"
          />
        </div>

        <div className="mt-3 text-[12px] font-bold text-white leading-tight">
          República de Moçambique
        </div>
        <div className="mt-0.5 text-[11px] font-medium text-slate-300 leading-snug">
          Instituto Nacional de Acção Social
        </div>
      </div>

      {/* Navegação Organizada por Secções */}
      <nav className="flex-1 overflow-y-auto px-2.5 py-4 space-y-5">
        {NAV_GROUPS.map((group) => (
          <div key={group.title}>
            <div className="px-3 pb-2 text-[10.5px] font-bold uppercase tracking-[0.1em] text-slate-300">
              {group.title}
            </div>
            <div className="space-y-1">
              {group.items.map((item) => {
                const Icon = item.icon;
                const isActive = activePage === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setActivePage(item.id);
                      setSidebarOpen(false);
                    }}
                    className={`group relative flex w-full items-center gap-2.5 rounded-md px-3 py-2.5 text-left transition-colors ${
                      isActive
                        ? 'bg-white/[0.10] text-white'
                        : 'text-slate-100 hover:bg-white/[0.06] hover:text-white'
                    }`}
                  >
                    {isActive && (
                      <span className="absolute left-0 top-1.5 bottom-1.5 w-[3px] rounded-r bg-emerald-500" />
                    )}
                    <Icon
                      className={`h-[18px] w-[18px] shrink-0 ${
                        isActive ? 'text-emerald-400' : 'text-slate-300 group-hover:text-white'
                      }`}
                    />
                    <div className="min-w-0 flex-1">
                      <div className="text-[13px] font-bold leading-tight truncate">
                        {item.label}
                      </div>
                      <div className={`text-[11px] mt-0.5 font-medium leading-tight truncate ${isActive ? 'text-slate-200' : 'text-slate-400 group-hover:text-slate-300'}`}>
                        {item.shortDesc}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        ))}
      </nav>

      {/* Rodapé Discreto */}
      <div className="border-t border-white/[0.06] px-4 py-3 text-center text-[11px] font-semibold text-slate-300">
        Monitoria de Pagamentos
      </div>
    </div>
  );

  return (
    <div
      className={`min-h-screen flex transition-colors ${
        darkMode ? 'bg-[#060b16] text-slate-100' : 'bg-[#f1f5f9] text-slate-900'
      }`}
    >
      {/* Barra Lateral Fixa (Computador) */}
      <aside className="hidden lg:block w-56 shrink-0 fixed inset-y-0 left-0 z-30 border-r border-black/40">
        {sidebarContent}
      </aside>

      {/* Menu Deslizante (Telemóvel / Tablet) */}
      {sidebarOpen && (
        <div
          className="fixed inset-0 z-40 lg:hidden bg-black/60 backdrop-blur-xs"
          onClick={() => setSidebarOpen(false)}
        >
          <div className="h-full w-64 shadow-2xl" onClick={(e) => e.stopPropagation()}>
            {sidebarContent}
          </div>
        </div>
      )}

      {/* Área Principal */}
      <div className="flex-1 flex flex-col min-w-0 lg:pl-56">
        {/* Cabeçalho Compacto */}
        <header
          className={`sticky top-0 z-20 border-b backdrop-blur-md transition-colors ${
            darkMode
              ? 'bg-[#060b16]/90 border-slate-800/90'
              : 'bg-white/90 border-slate-200/80'
          }`}
        >
          <div className="flex items-center justify-between gap-2 px-3 sm:px-5 py-2">
            <div className="flex items-center gap-2.5 min-w-0">
              <button
                type="button"
                onClick={() => setSidebarOpen(true)}
                className={`lg:hidden rounded-lg border p-1.5 ${
                  darkMode ? 'border-slate-700 text-slate-200' : 'border-slate-200 text-slate-700'
                }`}
                aria-label="Abrir menu"
              >
                <Menu className="h-4 w-4" />
              </button>
              <div className="min-w-0">
                <h1 className="text-sm sm:text-base font-extrabold tracking-tight truncate">
                  {currentNav.label} · Monitoria de Pagamentos
                </h1>
                <p className="text-[10px] text-slate-400 truncate">
                  Instituto Nacional de Acção Social (INAS, IP) · Pagamentos em Tempo Real
                </p>
              </div>
            </div>

            <div className="flex items-center gap-1.5 no-print shrink-0">
              {lastUpdated && (
                <div className="hidden md:block text-[10px] text-slate-400 mr-1">
                  Actualizado: <strong className="font-mono-num">{formatDateTime(lastUpdated)}</strong>
                </div>
              )}

              <button
                type="button"
                onClick={handleForceRefresh}
                disabled={loading}
                title="Actualizar dados de pagamentos"
                className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-semibold transition ${
                  darkMode
                    ? 'border-slate-700 bg-slate-800/80 text-slate-200 hover:border-emerald-500/50 hover:text-emerald-400'
                    : 'border-slate-200 bg-white text-slate-700 hover:border-emerald-300 hover:text-emerald-700'
                }`}
              >
                <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin text-emerald-500' : ''}`} />
                <span className="hidden sm:inline">Actualizar</span>
              </button>

              <button
                type="button"
                onClick={() => setDarkMode((d) => !d)}
                title={darkMode ? 'Mudar para Modo Claro' : 'Mudar para Modo Escuro'}
                className={`rounded-lg border p-1.5 transition ${
                  darkMode
                    ? 'border-slate-700 bg-slate-800/80 text-amber-400 hover:bg-slate-700'
                    : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-100'
                }`}
              >
                {darkMode ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
              </button>
            </div>
          </div>

          {/* Barra Fixa e Compacta de Filtros Seleccionados ao Fazer Scroll */}
          {showStickyFilters && (
            <div
              className={`no-print border-t px-3 sm:px-5 py-1.5 transition-colors ${
                darkMode
                  ? 'border-slate-800/85 bg-[#091224]/95'
                  : 'border-slate-200/80 bg-slate-50/95'
              }`}
            >
              <div className="flex items-center gap-2 max-w-[1800px] mx-auto">
                <div
                  className={`inline-flex items-center gap-1.5 shrink-0 text-[10.5px] font-bold ${
                    darkMode ? 'text-emerald-400' : 'text-emerald-700'
                  }`}
                >
                  <Filter className="h-3 w-3 shrink-0" />
                  <span className="hidden sm:inline">Filtros</span>
                  {activeChips.length > 0 && (
                    <span
                      className={`rounded-full px-1.5 py-0 text-[9.5px] font-mono-num ${
                        darkMode
                          ? 'bg-emerald-500/20 text-emerald-300'
                          : 'bg-emerald-100 text-emerald-800'
                      }`}
                    >
                      {activeChips.length}
                    </span>
                  )}
                </div>

                <span
                  className={`h-3.5 w-px shrink-0 ${
                    darkMode ? 'bg-slate-700/80' : 'bg-slate-300'
                  }`}
                />

                <div className="flex-1 min-w-0 flex items-center gap-1.5 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                  {activeChips.length > 0 ? (
                    activeChips.map((chip) => (
                      <button
                        key={chip.key}
                        type="button"
                        onClick={chip.clear}
                        title={`Remover filtro ${chip.category}: ${chip.value}`}
                        className={`group inline-flex items-center gap-1 shrink-0 whitespace-nowrap rounded-full border px-2 py-0.5 text-[10.5px] leading-tight transition ${
                          darkMode
                            ? 'border-emerald-500/35 bg-emerald-500/12 text-emerald-100 hover:border-rose-500/50 hover:bg-rose-500/20 hover:text-rose-200'
                            : 'border-emerald-200/90 bg-white text-slate-700 shadow-2xs hover:border-rose-300 hover:bg-rose-50 hover:text-rose-700'
                        }`}
                      >
                        <span className={darkMode ? 'text-emerald-400/80' : 'text-slate-400'}>
                          {chip.category}:
                        </span>
                        <span className="font-semibold">{chip.shortValue || chip.value}</span>
                        <X className="h-2.5 w-2.5 opacity-60 group-hover:opacity-100" />
                      </button>
                    ))
                  ) : (
                    <span className="text-[10.5px] text-slate-400 whitespace-nowrap">
                      Todos os períodos e territórios (sem filtros seleccionados)
                    </span>
                  )}
                </div>

                <div className="flex items-center gap-1 shrink-0">
                  {hasCustomFilters && (
                    <button
                      type="button"
                      onClick={handleResetFilters}
                      title="Limpar filtros"
                      className={`inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 text-[10px] font-semibold transition ${
                        darkMode
                          ? 'border-slate-700 bg-slate-800/80 text-slate-300 hover:border-rose-500/40 hover:text-rose-300'
                          : 'border-slate-200 bg-white text-slate-600 hover:border-rose-200 hover:text-rose-600'
                      }`}
                    >
                      <RotateCcw className="h-2.5 w-2.5" />
                      <span className="hidden md:inline">Limpar</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
                    title="Voltar à barra de filtros"
                    className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[10px] font-semibold transition ${
                      darkMode
                        ? 'border-emerald-500/35 bg-emerald-500/15 text-emerald-300 hover:bg-emerald-500/25'
                        : 'border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100'
                    }`}
                  >
                    <ChevronUp className="h-3 w-3" />
                    <span className="hidden sm:inline">Alterar</span>
                  </button>
                </div>
              </div>
            </div>
          )}
        </header>

        {/* Conteúdo Compacto */}
        <main className="flex-1 p-3 sm:p-4 space-y-3 max-w-[1800px] w-full mx-auto">
          <div ref={filterBarRef}>
            <FilterBar
              filters={filters}
              meta={filtersMeta}
              darkMode={darkMode}
              onChange={handleFilterChange}
              onReset={handleResetFilters}
            />
          </div>

          {error && (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-rose-500/40 bg-rose-500/10 p-4 text-xs text-rose-500">
              <div>
                <strong className="font-bold block text-sm">Não foi possível carregar os dados de pagamentos</strong>
                <span>{error}</span>
              </div>
              <button
                type="button"
                onClick={handleForceRefresh}
                className="rounded-xl bg-rose-600 px-3.5 py-1.5 font-semibold text-white hover:bg-rose-500"
              >
                Tentar Novamente
              </button>
            </div>
          )}

          {activePage === 'executive' && (
            <ExecutivePage
              data={execData}
              loading={loading}
              darkMode={darkMode}
              filters={filters}
              onFilterChange={handleFilterChange}
              onNavigate={setActivePage}
            />
          )}

          {activePage === 'geography' && (
            <GeographyPage
              data={geoData}
              loading={loading}
              darkMode={darkMode}
              filters={filters}
              onFilterChange={handleFilterChange}
            />
          )}

          {activePage === 'programs' && (
            <ProgramsPage
              data={progData}
              loading={loading}
              darkMode={darkMode}
              filters={filters}
              onFilterChange={handleFilterChange}
            />
          )}

          {activePage === 'operations' && (
            <OperationsPage
              opsData={opsData}
              provData={provData}
              loading={loading}
              darkMode={darkMode}
              filters={filters}
              onFilterChange={handleFilterChange}
              onOpenMap={setSelectedMapId}
            />
          )}

          {activePage === 'explorer' && (
            <ExplorerPage
              filters={filters}
              darkMode={darkMode}
              onOpenMap={setSelectedMapId}
            />
          )}

          <footer className="pt-4 pb-2 text-center text-[11px] text-slate-400 border-t border-slate-200/60 dark:border-slate-800/70">
            INAS, IP · Sistema de Monitoria de Pagamentos · República de Moçambique
          </footer>
        </main>
      </div>

      {/* Painel Lateral de Detalhe do Mapa e Beneficiários */}
      <MapDetailDrawer
        mapId={selectedMapId}
        darkMode={darkMode}
        onClose={() => setSelectedMapId(null)}
      />
    </div>
  );
}
