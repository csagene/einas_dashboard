import { Request } from 'express';
import { PROVINCE_ID_GROUPS } from './utils.js';

export interface DashboardFilters {
  year?: number | null;
  months: number[];
  province?: string | null;
  delegationId?: number | null;
  districtId?: number | null;
  programId?: number | null;
  paymentType?: number | null;
  status?: number | null;
  category?: string | null;
  pspId?: number | null;
  fundSourceId?: number | null;
  search?: string | null;
  refresh: boolean;
}

export function parseFilters(req: Request): DashboardFilters {
  const q = req.query;
  const toNum = (v: unknown): number | null => {
    if (v === undefined || v === null || v === '' || v === 'all') return null;
    const n = Number(v);
    return Number.isFinite(n) ? n : null;
  };
  const toStr = (v: unknown): string | null => {
    if (v === undefined || v === null || v === '' || v === 'all') return null;
    return String(v).trim();
  };

  // Suporta múltiplos meses (months=1,2,3) ou mês único (month=3)
  const monthSet = new Set<number>();
  const rawMonths = q.months ?? q.month;
  if (rawMonths !== undefined && rawMonths !== null && rawMonths !== '' && rawMonths !== 'all') {
    const parts = Array.isArray(rawMonths)
      ? rawMonths.flatMap((x) => String(x).split(','))
      : String(rawMonths).split(',');
    for (const part of parts) {
      const n = Number(part.trim());
      if (Number.isInteger(n) && n >= 1 && n <= 12) {
        monthSet.add(n);
      }
    }
  }
  const months = Array.from(monthSet).sort((a, b) => a - b);

  return {
    year: toNum(q.year),
    months,
    province: toStr(q.province),
    delegationId: toNum(q.delegationId),
    districtId: toNum(q.districtId),
    programId: toNum(q.programId),
    paymentType: toNum(q.paymentType),
    status: toNum(q.status),
    category: toStr(q.category),
    pspId: toNum(q.pspId),
    fundSourceId: toNum(q.fundSourceId),
    search: toStr(q.search),
    refresh: q.refresh === '1' || q.refresh === 'true',
  };
}

export function filterCacheKey(prefix: string, f: DashboardFilters, extra = ''): string {
  const { refresh: _r, ...rest } = f;
  return `${prefix}:${JSON.stringify(rest)}:${extra}`;
}

/**
 * Constrói cláusula WHERE + binds parametrizados para queries centradas em PAYMENT_MAP (alias pm)
 * que façam JOIN com TERRITORIAL_CLASSIFIER dist (pm.DISTRICT_ID = dist.ID)
 */
