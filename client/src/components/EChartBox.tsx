import React, { useEffect, useRef, useState } from 'react';
import * as echarts from 'echarts';
import { Download, Maximize2, Minimize2, Sparkles } from 'lucide-react';
import { MOZAMBIQUE_GEOJSON } from '../data/mozambiqueGeo';

let mapRegistered = false;
function ensureMozMapRegistered() {
  if (!mapRegistered) {
    echarts.registerMap('mozambique', MOZAMBIQUE_GEOJSON as never);
    mapRegistered = true;
  }
}

interface EChartBoxProps {
  title?: string;
  subtitle?: string;
  badge?: string;
  option: echarts.EChartsCoreOption;
  height?: number | string;
  darkMode: boolean;
  loading?: boolean;
  empty?: boolean;
  emptyMessage?: string;
  registerMozMap?: boolean;
  onChartClick?: (params: Record<string, unknown>) => void;
  headerRight?: React.ReactNode;
  className?: string;
  noCard?: boolean;
}

export const EChartBox: React.FC<EChartBoxProps> = ({
  title,
  subtitle,
  badge,
  option,
  height = 320,
  darkMode,
  loading = false,
  empty = false,
  emptyMessage = 'Sem dados disponíveis para os filtros selecionados.',
  registerMozMap = false,
  onChartClick,
  headerRight,
  className = '',
  noCard = false,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const modalContainerRef = useRef<HTMLDivElement>(null);
  const chartRef = useRef<echarts.ECharts | null>(null);
  const modalChartRef = useRef<echarts.ECharts | null>(null);
  const [focused, setFocused] = useState(false);

  if (registerMozMap) {
    ensureMozMapRegistered();
  }

  // Main chart lifecycle
  useEffect(() => {
    const el = containerRef.current;
    if (!el || empty) return;

    if (!chartRef.current) {
      chartRef.current = echarts.init(el, undefined, { renderer: 'canvas' });
    }
    const instance = chartRef.current;
    instance.setOption(option, { notMerge: true, lazyUpdate: true });

    const clickHandler = (params: unknown) => {
      if (onChartClick) onChartClick(params as Record<string, unknown>);
    };
    instance.off('click');
    if (onChartClick) {
      instance.on('click', clickHandler);
    }

    const observer = new ResizeObserver(() => {
      instance.resize();
    });
    observer.observe(el);

    return () => {
      observer.disconnect();
    };
  }, [option, empty, darkMode, onChartClick]);

  useEffect(() => {
    return () => {
      if (chartRef.current) {
        chartRef.current.dispose();
        chartRef.current = null;
      }
    };
  }, []);

  // Fullscreen Focus Mode chart
  useEffect(() => {
    if (!focused) {
      if (modalChartRef.current) {
        modalChartRef.current.dispose();
        modalChartRef.current = null;
      }
      return;
    }
    const timer = setTimeout(() => {
      const el = modalContainerRef.current;
      if (!el) return;
      modalChartRef.current = echarts.init(el, undefined, { renderer: 'canvas' });
      modalChartRef.current.setOption(option, { notMerge: true });
      if (onChartClick) {
        modalChartRef.current.on('click', (p: unknown) => onChartClick(p as Record<string, unknown>));
      }
      modalChartRef.current.resize();
    }, 60);

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setFocused(false);
    };
    window.addEventListener('keydown', onKeyDown);

    return () => {
      clearTimeout(timer);
      window.removeEventListener('keydown', onKeyDown);
      if (modalChartRef.current) {
        modalChartRef.current.dispose();
        modalChartRef.current = null;
      }
    };
  }, [focused, option, onChartClick]);

  const handleDownloadPng = () => {
    const inst = focused ? modalChartRef.current : chartRef.current;
    if (!inst) return;
    const url = inst.getDataURL({
      type: 'png',
      pixelRatio: 2,
      backgroundColor: darkMode ? '#0d1526' : '#ffffff',
    });
    const link = document.createElement('a');
    link.href = url;
    link.download = `INAS_Pagamentos_${(title || 'grafico').replace(/[^a-zA-Z0-9_-]/g, '_')}.png`;
    link.click();
  };

  const chartBody = (
    <div className="relative w-full" style={{ height }}>
      {loading && (
        <div
          className={`absolute inset-0 z-10 flex flex-col items-center justify-center rounded-xl backdrop-blur-[2px] ${
            darkMode ? 'bg-slate-900/60' : 'bg-white/70'
          }`}
        >
          <div className="h-8 w-8 animate-spin rounded-full border-2 border-emerald-500 border-t-transparent" />
          <span className="mt-2 text-xs font-medium text-slate-400">A carregar dados de pagamentos…</span>
        </div>
      )}
      {empty && !loading ? (
        <div className="flex h-full flex-col items-center justify-center text-center px-4">
          <Sparkles className="h-7 w-7 text-slate-400/60 mb-2" />
          <p className="text-sm font-medium text-slate-500 dark:text-slate-400">{emptyMessage}</p>
        </div>
      ) : (
        <div ref={containerRef} className="h-full w-full" />
      )}
    </div>
  );

  if (noCard) return chartBody;

  return (
    <>
      <div
        className={`bi-card rounded-2xl border p-3.5 sm:p-4 flex flex-col ${
          darkMode
            ? 'bg-[#0d1526]/95 border-slate-800/90 shadow-lg shadow-black/20'
            : 'bg-white border-slate-200/80 shadow-sm shadow-slate-200/50'
        } ${className}`}
      >
        {(title || headerRight) && (
          <div
            title={subtitle || undefined}
            className="mb-2 flex items-center justify-between gap-2 min-h-[26px]"
          >
            <div className="flex items-center gap-1.5 min-w-0">
              {title && (
                <h3
                  className={`text-xs sm:text-[13.5px] font-bold tracking-tight truncate ${
                    darkMode ? 'text-slate-100' : 'text-slate-800'
                  }`}
                >
                  {title}
                </h3>
              )}
              {badge && (
                <span
                  className={`inline-flex shrink-0 whitespace-nowrap items-center rounded-md px-1.5 py-0.5 text-[10px] font-semibold ${
                    darkMode
                      ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/25'
                      : 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                  }`}
                >
                  {badge}
                </span>
              )}
            </div>

            <div className="flex items-center gap-1 shrink-0 no-print">
              {headerRight}
              <button
                type="button"
                onClick={handleDownloadPng}
                title="Guardar imagem do gráfico"
                className={`rounded-md p-1 transition-colors ${
                  darkMode
                    ? 'text-slate-400 hover:bg-slate-800 hover:text-emerald-400'
                    : 'text-slate-400 hover:bg-slate-100 hover:text-emerald-700'
                }`}
              >
                <Download className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setFocused(true)}
                title="Expandir gráfico"
                className={`rounded-md p-1 transition-colors ${
                  darkMode
                    ? 'text-slate-400 hover:bg-slate-800 hover:text-emerald-400'
                    : 'text-slate-400 hover:bg-slate-100 hover:text-emerald-700'
                }`}
              >
                <Maximize2 className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        )}
        <div className="flex-1">{chartBody}</div>
      </div>

      {/* Modal de Gráfico Expandido */}
      {focused && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 sm:p-8 backdrop-blur-sm"
          onClick={() => setFocused(false)}
        >
          <div
            className={`relative flex h-[85vh] w-full max-w-6xl flex-col rounded-2xl border p-5 sm:p-6 shadow-2xl ${
              darkMode ? 'bg-[#0d1526] border-slate-700' : 'bg-white border-slate-200'
            }`}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-4 flex items-center justify-between gap-4 border-b pb-3 border-slate-200 dark:border-slate-800">
              <div>
                <h2 className={`text-lg font-bold ${darkMode ? 'text-white' : 'text-slate-900'}`}>
                  {title || 'Visualização Alargada'}
                </h2>
                {subtitle && (
                  <p className={`text-xs ${darkMode ? 'text-slate-400' : 'text-slate-500'}`}>{subtitle}</p>
                )}
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleDownloadPng}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-500 transition"
                >
                  <Download className="h-3.5 w-3.5" /> Guardar Imagem
                </button>
                <button
                  type="button"
                  onClick={() => setFocused(false)}
                  className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                    darkMode
                      ? 'bg-slate-800 text-slate-200 hover:bg-slate-700'
                      : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                  }`}
                >
                  <Minimize2 className="h-3.5 w-3.5" /> Fechar
                </button>
              </div>
            </div>
            <div ref={modalContainerRef} className="flex-1 w-full min-h-0" />
          </div>
        </div>
      )}
    </>
  );
};
