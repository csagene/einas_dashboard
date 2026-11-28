import './env.js';

/**
 * Normalizadores de texto, estados, províncias e cache em memória com TTL.
 * Limpa caracteres corrompidos herdados da codificação WE8ISO8859P15 no Oracle.
 */

export function cleanText(value: string | null | undefined): string {
  if (!value) return '';
  let s = String(value).trim();
  // Reparar UTF-8 gravado erroneamente em colunas WE8ISO8859P15 / Latin1 no Oracle (ex: AcÃ§Ã£o -> Acção, Marï¿¿o -> Março)
  s = s
    .replace(/Ã§/g, 'ç')
    .replace(/Ã‡/g, 'Ç')
    .replace(/Ã£/g, 'ã')
    .replace(/Ãƒ/g, 'Ã')
    .replace(/Ã¡/g, 'á')
    .replace(/Ã\u0081/g, 'Á')
    .replace(/Ã /g, 'à')
    .replace(/Ã¢/g, 'â')
    .replace(/Ã©/g, 'é')
    .replace(/Ã‰/g, 'É')
    .replace(/Ãª/g, 'ê')
    .replace(/Ã\u00ad/g, 'í')
    .replace(/Ã­/g, 'í')
    .replace(/Ã³/g, 'ó')
    .replace(/Ãµ/g, 'õ')
    .replace(/Ã´/g, 'ô')
    .replace(/Ãº/g, 'ú')
    .replace(/SubsÃdio/gi, 'Subsídio')
    .replace(/ï¿¿/g, 'ç')
    .replace(/Mar[^\w\s,]{1,4}o/gi, 'Março');
  // Corrigir artefactos legados do e-INAS
  s = s
    .replace(/DELEGA[?\uFFFD]+O/gi, 'DELEGAÇÃO')
    .replace(/AC[?\uFFFD]+O/gi, 'ACÇÃO')
    .replace(/CRIAN[?\uFFFD]+A/gi, 'CRIANÇA')
    .replace(/EXTRAORDIN[?\uFFFD]+RIO/gi, 'EXTRAORDINÁRIO')
    .replace(/EMERG[?\uFFFD]+NCIA/gi, 'EMERGÊNCIA')
    .replace(/DESNUTRI[?\uFFFD]+O/gi, 'DESNUTRIÇÃO')
    .replace(/SERVI[?\uFFFD]+OS/gi, 'SERVIÇOS')
    .replace(/MAR[?\uFFFD]+O/gi, 'Março')
    .replace(/MANHI[?\uFFFD]+A/gi, 'MANHIÇA')
    .replace(/DISTRATAL/gi, 'DISTRITAL')
    .replace(/Delgacao/gi, 'Delegação')
    .replace(/Delegacao/gi, 'Delegação')
    .replace(/Subisiduo/gi, 'Subsídio')
    .replace(/\uFFFD/g, '')
    .replace(/\s+/g, ' ');
  return s.trim();
}

export function shortDelegationName(raw: string | null | undefined): string {
  const cleaned = cleanText(raw);
  if (!cleaned) return 'Não Especificada';
  const match = cleaned.match(/INSTITUTO NACIONAL DE AC[CÇ][AÃ]O SOCIAL\s+(DE|DA)\s+(.+)$/i);
  if (match) {
    const loc = titleCaseMoz(match[2]);
    const isProvincial = /PROVINCIAL/i.test(cleaned);
    return isProvincial ? `DP ${loc}` : `DD ${loc}`;
  }
  return cleaned;
}

export function fullCleanDelegationName(raw: string | null | undefined): string {
  const cleaned = cleanText(raw);
  if (!cleaned) return 'Não Especificada';
  const match = cleaned.match(/INSTITUTO NACIONAL DE AC[CÇ][AÃ]O SOCIAL\s+(DE|DA)\s+(.+)$/i);
  if (match) {
    const loc = titleCaseMoz(match[2]);
    const isProvincial = /PROVINCIAL/i.test(cleaned);
    const prep = match[1].toLowerCase();
    return `${isProvincial ? 'Delegação Provincial' : 'Delegação Distrital'} ${prep} ${loc}`;
  }
  return titleCaseMoz(cleaned);
}

export function normalizeProvinceName(raw: string | null | undefined): string {
  const cleaned = cleanText(raw).toUpperCase();
  if (!cleaned) return 'Não Especificada';
  if (cleaned.includes('CIDADE') && cleaned.includes('MAPUTO')) return 'Cidade de Maputo';
  if (cleaned.includes('MAPUTO')) return 'Maputo Província';
  if (cleaned.includes('CABO') && cleaned.includes('DELGADO')) return 'Cabo Delgado';
  if (cleaned.includes('NIASSA')) return 'Niassa';
  if (cleaned.includes('NAMPULA')) return 'Nampula';
  if (cleaned.includes('ZAMB')) return 'Zambézia';
  if (cleaned.includes('TETE')) return 'Tete';
  if (cleaned.includes('MANICA')) return 'Manica';
  if (cleaned.includes('SOFALA')) return 'Sofala';
  if (cleaned.includes('INHAMBANE')) return 'Inhambane';
  if (cleaned.includes('GAZA')) return 'Gaza';
  return titleCaseMoz(cleaned);
}

export function titleCaseMoz(str: string): string {
  const lowerWords = new Set(['de', 'da', 'do', 'das', 'dos', 'e', 'em', 'na', 'no']);
  return str
    .toLowerCase()
    .split(' ')
    .map((word, idx) => {
      if (!word) return '';
      if (idx > 0 && lowerWords.has(word)) return word;
      return word.charAt(0).toUpperCase() + word.slice(1);
    })
    .join(' ');
}