export function buildPaymentMapWhere(
  filters: DashboardFilters,
  options: { includeYear?: boolean; includeMonth?: boolean; districtAlias?: string } = {}
): { whereSql: string; binds: Record<string, unknown> } {
  const includeYear = options.includeYear !== false;
  const includeMonth = options.includeMonth !== false;
  const distAlias = options.districtAlias || 'dist';
  const clauses: string[] = ['pm.ACTIVE = 1'];
  const binds: Record<string, unknown> = {};

  if (includeYear && filters.year) {
    clauses.push('pm.YEAR = :f_year');
    binds.f_year = filters.year;
  }

  if (filters.province) {
    const ids = PROVINCE_ID_GROUPS[filters.province];
    if (ids && ids.length === 1) {
      clauses.push(`${distAlias}.PARENT_ID = :f_prov_0`);
      binds.f_prov_0 = ids[0];
    } else if (ids && ids.length > 1) {
      const ph = ids.map((_, i) => `:f_prov_${i}`).join(', ');
      clauses.push(`${distAlias}.PARENT_ID IN (${ph})`);
      ids.forEach((id, i) => {
        binds[`f_prov_${i}`] = id;
      });
    }
  }

  if (filters.delegationId) {
    clauses.push('pm.ORGANIC_CLASSIFIER_ID = :f_deleg');
    binds.f_deleg = filters.delegationId;
  }

  if (filters.districtId) {
    clauses.push('pm.DISTRICT_ID = :f_dist');
    binds.f_dist = filters.districtId;
  }

  if (filters.programId) {
    clauses.push('pm.SOCIAL_PROGRAM_ID = :f_prog');
    binds.f_prog = filters.programId;
  }

  if (filters.paymentType !== null && filters.paymentType !== undefined) {
    if (filters.paymentType === 1) {
      clauses.push('pm.PAYMENT_TYPE = 1');
    } else {
      clauses.push('NVL(pm.PAYMENT_TYPE, 0) = 0');
    }
  }

  if (filters.status !== null && filters.status !== undefined) {
    clauses.push('pm.STATUS = :f_status');
    binds.f_status = filters.status;
  }

  if (filters.pspId) {
    clauses.push(
      `(pm.PAYMENT_SERVICE_PROVIDER_ID = :f_psp OR (pm.PAYMENT_TYPE = 1 AND pm.PAYMENT_SERVICE_PROVIDER_ID IS NULL AND EXISTS (SELECT 1 FROM INAS.PAYMENT_MAP_BENEFICIARY pmb_psp WHERE pmb_psp.PAYMENT_MAP_ID = pm.ID AND pmb_psp.ACTIVE = 1 AND pmb_psp.PAYMENT_SERVICE_PROVIDER_ID = :f_psp)))`
    );
    binds.f_psp = filters.pspId;
  }

  if (filters.fundSourceId) {
    clauses.push('pm.FUND_SOURCE_ID = :f_fs');
    binds.f_fs = filters.fundSourceId;
  }

  if (includeMonth && filters.months && filters.months.length > 0 && filters.months.length < 12) {
    const monthNames = [
      '', 'JANEIRO', 'FEVEREIRO', 'MAR', 'ABRIL', 'MAIO', 'JUNHO',
      'JULHO', 'AGOSTO', 'SETEMBRO', 'OUTUBRO', 'NOVEMBRO', 'DEZEMBRO',
    ];
    const monthClauses: string[] = [];
    filters.months.forEach((m, idx) => {
      const token = monthNames[m];
      if (token) {
        const key = `f_month_${idx}`;
        monthClauses.push(`UPPER(pm.MONTH) LIKE :${key}`);
        binds[key] = `%${token}%`;
      }
    });
    if (monthClauses.length > 0) {
      clauses.push(`(${monthClauses.join(' OR ')})`);
    }
  }

  if (filters.search) {
    clauses.push('UPPER(pm.CODE) LIKE :f_search');
    binds.f_search = `%${filters.search.toUpperCase()}%`;
  }

  return { whereSql: clauses.join(' AND '), binds };
}

/**
 * Constrói cláusula WHERE para queries centradas em TARGET_GROUP_PAYMENT_REPORT (alias tg)
 * fazendo JOIN opcional com PAYMENT_MAP pm e TERRITORIAL_CLASSIFIER dist
 */
