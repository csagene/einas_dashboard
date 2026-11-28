import { Router } from 'express';
import { query, queryOne, SCHEMA } from '../db.js';
import { buildPaymentMapWhere, filterCacheKey, parseFilters } from '../filters.js';
import {
  ADJUSTED_PAID_SQL,
  cachedQuery,
  cleanText,
  MAP_STATUS_LABELS,
  normalizeProvinceName,
  PAYMENT_TYPE_LABELS,
  shortDelegationName,
} from '../utils.js';

const router = Router();

router.get('/', async (req, res) => {
  try {
    const filters = parseFilters(req);
    const cacheKey = filterCacheKey('operations', filters);

    const result = await cachedQuery(cacheKey, filters.refresh, async () => {
      const { whereSql, binds } = buildPaymentMapWhere(filters);

      const [
        pipelineRow,
        fundComplianceRows,
        paymentComplianceRows,
        advanceRows,
        availabilityRows,
        slaRow,
        bottlenecksRows,
      ] = await Promise.all([
        // Pipeline completo de fluxo de trabalho
        queryOne<Record<string, number>>(
          `SELECT
             COUNT(*) AS TOTAL_MAPS,
             SUM(NVL(pm.TOTAL_CASH, 0)) AS TOTAL_VALUE,
             SUM(CASE WHEN pm.STATUS >= 1 THEN 1 ELSE 0 END) AS FINALIZED_MAPS,
             SUM(CASE WHEN pm.STATUS >= 1 THEN NVL(pm.TOTAL_CASH, 0) ELSE 0 END) AS FINALIZED_VALUE,
             COUNT(DISTINCT pfr.PAYMENT_MAP_ID) AS FUND_REQ_MAPS,
             SUM(CASE WHEN pfr.ID IS NOT NULL THEN NVL(pm.TOTAL_CASH, 0) ELSE 0 END) AS FUND_REQ_VALUE,
             COUNT(DISTINCT CASE WHEN pfr.AVAILABLE_VALUE_PERCENTAGE > 0 THEN pfr.PAYMENT_MAP_ID END) AS FUNDS_AVAIL_MAPS,
             SUM(CASE WHEN pfr.AVAILABLE_VALUE_PERCENTAGE > 0 THEN NVL(pm.TOTAL_CASH, 0) ELSE 0 END) AS FUNDS_AVAIL_VALUE,
             SUM(CASE WHEN pm.STATUS IN (3, 4, 5, 6) THEN 1 ELSE 0 END) AS AUTHORIZED_OR_BEYOND,
             COUNT(DISTINCT CASE WHEN p.ID IS NOT NULL THEN pm.ID END) AS PAYMENT_RECORDED_MAPS,
             SUM(CASE WHEN pm.STATUS = 6 THEN 1 ELSE 0 END) AS RECONCILED_MAPS,
             SUM(CASE WHEN pm.STATUS = 6 THEN ${ADJUSTED_PAID_SQL} ELSE 0 END) AS RECONCILED_VALUE
           FROM ${SCHEMA}.PAYMENT_MAP pm
           LEFT JOIN ${SCHEMA}.TERRITORIAL_CLASSIFIER dist ON pm.DISTRICT_ID = dist.ID
           LEFT JOIN ${SCHEMA}.PAYMENT_FUND_REQUEST pfr ON pfr.PAYMENT_MAP_ID = pm.ID AND pfr.ACTIVE = 1
           LEFT JOIN ${SCHEMA}.PAYMENT p ON p.PAYMENT_FUND_REQUEST_ID = pfr.ID AND p.ACTIVE = 1
           WHERE ${whereSql}`,
          binds
        ),

        // Conformidade de Requisições de Fundos
        query<Record<string, unknown>>(
          `SELECT
             pfrc.STATUS AS REQ_COMPLIANCE_STATUS,
             NVL(pfrc.AVAILABL_FUND_COMPLIANC_STATUS, 'UNDEFINED') AS AVAIL_COMPLIANCE_STATUS,
             COUNT(*) AS CNT,
             SUM(NVL(pm.TOTAL_CASH, 0)) AS TOTAL_VALUE
           FROM ${SCHEMA}.PAYMENT_MAP pm
           JOIN ${SCHEMA}.PAYMENT_FUND_REQUEST pfr ON pfr.PAYMENT_MAP_ID = pm.ID AND pfr.ACTIVE = 1
           JOIN ${SCHEMA}.PAYMENT_FUND_REQUEST_COMPLIANC pfrc ON pfrc.PAYMENT_FUND_REQUEST_ID = pfr.ID AND pfrc.ACTIVE = 1
           LEFT JOIN ${SCHEMA}.TERRITORIAL_CLASSIFIER dist ON pm.DISTRICT_ID = dist.ID
           WHERE ${whereSql}
           GROUP BY pfrc.STATUS, NVL(pfrc.AVAILABL_FUND_COMPLIANC_STATUS, 'UNDEFINED')`,
          binds
        ),

        // Conformidade de Reconciliação (PAYMENT_COMPLIANCE)
        query<Record<string, number>>(
          `SELECT
             pc.STATUS,
             COUNT(*) AS CNT,
             SUM(NVL(pm.TOTAL_CASH, 0)) AS TOTAL_VALUE,
             SUM(${ADJUSTED_PAID_SQL}) AS PAID_VALUE
           FROM ${SCHEMA}.PAYMENT_MAP pm
           JOIN ${SCHEMA}.PAYMENT_FUND_REQUEST pfr ON pfr.PAYMENT_MAP_ID = pm.ID AND pfr.ACTIVE = 1
           JOIN ${SCHEMA}.PAYMENT p ON p.PAYMENT_FUND_REQUEST_ID = pfr.ID AND p.ACTIVE = 1
           JOIN ${SCHEMA}.PAYMENT_COMPLIANCE pc ON pc.PAYMENT_ID = p.ID AND pc.ACTIVE = 1
           LEFT JOIN ${SCHEMA}.TERRITORIAL_CLASSIFIER dist ON pm.DISTRICT_ID = dist.ID
           WHERE ${whereSql}
           GROUP BY pc.STATUS`,
          binds
        ),

        // Pagamentos Antecipados vs Normais
        query<Record<string, unknown>>(
          `SELECT
             NVL(pm.PAYMENT_CATEGORY, 'NORMAL_PAYMENT') AS CATEGORY,
             NVL(pm.ADVANCE_PAYMENT_AUTHORIZATION, 'N/A') AS AUTH_STATUS,
             COUNT(*) AS MAPS,
             SUM(NVL(pm.TOTAL_CASH, 0)) AS PROGRAMMED,
             SUM(${ADJUSTED_PAID_SQL}) AS PAID
           FROM ${SCHEMA}.PAYMENT_MAP pm
           LEFT JOIN ${SCHEMA}.TERRITORIAL_CLASSIFIER dist ON pm.DISTRICT_ID = dist.ID
           WHERE ${whereSql}
           GROUP BY NVL(pm.PAYMENT_CATEGORY, 'NORMAL_PAYMENT'), NVL(pm.ADVANCE_PAYMENT_AUTHORIZATION, 'N/A')
           ORDER BY MAPS DESC`,
          binds
        ),

        // Percentagem de Disponibilização de Fundos (0%, 50%, 100%, outros)
        query<Record<string, number>>(
          `SELECT
             NVL(pfr.AVAILABLE_VALUE_PERCENTAGE, 0) AS PCT,
             COUNT(*) AS CNT,
             SUM(NVL(pm.TOTAL_CASH, 0)) AS TOTAL_VALUE
           FROM ${SCHEMA}.PAYMENT_MAP pm
           JOIN ${SCHEMA}.PAYMENT_FUND_REQUEST pfr ON pfr.PAYMENT_MAP_ID = pm.ID AND pfr.ACTIVE = 1
           LEFT JOIN ${SCHEMA}.TERRITORIAL_CLASSIFIER dist ON pm.DISTRICT_ID = dist.ID
           WHERE ${whereSql}
           GROUP BY NVL(pfr.AVAILABLE_VALUE_PERCENTAGE, 0)
           ORDER BY PCT DESC`,
          binds
        ),

        // SLA: Tempos médios em dias entre criação -> requisição -> reconciliação
        queryOne<Record<string, number>>(
          `SELECT
             ROUND(AVG(CASE WHEN pm.PAYMENT_AUTHORIZATION_DATE IS NOT NULL AND pm.CREATION_DATE IS NOT NULL
               THEN CAST(pm.PAYMENT_AUTHORIZATION_DATE AS DATE) - CAST(pm.CREATION_DATE AS DATE) END), 1) AS AVG_DAYS_TO_AUTH,
             ROUND(AVG(CASE WHEN pm.STATUS = 6 AND pm.UPDATE_DATE IS NOT NULL AND pm.CREATION_DATE IS NOT NULL
               THEN CAST(pm.UPDATE_DATE AS DATE) - CAST(pm.CREATION_DATE AS DATE) END), 1) AS AVG_DAYS_TO_RECONCILE,
             ROUND(AVG(CASE WHEN pfr.CREATION_DATE IS NOT NULL AND pm.CREATION_DATE IS NOT NULL
               THEN CAST(pfr.CREATION_DATE AS DATE) - CAST(pm.CREATION_DATE AS DATE) END), 1) AS AVG_DAYS_TO_FUND_REQ,
             SUM(CASE WHEN pm.STATUS IN (0, 1, 2, 3, 4, 5) AND pm.CREATION_DATE < SYSDATE - 30 THEN 1 ELSE 0 END) AS STALLED_OVER_30D,
             SUM(CASE WHEN pm.STATUS IN (0, 1, 2, 3, 4, 5) AND pm.CREATION_DATE < SYSDATE - 30 THEN NVL(pm.TOTAL_CASH, 0) ELSE 0 END) AS STALLED_VALUE_30D
           FROM ${SCHEMA}.PAYMENT_MAP pm
           LEFT JOIN ${SCHEMA}.TERRITORIAL_CLASSIFIER dist ON pm.DISTRICT_ID = dist.ID
           LEFT JOIN ${SCHEMA}.PAYMENT_FUND_REQUEST pfr ON pfr.PAYMENT_MAP_ID = pm.ID AND pfr.ACTIVE = 1
           WHERE ${whereSql}`,
          binds
        ),

        // Top 30 Gargalos Operacionais (Mapas não reconciliados de maior valor / pendentes)
        query<Record<string, unknown>>(
          `SELECT * FROM (
             SELECT
               pm.ID,
               pm.CODE,
               pm.YEAR,
               pm.MONTH,
               pm.STATUS,
               NVL(pm.PAYMENT_TYPE, 0) AS PAYMENT_TYPE,
               pm.PAYMENT_CATEGORY,
               pm.ADVANCE_PAYMENT_AUTHORIZATION,
               pm.NUMBER_OF_HOUSHOLDS,
               NVL(pm.TOTAL_CASH, 0) AS TOTAL_CASH,
               pm.CREATION_DATE,
               ROUND(SYSDATE - CAST(pm.CREATION_DATE AS DATE)) AS DAYS_OPEN,
               sp.ACRONYM AS PROGRAM,
               oc.DESCRIPTION AS DELEGATION,
               prov.DESCRIPTION AS PROVINCE
             FROM ${SCHEMA}.PAYMENT_MAP pm
             JOIN ${SCHEMA}.SOCIAL_PROGRAM sp ON pm.SOCIAL_PROGRAM_ID = sp.ID
             JOIN ${SCHEMA}.ORGANIC_CLASSIFIER oc ON pm.ORGANIC_CLASSIFIER_ID = oc.ID
             LEFT JOIN ${SCHEMA}.TERRITORIAL_CLASSIFIER dist ON pm.DISTRICT_ID = dist.ID
             LEFT JOIN ${SCHEMA}.TERRITORIAL_CLASSIFIER prov ON dist.PARENT_ID = prov.ID
             WHERE ${whereSql} AND pm.STATUS IN (0, 1, 2, 3, 4, 5)
             ORDER BY NVL(pm.TOTAL_CASH, 0) DESC
           ) WHERE ROWNUM <= 30`,
          binds
        ),
      ]);

      const complianceLabel = (code: number) =>
        code === 2 ? 'Conforme' : code === 1 ? 'Não Conforme' : 'Pendente / Indefinida';

      const availLabel = (s: string) =>
        s === 'COMPLIANT' ? 'Conforme' : s === 'NON_COMPLIANT' ? 'Não Conforme' : 'Pendente';

      return {
        pipeline: [
          {
            stage: 'Mapas Criados',
            maps: Number(pipelineRow?.TOTAL_MAPS || 0),
            value: Number(pipelineRow?.TOTAL_VALUE || 0),
          },
          {
            stage: 'Mapas Finalizados',
            maps: Number(pipelineRow?.FINALIZED_MAPS || 0),
            value: Number(pipelineRow?.FINALIZED_VALUE || 0),
          },
          {
            stage: 'Fundos Requisitados',
            maps: Number(pipelineRow?.FUND_REQ_MAPS || 0),
            value: Number(pipelineRow?.FUND_REQ_VALUE || 0),
          },
          {
            stage: 'Fundos Disponibilizados',
            maps: Number(pipelineRow?.FUNDS_AVAIL_MAPS || 0),
            value: Number(pipelineRow?.FUNDS_AVAIL_VALUE || 0),
          },
          {
            stage: 'Registo de Pagamento',
            maps: Number(pipelineRow?.PAYMENT_RECORDED_MAPS || 0),
            value: Number(pipelineRow?.RECONCILED_VALUE || 0),
          },
          {
            stage: 'Reconciliados',
            maps: Number(pipelineRow?.RECONCILED_MAPS || 0),
            value: Number(pipelineRow?.RECONCILED_VALUE || 0),
          },
        ],
        fundCompliance: fundComplianceRows.map((r) => ({
          reqStatus: complianceLabel(Number(r.REQ_COMPLIANCE_STATUS)),
          availStatus: availLabel(String(r.AVAIL_COMPLIANCE_STATUS || 'UNDEFINED')),
          count: Number(r.CNT || 0),
          value: Number(r.TOTAL_VALUE || 0),
        })),
        paymentCompliance: paymentComplianceRows.map((r) => ({
          status: Number(r.STATUS),
          label: complianceLabel(Number(r.STATUS)),
          count: Number(r.CNT || 0),
          programmed: Number(r.TOTAL_VALUE || 0),
          paid: Number(r.PAID_VALUE || 0),
        })),
        advancePayments: advanceRows.map((r) => ({
          category: String(r.CATEGORY) === 'ADVANCE_PAYMENT' ? 'Pagamento Antecipado' : 'Pagamento Normal',
          rawCategory: String(r.CATEGORY),
          authStatus:
            String(r.AUTH_STATUS) === 'AUTHORIZED'
              ? 'Autorizado'
              : String(r.AUTH_STATUS) === 'AUTHORIZATION_PENDING'
                ? 'Pendente de Autorização'
                : String(r.AUTH_STATUS) === 'NOT_AUTHORIZED'
                  ? 'Não Autorizado'
                  : 'N/A',
          maps: Number(r.MAPS || 0),
          programmed: Number(r.PROGRAMMED || 0),
          paid: Number(r.PAID || 0),
        })),
        fundAvailability: availabilityRows.map((r) => ({
          percentage: Number(r.PCT || 0),
          label: `${Number(r.PCT || 0)}% Disponibilizado`,
          count: Number(r.CNT || 0),
          value: Number(r.TOTAL_VALUE || 0),
        })),
        sla: {
          avgDaysToFundReq: Math.max(0, Number(slaRow?.AVG_DAYS_TO_FUND_REQ || 0)),
          avgDaysToAuth: Math.max(0, Number(slaRow?.AVG_DAYS_TO_AUTH || 0)),
          avgDaysToReconcile: Math.max(0, Number(slaRow?.AVG_DAYS_TO_RECONCILE || 0)),
          stalledOver30Days: Number(slaRow?.STALLED_OVER_30D || 0),
          stalledValueOver30Days: Number(slaRow?.STALLED_VALUE_30D || 0),
        },
        bottlenecks: bottlenecksRows.map((b) => ({
          id: Number(b.ID),
          code: String(b.CODE || ''),
          year: Number(b.YEAR),
          month: cleanText(String(b.MONTH || '')),
          status: Number(b.STATUS),
          statusLabel: MAP_STATUS_LABELS[Number(b.STATUS)] || String(b.STATUS),
          paymentTypeLabel: PAYMENT_TYPE_LABELS[Number(b.PAYMENT_TYPE)] || 'Numerário',
          category: String(b.PAYMENT_CATEGORY || 'NORMAL_PAYMENT'),
          households: Number(b.NUMBER_OF_HOUSHOLDS || 0),
          totalCash: Number(b.TOTAL_CASH || 0),
          creationDate: b.CREATION_DATE,
          daysOpen: Math.max(0, Number(b.DAYS_OPEN || 0)),
          program: cleanText(String(b.PROGRAM || '')),
          delegation: shortDelegationName(String(b.DELEGATION || '')),
          province: normalizeProvinceName(String(b.PROVINCE || '')),
        })),
      };
    });

    res.json({
      ...result.data,
      _meta: { fromCache: result.fromCache, cachedAt: result.cachedAt, queryMs: result.queryMs },
    });
  } catch (err: unknown) {
    console.error('[GET /api/operations]', err);
    res.status(500).json({ error: err instanceof Error ? err.message : String(err) });
  }
});

export default router;
