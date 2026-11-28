import { Router } from 'express';
import { query, SCHEMA } from '../db.js';
import { buildPaymentMapWhere, filterCacheKey, parseFilters } from '../filters.js';
import { ADJUSTED_PAID_SQL, cachedQuery, cleanText, normalizeProvinceName, shortDelegationName, titleCaseMoz } from '../utils.js';

const router = Router();

router.get('/', async (req, res) => {
  try {
    const filters = parseFilters(req);
    const cacheKey = filterCacheKey('providers', filters);

    const result = await cachedQuery(cacheKey, filters.refresh, async () => {
      const { whereSql, binds } = buildPaymentMapWhere(filters);
      const annualWhere = buildPaymentMapWhere(filters, { includeYear: false });

      const [pspRows, channelTrendRows, stationRows, failureReasonRows] = await Promise.all([
        // Desempenho por Provedor de Serviços de Pagamento (resolve também mapas PAYMENT_TYPE = 1 históricos com PSP em PMB)
        query<Record<string, unknown>>(
          `WITH resolved AS (
             SELECT
               pm.ID,
               NVL(pm.PAYMENT_TYPE, 0) AS PAYMENT_TYPE,
               CASE
                 WHEN pm.PAYMENT_TYPE = 1 THEN COALESCE(
                   pm.PAYMENT_SERVICE_PROVIDER_ID,
                   (SELECT MAX(pmb.PAYMENT_SERVICE_PROVIDER_ID)
                    FROM ${SCHEMA}.PAYMENT_MAP_BENEFICIARY pmb
                    WHERE pmb.PAYMENT_MAP_ID = pm.ID AND pmb.ACTIVE = 1 AND pmb.PAYMENT_SERVICE_PROVIDER_ID IS NOT NULL)
                 )
                 ELSE pm.PAYMENT_SERVICE_PROVIDER_ID
               END AS EFF_PSP_ID,
               NVL(pm.TOTAL_CASH, 0) AS TOTAL_CASH,
               ${ADJUSTED_PAID_SQL} AS PAID_VAL,
               NVL(pm.TOTAL_VALUE_NOT_PAID, 0) AS NOT_PAID_VAL,
               NVL(pm.NUMBER_OF_HOUSHOLDS, 0) AS HOUSEHOLDS,
               NVL(pm.TOTAL_HPM_SUCCESS_PAID, 0) AS PAID_HOUSEHOLDS,
               NVL(pm.TOTAL_HPM_NOT_PAID, 0) AS UNPAID_HOUSEHOLDS,
               pm.STATUS
             FROM ${SCHEMA}.PAYMENT_MAP pm
             LEFT JOIN ${SCHEMA}.TERRITORIAL_CLASSIFIER dist ON pm.DISTRICT_ID = dist.ID
             WHERE ${whereSql}
           )
           SELECT
             NVL(psp.ID, 0) AS PSP_ID,
             NVL(psp.NAME, 'Numerário (Delegações INAS)') AS PSP_NAME,
             psp.PSP_ALIAS,
             NVL(l.DESCRIPTION, 'Delegação / Directo') AS PSP_TYPE,
             SUM(CASE WHEN r.PAYMENT_TYPE = 1 THEN 1 ELSE 0 END) AS ELEC_MAPS,
             COUNT(*) AS MAPS,
             SUM(r.TOTAL_CASH) AS PROGRAMMED,
             SUM(r.PAID_VAL) AS PAID,
             SUM(r.NOT_PAID_VAL) AS NOT_PAID,
             SUM(r.HOUSEHOLDS) AS HOUSEHOLDS,
             SUM(r.PAID_HOUSEHOLDS) AS PAID_HOUSEHOLDS,
             SUM(r.UNPAID_HOUSEHOLDS) AS UNPAID_HOUSEHOLDS,
             SUM(CASE WHEN r.STATUS = 6 THEN 1 ELSE 0 END) AS RECONCILED_MAPS
           FROM resolved r
           LEFT JOIN ${SCHEMA}.PAYMENT_SERVICE_PROVIDER psp ON r.EFF_PSP_ID = psp.ID
           LEFT JOIN ${SCHEMA}.LOOKUP l ON psp.PAYMENT_SERVICE_PROVIDER_TYPE = l.ID
           GROUP BY NVL(psp.ID, 0), NVL(psp.NAME, 'Numerário (Delegações INAS)'), psp.PSP_ALIAS, NVL(l.DESCRIPTION, 'Delegação / Directo')
           ORDER BY CASE WHEN psp.PSP_ALIAS IS NOT NULL THEN 0 ELSE 1 END, PAID DESC, PROGRAMMED DESC`,
          binds
        ),

        // Evolução Valor Pago: Numerário (PAYMENT_TYPE = 0) vs Transferência Electrónica (PAYMENT_TYPE = 1)
        query<Record<string, number>>(
          `SELECT
             pm.YEAR,
             SUM(CASE WHEN NVL(pm.PAYMENT_TYPE, 0) = 0 THEN ${ADJUSTED_PAID_SQL} ELSE 0 END) AS MANUAL_VALUE,
             SUM(CASE WHEN pm.PAYMENT_TYPE = 1 THEN ${ADJUSTED_PAID_SQL} ELSE 0 END) AS ELECTRONIC_VALUE,
             SUM(CASE WHEN NVL(pm.PAYMENT_TYPE, 0) = 0 THEN 1 ELSE 0 END) AS MANUAL_MAPS,
             SUM(CASE WHEN pm.PAYMENT_TYPE = 1 THEN 1 ELSE 0 END) AS ELECTRONIC_MAPS,
             SUM(CASE WHEN pm.PAYMENT_TYPE = 1 THEN NVL(pm.TOTAL_HPM_SUCCESS_PAID, 0) ELSE 0 END) AS ELECTRONIC_HH,
             SUM(CASE WHEN NVL(pm.PAYMENT_TYPE, 0) = 0 THEN NVL(pm.TOTAL_HPM_SUCCESS_PAID, 0) ELSE 0 END) AS MANUAL_HH
           FROM ${SCHEMA}.PAYMENT_MAP pm
           LEFT JOIN ${SCHEMA}.TERRITORIAL_CLASSIFIER dist ON pm.DISTRICT_ID = dist.ID
           WHERE ${annualWhere.whereSql} AND pm.YEAR >= 2018
           GROUP BY pm.YEAR
           ORDER BY pm.YEAR`,
          annualWhere.binds
        ),

        // Top 25 Postos de Pagamento mais activos
        query<Record<string, unknown>>(
          `SELECT * FROM (
             SELECT
               ps.ID AS STATION_ID,
               ps.CODE,
               ps.DESCRIPTION,
               oc.DESCRIPTION AS DELEGATION,
               prov.DESCRIPTION AS PROVINCE,
               COUNT(*) AS MAPS,
               SUM(NVL(pm.TOTAL_CASH, 0)) AS PROGRAMMED,
               SUM(${ADJUSTED_PAID_SQL}) AS PAID,
               SUM(NVL(pm.NUMBER_OF_HOUSHOLDS, 0)) AS HOUSEHOLDS,
               SUM(NVL(pm.TOTAL_HPM_SUCCESS_PAID, 0)) AS PAID_HOUSEHOLDS,
               SUM(NVL(pm.TOTAL_HPM_NOT_PAID, 0)) AS UNPAID_HOUSEHOLDS
             FROM ${SCHEMA}.PAYMENT_MAP pm
             JOIN ${SCHEMA}.PAYMENT_STATION ps ON pm.PAYMENT_STATION_ID = ps.ID
             JOIN ${SCHEMA}.ORGANIC_CLASSIFIER oc ON pm.ORGANIC_CLASSIFIER_ID = oc.ID
             LEFT JOIN ${SCHEMA}.TERRITORIAL_CLASSIFIER dist ON pm.DISTRICT_ID = dist.ID
             LEFT JOIN ${SCHEMA}.TERRITORIAL_CLASSIFIER prov ON dist.PARENT_ID = prov.ID
             WHERE ${whereSql}
             GROUP BY ps.ID, ps.CODE, ps.DESCRIPTION, oc.DESCRIPTION, prov.DESCRIPTION
             ORDER BY PROGRAMMED DESC
           ) WHERE ROWNUM <= 25`,
          binds
        ),

        // Principais motivos de não pagamento (limitado de forma inteligente para alta performance)
        query<Record<string, unknown>>(
          `SELECT * FROM (
             SELECT
               UPPER(TRIM(NVL(pmb.REMARKS, 'SEM OBSERVAÇÃO'))) AS REASON,
               COUNT(*) AS CNT,
               SUM(NVL(pmb.CASH_TO_PAY, 0)) AS UNPAID_VALUE
             FROM ${SCHEMA}.PAYMENT_MAP_BENEFICIARY pmb
             JOIN ${SCHEMA}.PAYMENT_MAP pm ON pmb.PAYMENT_MAP_ID = pm.ID
             LEFT JOIN ${SCHEMA}.TERRITORIAL_CLASSIFIER dist ON pm.DISTRICT_ID = dist.ID
             WHERE ${whereSql}
               AND pmb.ACTIVE = 1
               AND pmb.PAYMENT_STATUS IN ('NOT_PAID', 'NO_RIGHT')
               AND pm.YEAR >= ${filters.year ? ':f_year' : '2025'}
             GROUP BY UPPER(TRIM(NVL(pmb.REMARKS, 'SEM OBSERVAÇÃO')))
             ORDER BY CNT DESC
           ) WHERE ROWNUM <= 12`,
          binds
        ),
      ]);

      const normalizeReason = (raw: string): string => {
        const s = cleanText(raw).toUpperCase();
        if (!s || s.includes('SEM OBSERVA')) return 'Sem Observação Registada';
        if (s.includes('AUSENT')) return 'Beneficiário Ausente';
        if (s.includes('FALEC') || s.includes('OBITO') || s.includes('MORREU')) return 'Óbito / Faleceu';
        if (s.includes('IRREGULAR')) return 'Situação Irregular';
        if (s.includes('CONTA') || s.includes('CARTEIRA') || s.includes('NUMERO')) return 'Erro de Conta / Carteira Móvel';
        if (s.includes('RECEPTOR')) return 'Receptor Principal / Substituto';
        if (s.includes('NAO PAGO') || s.includes('VALOR N PAGO')) return 'Não Pago (Genérico)';
        if (s.includes('DUPLIC')) return 'Registo Duplicado';
        return titleCaseMoz(s.slice(0, 60));
      };

      const reasonAgg = new Map<string, { reason: string; count: number; value: number }>();
      for (const r of failureReasonRows) {
        const label = normalizeReason(String(r.REASON || ''));
        const cur = reasonAgg.get(label) || { reason: label, count: 0, value: 0 };
        cur.count += Number(r.CNT || 0);
        cur.value += Number(r.UNPAID_VALUE || 0);
        reasonAgg.set(label, cur);
      }

      const providers = pspRows.map((p) => {
        const programmed = Number(p.PROGRAMMED || 0);
        const paid = Number(p.PAID || 0);
        const households = Number(p.HOUSEHOLDS || 0);
        const paidHouseholds = Number(p.PAID_HOUSEHOLDS || 0);
        const alias = p.PSP_ALIAS ? cleanText(String(p.PSP_ALIAS)) : null;
        return {
          id: Number(p.PSP_ID),
          name: cleanText(String(p.PSP_NAME || '')),
          alias,
          type: cleanText(String(p.PSP_TYPE || '')),
          isElectronic: Boolean(alias),
          maps: Number(p.MAPS || 0),
          programmed,
          paid,
          notPaid: Number(p.NOT_PAID || 0),
          households,
          paidHouseholds,
          unpaidHouseholds: Number(p.UNPAID_HOUSEHOLDS || 0),
          reconciledMaps: Number(p.RECONCILED_MAPS || 0),
          executionRate: programmed > 0 ? Math.round((paid / programmed) * 1000) / 10 : 0,
          successRate: households > 0 ? Math.round((paidHouseholds / households) * 1000) / 10 : 0,
        };
      });

      const channelTrend = channelTrendRows.map((t) => {
        const manualValue = Number(t.MANUAL_VALUE || 0);
        const electronicValue = Number(t.ELECTRONIC_VALUE || 0);
        const total = manualValue + electronicValue;
        return {
          year: Number(t.YEAR),
          manualValue,
          electronicValue,
          manualMaps: Number(t.MANUAL_MAPS || 0),
          electronicMaps: Number(t.ELECTRONIC_MAPS || 0),
          manualHouseholds: Number(t.MANUAL_HH || 0),
          electronicHouseholds: Number(t.ELECTRONIC_HH || 0),
          electronicShare: total > 0 ? Math.round((electronicValue / total) * 1000) / 10 : 0,
        };
      });

      const stations = stationRows.map((s) => {
        const programmed = Number(s.PROGRAMMED || 0);
        const paid = Number(s.PAID || 0);
        return {
          id: Number(s.STATION_ID),
          code: String(s.CODE || ''),
          name: titleCaseMoz(cleanText(String(s.DESCRIPTION || ''))),
          delegation: shortDelegationName(String(s.DELEGATION || '')),
          province: normalizeProvinceName(String(s.PROVINCE || '')),
          maps: Number(s.MAPS || 0),
          programmed,
          paid,
          households: Number(s.HOUSEHOLDS || 0),
          paidHouseholds: Number(s.PAID_HOUSEHOLDS || 0),
          unpaidHouseholds: Number(s.UNPAID_HOUSEHOLDS || 0),
          executionRate: programmed > 0 ? Math.round((paid / programmed) * 1000) / 10 : 0,
        };
      });

      const failureReasons = Array.from(reasonAgg.values()).sort((a, b) => b.count - a.count);

      return { providers, channelTrend, stations, failureReasons };
    });

    res.json({
      ...result.data,
      _meta: { fromCache: result.fromCache, cachedAt: result.cachedAt, queryMs: result.queryMs },
    });
  } catch (err: unknown) {
    console.error('[GET /api/providers]', err);
    res.status(500).json({ error: err instanceof Error ? err.message : String(err) });
  }
});

export default router;
