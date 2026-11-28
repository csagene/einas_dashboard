import { FilterState } from './types';

export function buildQueryParams(
  filters: FilterState,
  extra: Record<string, string | number | boolean | null | undefined> = {}
): string {
  const params = new URLSearchParams();
  const entries: Record<string, unknown> = { ...filters, ...extra };
  for (const [k, v] of Object.entries(entries)) {
    if (Array.isArray(v)) {
      if (v.length > 0) {
        params.set(k, v.join(','));
      }
    } else if (v !== null && v !== undefined && v !== '' && v !== false) {
      params.set(k, String(v === true ? '1' : v));
    }
  }
  const qs = params.toString();
  return qs ? `?${qs}` : '';
}

export async function apiFetch<T>(url: string, signal?: AbortSignal): Promise<T> {
  const res = await fetch(url, { signal });
  if (!res.ok) {
    let msg = `Erro HTTP ${res.status}`;
    try {
      const json = await res.json();
      if (json?.error) msg = json.error;
    } catch {
      // ignore json parse failure
    }
    throw new Error(msg);
  }
  return res.json() as Promise<T>;
}

/** Formatação financeira exacta em Meticais (MT), sem abreviações */
export function formatMT(value: number | null | undefined, decimals?: number): string {
  const v = Number(value || 0);
  const d = decimals !== undefined ? decimals : Math.abs(v - Math.round(v)) >= 0.005 ? 2 : 0;
  return (
    new Intl.NumberFormat('pt-MZ', {
      minimumFractionDigits: d,
      maximumFractionDigits: d,
    }).format(v) + ' MT'
  );
}

/** Formatação numérica inteira exacta, sem abreviações */
export function formatNumber(value: number | null | undefined): string {
  return new Intl.NumberFormat('pt-MZ').format(Math.round(Number(value || 0)));
}

export function formatPct(value: number | null | undefined, decimals = 1): string {
  return `${Number(value || 0).toLocaleString('pt-MZ', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  })}%`;
}

export function formatDate(value: string | null | undefined): string {
  if (!value) return '—';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return String(value);
  return new Intl.DateTimeFormat('pt-MZ', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  }).format(d);
}

export function formatDateTime(value: string | null | undefined): string {
  if (!value) return '—';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return String(value);
  return new Intl.DateTimeFormat('pt-MZ', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(d);
}