export function buildTargetGroupWhere(
  filters: DashboardFilters,
  options: { includeYear?: boolean; includeMonth?: boolean } = {}
): { whereSql: string; binds: Record<string, unknown> } {
  const includeYear = options.includeYear !== false;
  const includeMonth = options.includeMonth !== false;
  const clauses: string[] = ['tg.ACTIVE = 1'];
  const binds: Record<string, unknown> = {};

  if (includeYear && filters.year) {
    clauses.push('tg.YEAR = :t_year');
    binds.t_year = filters.year;
  }
  if (includeMonth && filters.months && filters.months.length > 0 && filters.months.length < 12) {
    const ph = filters.months.map((_, i) => `:t_month_${i}`).join(', ');
    clauses.push(`tg.MONTH IN (${ph})`);
    filters.months.forEach((m, i) => {
      binds[`t_month_${i}`] = m;
    });
  }
  if (filters.delegationId) {
    clauses.push('tg.ORGANIC_ID = :t_deleg');
    binds.t_deleg = filters.delegationId;
  }
  if (filters.districtId) {
    clauses.push('tg.DISTRICT_ID = :t_dist');
    binds.t_dist = filters.districtId;
  }
  if (filters.province) {
    const ids = PROVINCE_ID_GROUPS[filters.province];
    if (ids && ids.length === 1) {
      clauses.push('dist.PARENT_ID = :t_prov_0');
      binds.t_prov_0 = ids[0];
    } else if (ids && ids.length > 1) {
      const ph = ids.map((_, i) => `:t_prov_${i}`).join(', ');
      clauses.push(`dist.PARENT_ID IN (${ph})`);
      ids.forEach((id, i) => {
        binds[`t_prov_${i}`] = id;
      });
    }
  }
  if (filters.programId) {
    clauses.push('pm.SOCIAL_PROGRAM_ID = :t_prog');
    binds.t_prog = filters.programId;
  }
  if (filters.paymentType !== null && filters.paymentType !== undefined) {
    if (filters.paymentType === 1) {
      clauses.push('pm.PAYMENT_TYPE = 1');
    } else {
      clauses.push('NVL(pm.PAYMENT_TYPE, 0) = 0');
    }
  }
  if (filters.status !== null && filters.status !== undefined) {
    clauses.push('pm.STATUS = :t_status');
    binds.t_status = filters.status;
  }
  if (filters.pspId) {
    clauses.push(
      `(pm.PAYMENT_SERVICE_PROVIDER_ID = :t_psp OR (pm.PAYMENT_TYPE = 1 AND pm.PAYMENT_SERVICE_PROVIDER_ID IS NULL AND EXISTS (SELECT 1 FROM INAS.PAYMENT_MAP_BENEFICIARY pmb_psp WHERE pmb_psp.PAYMENT_MAP_ID = pm.ID AND pmb_psp.ACTIVE = 1 AND pmb_psp.PAYMENT_SERVICE_PROVIDER_ID = :t_psp)))`
    );
    binds.t_psp = filters.pspId;
  }
  if (filters.fundSourceId) {
    clauses.push('pm.FUND_SOURCE_ID = :t_fs');
    binds.t_fs = filters.fundSourceId;
  }

  return { whereSql: clauses.join(' AND '), binds };
}

/**
 * Indica se o filtro actual é suficientemente selectivo para consulta directa de género em tempo real
 * sobre PAYMENT_MAP_BENEFICIARY -> HOUSEHOLD_BENEFICIARY -> HOUSEHOLD_PERSON (via índice único NUIB).
 * Retorna true sempre que houver um ano seleccionado ou qualquer filtro activo.
 */
export function canUseDirectGenderQuery(filters: DashboardFilters): boolean {
  return Boolean(
    filters.year ||
      filters.province ||
      filters.delegationId ||
      filters.districtId ||
      filters.programId ||
      filters.paymentType === 1 ||
      filters.pspId ||
      filters.fundSourceId ||
      (filters.months && filters.months.length > 0) ||
      (filters.status !== null && filters.status !== undefined)
  );
}

/**
 * Extrai o mês (1..12) a partir da coluna textual pm.MONTH (ex.: 'Janeiro', 'Março, Abril')
 * com fallback para a data de criação do mapa.
 */
export const PM_MONTH_NUM_SQL = `
  CASE
    WHEN UPPER(pm.MONTH) LIKE '%JANEIRO%' THEN 1
    WHEN UPPER(pm.MONTH) LIKE '%FEVEREIRO%' THEN 2
    WHEN UPPER(pm.MONTH) LIKE '%MAR%' THEN 3
    WHEN UPPER(pm.MONTH) LIKE '%ABRIL%' THEN 4
    WHEN UPPER(pm.MONTH) LIKE '%MAIO%' THEN 5
    WHEN UPPER(pm.MONTH) LIKE '%JUNHO%' THEN 6
    WHEN UPPER(pm.MONTH) LIKE '%JULHO%' THEN 7
    WHEN UPPER(pm.MONTH) LIKE '%AGOSTO%' THEN 8
    WHEN UPPER(pm.MONTH) LIKE '%SETEMBRO%' THEN 9
    WHEN UPPER(pm.MONTH) LIKE '%OUTUBRO%' THEN 10
    WHEN UPPER(pm.MONTH) LIKE '%NOVEMBRO%' THEN 11
    WHEN UPPER(pm.MONTH) LIKE '%DEZEMBRO%' THEN 12
    ELSE EXTRACT(MONTH FROM pm.CREATION_DATE)
  END
`;