export const MAP_STATUS_LABELS: Record<number, string> = {
  0: 'Inicial',
  1: 'Final',
  2: 'Pendente de Autorização',
  3: 'Autorizado',
  4: 'Em Processamento',
  5: 'Processado',
  6: 'Reconciliado',
};

export const PAYMENT_TYPE_LABELS: Record<number, string> = {
  0: 'Numerário (Manual)',
  1: 'Transferência Electrónica',
  2: 'Transferência de Ficheiro',
};

export const BENEFICIARY_STATUS_LABELS: Record<string, string> = {
  PAID: 'Pago',
  NOT_PAID: 'Não Pago',
  NO_RIGHT: 'Sem Direito',
  PROCESS_PENDING: 'Pendente de Processamento',
  PROCESSING: 'Em Processamento',
  PROCESSED: 'Processado',
  REPROCESS_PENDING: 'Pendente de Reprocessamento',
  REPROCESSING: 'Em Reprocessamento',
};

export const MONTH_NAMES_PT: Record<number, string> = {
  1: 'Jan',
  2: 'Fev',
  3: 'Mar',
  4: 'Abr',
  5: 'Mai',
  6: 'Jun',
  7: 'Jul',
  8: 'Ago',
  9: 'Set',
  10: 'Out',
  11: 'Nov',
  12: 'Dez',
};

export const MONTH_FULL_PT: Record<number, string> = {
  1: 'Janeiro',
  2: 'Fevereiro',
  3: 'Março',
  4: 'Abril',
  5: 'Maio',
  6: 'Junho',
  7: 'Julho',
  8: 'Agosto',
  9: 'Setembro',
  10: 'Outubro',
  11: 'Novembro',
  12: 'Dezembro',
};

export const PROVINCE_ID_GROUPS: Record<string, number[]> = {
  'Cabo Delgado': [7807],
  'Cidade de Maputo': [721],
  'Gaza': [1563],
  'Inhambane': [2584],
  'Manica': [4924],
  'Maputo Província': [1, 22365],
  'Nampula': [9035],
  'Niassa': [7186],
  'Sofala': [806],
  'Tete': [3428],
  'Zambézia': [5726],
};

/**
 * Expressão SQL segura para o Valor Pago Ajustado em PAYMENT_MAP:
 * Corrige automaticamente a anomalia legada de escala 100x (ex.: PASD-DAG) onde
 * TOTAL_PAID_VALUE foi gravado multiplicado por 100 face ao TOTAL_CASH.
 */
export const ADJUSTED_PAID_SQL = `
  CASE
    WHEN NVL(pm.TOTAL_CASH, 0) > 0
     AND NVL(pm.TOTAL_PAID_VALUE, 0) > pm.TOTAL_CASH * 50
     AND ABS((pm.TOTAL_PAID_VALUE / pm.TOTAL_CASH) - 100) < 5
    THEN pm.TOTAL_PAID_VALUE / 100
    WHEN NVL(pm.TOTAL_CASH, 0) > 0
     AND NVL(pm.TOTAL_PAID_VALUE, 0) > pm.TOTAL_CASH
    THEN pm.TOTAL_CASH
    ELSE NVL(pm.TOTAL_PAID_VALUE, 0)
  END
`;

/**
 * Cache em memória com TTL para respostas instantâneas estilo PowerBI (5ms)
 */
interface CacheEntry<T> {
  data: T;
  expiresAt: number;
  createdAt: number;
}

class MemoryCache {
  private store = new Map<string, CacheEntry<unknown>>();
  private ttlMs: number;
  public hits = 0;
  public misses = 0;

  constructor(ttlSeconds = 120) {
    this.ttlMs = ttlSeconds * 1000;
  }

  get<T>(key: string): { data: T; cachedAt: number } | null {
    const entry = this.store.get(key);
    if (!entry) {
      this.misses++;
      return null;
    }
    if (Date.now() > entry.expiresAt) {
      this.store.delete(key);
      this.misses++;
      return null;
    }
    this.hits++;
    return { data: entry.data as T, cachedAt: entry.createdAt };
  }

  set<T>(key: string, data: T, customTtlSeconds?: number): void {
    const now = Date.now();
    this.store.set(key, {
      data,
      createdAt: now,
      expiresAt: now + (customTtlSeconds ? customTtlSeconds * 1000 : this.ttlMs),
    });
    // Evita crescimento infinito
    if (this.store.size > 400) {
      const oldestKey = this.store.keys().next().value;
      if (oldestKey) this.store.delete(oldestKey);
    }
  }

  clear(): void {
    this.store.clear();
  }

  stats() {
    return {
      size: this.store.size,
      hits: this.hits,
      misses: this.misses,
      hitRate: this.hits + this.misses > 0 ? Math.round((this.hits / (this.hits + this.misses)) * 1000) / 10 : 0,
      ttlSeconds: this.ttlMs / 1000,
    };
  }
}

export const cache = new MemoryCache(Number(process.env.CACHE_TTL_SECONDS || 120));

export async function cachedQuery<T>(
  key: string,
  forceRefresh: boolean,
  fetcher: () => Promise<T>,
  customTtlSeconds?: number
): Promise<{ data: T; fromCache: boolean; cachedAt: string; queryMs: number }> {
  const start = Date.now();
  if (!forceRefresh) {
    const hit = cache.get<T>(key);
    if (hit) {
      return {
        data: hit.data,
        fromCache: true,
        cachedAt: new Date(hit.cachedAt).toISOString(),
        queryMs: Date.now() - start,
      };
    }
  }
  const data = await fetcher();
  cache.set(key, data, customTtlSeconds);
  return {
    data,
    fromCache: false,
    cachedAt: new Date().toISOString(),
    queryMs: Date.now() - start,
  };
}
