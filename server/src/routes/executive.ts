import { Router } from 'express';
import { query, queryOne, SCHEMA } from '../db.js';
import {
  buildPaymentMapWhere,
  buildTargetGroupWhere,
  canUseDirectGenderQuery,
  filterCacheKey,
  parseFilters,
  PM_MONTH_NUM_SQL,
} from '../filters.js';
import {
  ADJUSTED_PAID_SQL,
  cachedQuery,
  cleanText,
  MAP_STATUS_LABELS,
  MONTH_NAMES_PT,
  normalizeProvinceName,
  PAYMENT_TYPE_LABELS,
  shortDelegationName,
} from '../utils.js';

const router = Router();

router.get('/', async (req, res) => {
  try {
    const filters = parseFilters(req);
    const cacheKey = filterCacheKey('executive', filters);

    const result = await cachedQuery(cacheKey, filters.refresh, async () => {
      const { whereSql, binds } = buildPaymentMapWhere(filters);
      const prevFilters = filters.year ? { ...filters, year: filters.year - 1 } : null;
      const prevWhere = prevFilters ? buildPaymentMapWhere(prevFilters) : null;
      const tgWhere = buildTargetGroupWhere(filters);
      const tgMonthlyWhere = buildTargetGroupWhere(filters, { includeMonth: false });
      const pmMonthlyWhere = buildPaymentMapWhere(filters, { includeMonth: false });
      const annualWhere = buildPaymentMapWhere(filters, { includeYear: false });
      const useDirectGender = canUseDirectGenderQuery(filters);

      const [
        kpiRow,
        prevKpiRow,
        directGenderRow,
        tgMetaRow,
        monthlyTgRows,
        monthlyPmRows,
        annualRows,
        provinceRows,
        programRows,
        channelRows,
        providerRows,
        statusRows,
        delegationRows,
        pipelineRow,
      ] = await Promise.all([
        // 1. KPIs principais de PAYMENT_MAP (PAYMENT_TYPE = 1 -> Transferência Electrónica, conforme PaymentMapType.java)
        queryOne<Record<string, number>>(
          `SELECT
             COUNT(*) AS TOTAL_MAPS,
             SUM(NVL(pm.TOTAL_CASH, 0)) AS TOTAL_PROGRAMMED,
             SUM(${ADJUSTED_PAID_SQL}) AS TOTAL_PAID,
             SUM(NVL(pm.TOTAL_PAID_VALUE, 0)) AS TOTAL_PAID_RAW,
             SUM(NVL(pm.TOTAL_VALUE_NOT_PAID, 0)) AS TOTAL_NOT_PAID,
             SUM(NVL(pm.NUMBER_OF_HOUSHOLDS, 0)) AS TOTAL_HOUSEHOLDS,
             SUM(NVL(pm.TOTAL_HPM_SUCCESS_PAID, 0)) AS PAID_HOUSEHOLDS,
             SUM(NVL(pm.TOTAL_HPM_NOT_PAID, 0)) AS UNPAID_HOUSEHOLDS,
             SUM(NVL(pm.TOTAL_HPM_NO_RIGHT, 0)) AS NO_RIGHT_HOUSEHOLDS,
             SUM(CASE WHEN pm.STATUS = 6 THEN 1 ELSE 0 END) AS RECONCILED_MAPS,
             SUM(CASE WHEN pm.STATUS = 2 THEN 1 ELSE 0 END) AS PENDING_AUTH_MAPS,
             SUM(CASE WHEN pm.STATUS IN (3, 4, 5) THEN 1 ELSE 0 END) AS IN_PROGRESS_MAPS,
             SUM(CASE WHEN pm.STATUS IN (0, 1) THEN 1 ELSE 0 END) AS DRAFT_OR_FINAL_MAPS,
             SUM(CASE WHEN pm.PAYMENT_TYPE = 1 THEN 1 ELSE 0 END) AS ELECTRONIC_MAPS,
             SUM(CASE WHEN pm.PAYMENT_TYPE = 1 THEN ${ADJUSTED_PAID_SQL} ELSE 0 END) AS ELECTRONIC_PAID,
             SUM(CASE WHEN NVL(pm.PAYMENT_TYPE, 0) = 0 THEN ${ADJUSTED_PAID_SQL} ELSE 0 END) AS MANUAL_PAID,
             SUM(CASE WHEN pm.PAYMENT_TYPE = 1 THEN NVL(pm.TOTAL_CASH, 0) ELSE 0 END) AS ELECTRONIC_VALUE,
             SUM(CASE WHEN pm.PAYMENT_CATEGORY = 'ADVANCE_PAYMENT' THEN 1 ELSE 0 END) AS ADVANCE_MAPS,
             SUM(CASE WHEN NVL(pm.TOTAL_CASH, 0) > 0 AND NVL(pm.TOTAL_PAID_VALUE, 0) > pm.TOTAL_CASH * 1.05 THEN 1 ELSE 0 END) AS ANOMALY_MAPS
           FROM ${SCHEMA}.PAYMENT_MAP pm
           LEFT JOIN ${SCHEMA}.TERRITORIAL_CLASSIFIER dist ON pm.DISTRICT_ID = dist.ID
           WHERE ${whereSql}`,
          binds
        ),

        // 2. KPIs do ano anterior (YoY)
        prevWhere
          ? queryOne<Record<string, number>>(
              `SELECT
                 COUNT(*) AS TOTAL_MAPS,
                 SUM(NVL(pm.TOTAL_CASH, 0)) AS TOTAL_PROGRAMMED,
                 SUM(${ADJUSTED_PAID_SQL}) AS TOTAL_PAID,
                 SUM(NVL(pm.NUMBER_OF_HOUSHOLDS, 0)) AS TOTAL_HOUSEHOLDS,
                 SUM(NVL(pm.TOTAL_HPM_SUCCESS_PAID, 0)) AS PAID_HOUSEHOLDS,
                 SUM(CASE WHEN pm.STATUS = 6 THEN 1 ELSE 0 END) AS RECONCILED_MAPS
               FROM ${SCHEMA}.PAYMENT_MAP pm
               LEFT JOIN ${SCHEMA}.TERRITORIAL_CLASSIFIER dist ON pm.DISTRICT_ID = dist.ID
               WHERE ${prevWhere.whereSql}`,
              prevWhere.binds
            )
          : Promise.resolve(null),

        // 3a. Desagregação EXACTA por Género via PAYMENT_MAP_BENEFICIARY -> HOUSEHOLD_BENEFICIARY -> HOUSEHOLD_PERSON (índice único NUIB)
        // Garante 100% de cobertura em TODOS os programas, provedores e transferências electrónicas (PAYMENT_TYPE = 1)
        useDirectGender
          ? queryOne<Record<string, number>>(
              `WITH agg AS (
                 SELECT pmb.HOUSEHOLD_BENEFICIARY_ID,
                        COUNT(*) AS ALL_CNT,
                        SUM(CASE WHEN pmb.PAYMENT_STATUS = 'PAID' THEN 1 ELSE 0 END) AS PAID_CNT
                 FROM ${SCHEMA}.PAYMENT_MAP pm
                 JOIN ${SCHEMA}.PAYMENT_MAP_BENEFICIARY pmb ON pmb.PAYMENT_MAP_ID = pm.ID AND pmb.ACTIVE = 1
                 LEFT JOIN ${SCHEMA}.TERRITORIAL_CLASSIFIER dist ON pm.DISTRICT_ID = dist.ID
                 WHERE ${whereSql}
                 GROUP BY pmb.HOUSEHOLD_BENEFICIARY_ID
               )
               SELECT
                 SUM(CASE WHEN UPPER(hp.GENDER) = 'M' THEN agg.PAID_CNT ELSE 0 END) AS MEN_PAID,
                 SUM(CASE WHEN UPPER(hp.GENDER) = 'F' THEN agg.PAID_CNT ELSE 0 END) AS WOMEN_PAID,
                 SUM(CASE WHEN UPPER(hp.GENDER) = 'M' THEN agg.ALL_CNT ELSE 0 END) AS MEN_ALL,
                 SUM(CASE WHEN UPPER(hp.GENDER) = 'F' THEN agg.ALL_CNT ELSE 0 END) AS WOMEN_ALL
               FROM agg
               JOIN ${SCHEMA}.HOUSEHOLD_BENEFICIARY hb ON agg.HOUSEHOLD_BENEFICIARY_ID = hb.ID
               LEFT JOIN ${SCHEMA}.HOUSEHOLD_PERSON hp ON hb.MAIN_RECEIVER_NUIB = hp.NUIB`,
              binds
            )
          : queryOne<Record<string, number>>(
              `WITH elec_agg AS (
                 SELECT pmb.HOUSEHOLD_BENEFICIARY_ID,
                        COUNT(*) AS ALL_CNT,
                        SUM(CASE WHEN pmb.PAYMENT_STATUS = 'PAID' THEN 1 ELSE 0 END) AS PAID_CNT
                 FROM ${SCHEMA}.PAYMENT_MAP pm
                 JOIN ${SCHEMA}.PAYMENT_MAP_BENEFICIARY pmb ON pmb.PAYMENT_MAP_ID = pm.ID AND pmb.ACTIVE = 1
                 WHERE pm.ACTIVE = 1 AND pm.PAYMENT_TYPE = 1
                 GROUP BY pmb.HOUSEHOLD_BENEFICIARY_ID
               )
               SELECT
                 SUM(CASE WHEN UPPER(hp.GENDER) = 'M' THEN elec_agg.PAID_CNT ELSE 0 END) AS MEN_PAID,
                 SUM(CASE WHEN UPPER(hp.GENDER) = 'F' THEN elec_agg.PAID_CNT ELSE 0 END) AS WOMEN_PAID,
                 SUM(CASE WHEN UPPER(hp.GENDER) = 'M' THEN elec_agg.ALL_CNT ELSE 0 END) AS MEN_ALL,
                 SUM(CASE WHEN UPPER(hp.GENDER) = 'F' THEN elec_agg.ALL_CNT ELSE 0 END) AS WOMEN_ALL
               FROM elec_agg
               JOIN ${SCHEMA}.HOUSEHOLD_BENEFICIARY hb ON elec_agg.HOUSEHOLD_BENEFICIARY_ID = hb.ID
               LEFT JOIN ${SCHEMA}.HOUSEHOLD_PERSON hp ON hb.MAIN_RECEIVER_NUIB = hp.NUIB`
            ),

        // 3b. Métricas complementares (incluídos/excluídos/membros e cobertura de género para "Todos os Anos")
        queryOne<Record<string, number>>(
          `SELECT
             SUM(NVL(tg.MEN, 0)) AS MEN,
             SUM(NVL(tg.WOMEN, 0)) AS WOMEN,
             SUM(NVL(tg.INCLUDED_BENEFICIARIES, 0)) AS INCLUDED_BEN,
             SUM(NVL(tg.EXCLUDED_BENEFICIARIES, 0)) AS EXCLUDED_BEN,
             SUM(NVL(tg.PROCESSED_MEMBERS, 0)) AS PROCESSED_MEMBERS,
             SUM(NVL(tg.PAID_MEMBERS, 0)) AS PAID_MEMBERS,
             COUNT(DISTINCT tg.PAYMENT_MAP_ID) AS TG_MAPS
           FROM ${SCHEMA}.TARGET_GROUP_PAYMENT_REPORT tg
           JOIN ${SCHEMA}.PAYMENT_MAP pm ON tg.PAYMENT_MAP_ID = pm.ID AND pm.ACTIVE = 1
           LEFT JOIN ${SCHEMA}.TERRITORIAL_CLASSIFIER dist ON tg.DISTRICT_ID = dist.ID
           WHERE ${tgWhere.whereSql}`,
          tgWhere.binds
        ),

        // 4a. Evolução Mensal (Jan-Dez) via TARGET_GROUP_PAYMENT_REPORT
        query<Record<string, number>>(
          `SELECT
             tg.MONTH,
             SUM(NVL(tg.PROCESSED_TOTAL_VALUE, 0)) AS PROGRAMMED,
             SUM(NVL(tg.PAID_TOTAL_VALUE, 0)) AS PAID,
             SUM(NVL(tg.UNPAID_TOTAL_VALUE, 0)) AS UNPAID,
             SUM(NVL(tg.PROCESSED_BENEFICIARIES, 0)) AS BENEFICIARIES,
             SUM(NVL(tg.PAID_BENEFICIARIES, 0)) AS PAID_BENEFICIARIES,
             SUM(NVL(tg.UNPAID_BENEFICIARIES, 0)) AS UNPAID_BENEFICIARIES,
             SUM(NVL(tg.MEN, 0)) AS MEN,
             SUM(NVL(tg.WOMEN, 0)) AS WOMEN,
             COUNT(DISTINCT tg.PAYMENT_MAP_ID) AS MAPS
           FROM ${SCHEMA}.TARGET_GROUP_PAYMENT_REPORT tg
           JOIN ${SCHEMA}.PAYMENT_MAP pm ON tg.PAYMENT_MAP_ID = pm.ID AND pm.ACTIVE = 1
           LEFT JOIN ${SCHEMA}.TERRITORIAL_CLASSIFIER dist ON tg.DISTRICT_ID = dist.ID
           WHERE ${tgMonthlyWhere.whereSql} AND tg.MONTH BETWEEN 1 AND 12
           GROUP BY tg.MONTH
           ORDER BY tg.MONTH`,
          tgMonthlyWhere.binds
        ),

        // 4b. Evolução Mensal directa de PAYMENT_MAP (fallback garantido para Electrónico, Provedores e programas fora de TG)
        query<Record<string, number>>(
          `SELECT
             ${PM_MONTH_NUM_SQL} AS MONTH,
             SUM(NVL(pm.TOTAL_CASH, 0)) AS PROGRAMMED,
             SUM(${ADJUSTED_PAID_SQL}) AS PAID,
             SUM(NVL(pm.TOTAL_VALUE_NOT_PAID, 0)) AS UNPAID,
             SUM(NVL(pm.NUMBER_OF_HOUSHOLDS, 0)) AS BENEFICIARIES,
             SUM(NVL(pm.TOTAL_HPM_SUCCESS_PAID, 0)) AS PAID_BENEFICIARIES,
             SUM(NVL(pm.TOTAL_HPM_NOT_PAID, 0)) AS UNPAID_BENEFICIARIES,
             COUNT(*) AS MAPS
           FROM ${SCHEMA}.PAYMENT_MAP pm
           LEFT JOIN ${SCHEMA}.TERRITORIAL_CLASSIFIER dist ON pm.DISTRICT_ID = dist.ID
           WHERE ${pmMonthlyWhere.whereSql}
           GROUP BY ${PM_MONTH_NUM_SQL}
           ORDER BY 1`,
          pmMonthlyWhere.binds
        ),

        // 5. Série histórica anual (2018-2026)
        query<Record<string, number>>(
          `SELECT
             pm.YEAR,
             COUNT(*) AS MAPS,
             SUM(NVL(pm.TOTAL_CASH, 0)) AS PROGRAMMED,
             SUM(${ADJUSTED_PAID_SQL}) AS PAID,
             SUM(NVL(pm.TOTAL_VALUE_NOT_PAID, 0)) AS NOT_PAID,
             SUM(NVL(pm.NUMBER_OF_HOUSHOLDS, 0)) AS HOUSEHOLDS,
             SUM(NVL(pm.TOTAL_HPM_SUCCESS_PAID, 0)) AS PAID_HOUSEHOLDS,
             SUM(CASE WHEN pm.PAYMENT_TYPE = 1 THEN 1 ELSE 0 END) AS ELECTRONIC_MAPS
           FROM ${SCHEMA}.PAYMENT_MAP pm
           LEFT JOIN ${SCHEMA}.TERRITORIAL_CLASSIFIER dist ON pm.DISTRICT_ID = dist.ID
           WHERE ${annualWhere.whereSql} AND pm.YEAR >= 2018
           GROUP BY pm.YEAR
           ORDER BY pm.YEAR`,
          annualWhere.binds
        ),

        // 6. Distribuição por Província (Mapa de Moçambique)
        query<Record<string, unknown>>(
          `SELECT
             prov.DESCRIPTION AS PROVINCE_DESC,
             COUNT(*) AS MAPS,
             SUM(NVL(pm.TOTAL_CASH, 0)) AS PROGRAMMED,
             SUM(${ADJUSTED_PAID_SQL}) AS PAID,
             SUM(NVL(pm.TOTAL_VALUE_NOT_PAID, 0)) AS NOT_PAID,
             SUM(NVL(pm.NUMBER_OF_HOUSHOLDS, 0)) AS HOUSEHOLDS,
             SUM(NVL(pm.TOTAL_HPM_SUCCESS_PAID, 0)) AS PAID_HOUSEHOLDS,
             SUM(NVL(pm.TOTAL_HPM_NOT_PAID, 0)) AS UNPAID_HOUSEHOLDS,
             SUM(CASE WHEN pm.STATUS = 6 THEN 1 ELSE 0 END) AS RECONCILED_MAPS
           FROM ${SCHEMA}.PAYMENT_MAP pm
           LEFT JOIN ${SCHEMA}.TERRITORIAL_CLASSIFIER dist ON pm.DISTRICT_ID = dist.ID
           LEFT JOIN ${SCHEMA}.TERRITORIAL_CLASSIFIER prov ON dist.PARENT_ID = prov.ID
           WHERE ${whereSql}
           GROUP BY prov.DESCRIPTION`,
          binds
        ),

        // 7. Distribuição por Programa Social
        query<Record<string, unknown>>(
          `SELECT
             sp.ID AS PROGRAM_ID,
             sp.ACRONYM,
             sp.DESCRIPTION,
             COUNT(*) AS MAPS,
             SUM(NVL(pm.TOTAL_CASH, 0)) AS PROGRAMMED,
             SUM(${ADJUSTED_PAID_SQL}) AS PAID,
             SUM(NVL(pm.TOTAL_VALUE_NOT_PAID, 0)) AS NOT_PAID,
             SUM(NVL(pm.NUMBER_OF_HOUSHOLDS, 0)) AS HOUSEHOLDS,
             SUM(NVL(pm.TOTAL_HPM_SUCCESS_PAID, 0)) AS PAID_HOUSEHOLDS,
             SUM(NVL(pm.TOTAL_HPM_NOT_PAID, 0)) AS UNPAID_HOUSEHOLDS,
             SUM(CASE WHEN pm.STATUS = 6 THEN 1 ELSE 0 END) AS RECONCILED_MAPS
           FROM ${SCHEMA}.PAYMENT_MAP pm
           JOIN ${SCHEMA}.SOCIAL_PROGRAM sp ON pm.SOCIAL_PROGRAM_ID = sp.ID
           LEFT JOIN ${SCHEMA}.TERRITORIAL_CLASSIFIER dist ON pm.DISTRICT_ID = dist.ID
           WHERE ${whereSql}
           GROUP BY sp.ID, sp.ACRONYM, sp.DESCRIPTION
           ORDER BY PAID DESC, PROGRAMMED DESC`,
          binds
        ),

        // 8. Distribuição por Modalidade (PAYMENT_TYPE = 0 Numerário vs PAYMENT_TYPE = 1 Transferência Electrónica)
        query<Record<string, number>>(
          `SELECT
             CASE WHEN pm.PAYMENT_TYPE = 1 THEN 1 ELSE 0 END AS PAYMENT_TYPE,
             COUNT(*) AS MAPS,
             SUM(NVL(pm.TOTAL_CASH, 0)) AS PROGRAMMED,
             SUM(${ADJUSTED_PAID_SQL}) AS PAID,
             SUM(NVL(pm.TOTAL_VALUE_NOT_PAID, 0)) AS NOT_PAID,
             SUM(NVL(pm.NUMBER_OF_HOUSHOLDS, 0)) AS HOUSEHOLDS,
             SUM(NVL(pm.TOTAL_HPM_SUCCESS_PAID, 0)) AS PAID_HOUSEHOLDS
           FROM ${SCHEMA}.PAYMENT_MAP pm
           LEFT JOIN ${SCHEMA}.TERRITORIAL_CLASSIFIER dist ON pm.DISTRICT_ID = dist.ID
           WHERE ${whereSql} AND NVL(pm.PAYMENT_TYPE, 0) >= 0
           GROUP BY CASE WHEN pm.PAYMENT_TYPE = 1 THEN 1 ELSE 0 END
           ORDER BY PAID DESC`,
          binds
        ),

        // 8b. Divisão por Provedor de Pagamento (resolve também provedores históricos de PAYMENT_TYPE = 1 em PMB)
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
                 ELSE NULL
               END AS EFF_PSP_ID,
               NVL(pm.TOTAL_CASH, 0) AS TOTAL_CASH,
               ${ADJUSTED_PAID_SQL} AS PAID_VAL,
               NVL(pm.TOTAL_VALUE_NOT_PAID, 0) AS NOT_PAID_VAL,
               NVL(pm.NUMBER_OF_HOUSHOLDS, 0) AS HOUSEHOLDS,
               NVL(pm.TOTAL_HPM_SUCCESS_PAID, 0) AS PAID_HOUSEHOLDS,
               NVL(pm.TOTAL_HPM_NOT_PAID, 0) AS UNPAID_HOUSEHOLDS
             FROM ${SCHEMA}.PAYMENT_MAP pm
             LEFT JOIN ${SCHEMA}.TERRITORIAL_CLASSIFIER dist ON pm.DISTRICT_ID = dist.ID
             WHERE ${whereSql}
           )
           SELECT
             CASE WHEN r.PAYMENT_TYPE = 1 THEN NVL(psp.ID, 0) ELSE 0 END AS PSP_ID,
             CASE
               WHEN r.PAYMENT_TYPE = 1 THEN NVL(psp.NAME, 'Transferência Electrónica (Outro)')
               ELSE 'Numerário (Delegações INAS)'
             END AS PSP_NAME,
             CASE WHEN r.PAYMENT_TYPE = 1 THEN psp.PSP_ALIAS ELSE NULL END AS PSP_ALIAS,
             CASE WHEN r.PAYMENT_TYPE = 1 THEN 1 ELSE 0 END AS IS_ELECTRONIC,
             COUNT(*) AS MAPS,
             SUM(r.TOTAL_CASH) AS PROGRAMMED,
             SUM(r.PAID_VAL) AS PAID,
             SUM(r.NOT_PAID_VAL) AS NOT_PAID,
             SUM(r.HOUSEHOLDS) AS HOUSEHOLDS,
             SUM(r.PAID_HOUSEHOLDS) AS PAID_HOUSEHOLDS,
             SUM(r.UNPAID_HOUSEHOLDS) AS UNPAID_HOUSEHOLDS
           FROM resolved r
           LEFT JOIN ${SCHEMA}.PAYMENT_SERVICE_PROVIDER psp ON r.EFF_PSP_ID = psp.ID
           GROUP BY
             CASE WHEN r.PAYMENT_TYPE = 1 THEN NVL(psp.ID, 0) ELSE 0 END,
             CASE
               WHEN r.PAYMENT_TYPE = 1 THEN NVL(psp.NAME, 'Transferência Electrónica (Outro)')
               ELSE 'Numerário (Delegações INAS)'
             END,
             CASE WHEN r.PAYMENT_TYPE = 1 THEN psp.PSP_ALIAS ELSE NULL END,
             CASE WHEN r.PAYMENT_TYPE = 1 THEN 1 ELSE 0 END
           ORDER BY IS_ELECTRONIC DESC, PAID DESC, PROGRAMMED DESC`,
          binds
        ),

        // 9. Distribuição por Estado do Mapa
        query<Record<string, number>>(
          `SELECT
             pm.STATUS,
             COUNT(*) AS MAPS,
             SUM(NVL(pm.TOTAL_CASH, 0)) AS PROGRAMMED,
             SUM(${ADJUSTED_PAID_SQL}) AS PAID,
             SUM(NVL(pm.NUMBER_OF_HOUSHOLDS, 0)) AS HOUSEHOLDS
           FROM ${SCHEMA}.PAYMENT_MAP pm
           LEFT JOIN ${SCHEMA}.TERRITORIAL_CLASSIFIER dist ON pm.DISTRICT_ID = dist.ID
           WHERE ${whereSql}
           GROUP BY pm.STATUS
           ORDER BY pm.STATUS`,
          binds
        ),

        // 10. Top 12 Delegações por Valor Pago
        query<Record<string, unknown>>(
          `SELECT * FROM (
             SELECT
               oc.ID AS DELEGATION_ID,
               oc.DESCRIPTION,
               prov.DESCRIPTION AS PROVINCE_DESC,
               COUNT(*) AS MAPS,
               SUM(NVL(pm.TOTAL_CASH, 0)) AS PROGRAMMED,
               SUM(${ADJUSTED_PAID_SQL}) AS PAID,
               SUM(NVL(pm.TOTAL_VALUE_NOT_PAID, 0)) AS NOT_PAID,
               SUM(NVL(pm.NUMBER_OF_HOUSHOLDS, 0)) AS HOUSEHOLDS,
               SUM(NVL(pm.TOTAL_HPM_SUCCESS_PAID, 0)) AS PAID_HOUSEHOLDS,
               SUM(NVL(pm.TOTAL_HPM_NOT_PAID, 0)) AS UNPAID_HOUSEHOLDS,
               SUM(CASE WHEN pm.STATUS = 6 THEN 1 ELSE 0 END) AS RECONCILED_MAPS
             FROM ${SCHEMA}.PAYMENT_MAP pm
             JOIN ${SCHEMA}.ORGANIC_CLASSIFIER oc ON pm.ORGANIC_CLASSIFIER_ID = oc.ID
             LEFT JOIN ${SCHEMA}.TERRITORIAL_CLASSIFIER dist ON pm.DISTRICT_ID = dist.ID
             LEFT JOIN ${SCHEMA}.TERRITORIAL_CLASSIFIER prov ON dist.PARENT_ID = prov.ID
             WHERE ${whereSql}
             GROUP BY oc.ID, oc.DESCRIPTION, prov.DESCRIPTION
             ORDER BY PAID DESC, PROGRAMMED DESC
           ) WHERE ROWNUM <= 12`,
          binds
        ),

        // 11. Funil end-to-end (Mapas -> Req. Fundos -> Reconciliação -> Conformidade)
        queryOne<Record<string, number>>(
          `SELECT
             COUNT(*) AS TOTAL_MAPS,
             SUM(CASE WHEN pm.STATUS >= 1 THEN 1 ELSE 0 END) AS FINALIZED,
             COUNT(DISTINCT pfr.PAYMENT_MAP_ID) AS WITH_FUND_REQUEST,
             COUNT(DISTINCT CASE WHEN pfr.AVAILABLE_VALUE_PERCENTAGE > 0 THEN pfr.PAYMENT_MAP_ID END) AS FUNDS_AVAILABLE,
             COUNT(DISTINCT CASE WHEN p.ID IS NOT NULL THEN pfr.PAYMENT_MAP_ID END) AS WITH_PAYMENT_REC,
             SUM(CASE WHEN pm.STATUS = 6 THEN 1 ELSE 0 END) AS RECONCILED
           FROM ${SCHEMA}.PAYMENT_MAP pm
           LEFT JOIN ${SCHEMA}.TERRITORIAL_CLASSIFIER dist ON pm.DISTRICT_ID = dist.ID
           LEFT JOIN ${SCHEMA}.PAYMENT_FUND_REQUEST pfr ON pfr.PAYMENT_MAP_ID = pm.ID AND pfr.ACTIVE = 1
           LEFT JOIN ${SCHEMA}.PAYMENT p ON p.PAYMENT_FUND_REQUEST_ID = pfr.ID AND p.ACTIVE = 1
           WHERE ${whereSql}`,
          binds
        ),
      ]);

      // Agrupar províncias normalizadas (funde "MAPUTO PROVINCIA" e "Maputo Provincia")
      const provMap = new Map<
        string,
        {
          province: string;
          maps: number;
          programmed: number;
          paid: number;
          notPaid: number;
          households: number;
          paidHouseholds: number;
          unpaidHouseholds: number;
          reconciledMaps: number;
        }
      >();

      for (const r of provinceRows) {
        const name = normalizeProvinceName(String(r.PROVINCE_DESC || ''));
        if (name === 'Não Especificada') continue;
        const curr = provMap.get(name) || {
          province: name,
          maps: 0,
          programmed: 0,
          paid: 0,
          notPaid: 0,
          households: 0,
          paidHouseholds: 0,
          unpaidHouseholds: 0,
          reconciledMaps: 0,
        };
        curr.maps += Number(r.MAPS || 0);
        curr.programmed += Number(r.PROGRAMMED || 0);
        curr.paid += Number(r.PAID || 0);
        curr.notPaid += Number(r.NOT_PAID || 0);
        curr.households += Number(r.HOUSEHOLDS || 0);
        curr.paidHouseholds += Number(r.PAID_HOUSEHOLDS || 0);
        curr.unpaidHouseholds += Number(r.UNPAID_HOUSEHOLDS || 0);
        curr.reconciledMaps += Number(r.RECONCILED_MAPS || 0);
        provMap.set(name, curr);
      }

      const provinces = Array.from(provMap.values())
        .map((p) => ({
          ...p,
          executionRate: p.programmed > 0 ? Math.round((p.paid / p.programmed) * 1000) / 10 : 0,
          coverageRate: p.households > 0 ? Math.round((p.paidHouseholds / p.households) * 1000) / 10 : 0,
          reconciliationRate: p.maps > 0 ? Math.round((p.reconciledMaps / p.maps) * 1000) / 10 : 0,
        }))
        .sort((a, b) => b.programmed - a.programmed);

      // Consolidar delegações repetidas por província normalizada
      const delegMap = new Map<
        number,
        {
          id: number;
          name: string;
          province: string;
          maps: number;
          programmed: number;
          paid: number;
          notPaid: number;
          households: number;
          paidHouseholds: number;
          unpaidHouseholds: number;
          reconciledMaps: number;
        }
      >();
      for (const r of delegationRows) {
        const id = Number(r.DELEGATION_ID);
        const existing = delegMap.get(id);
        if (existing) {
          existing.maps += Number(r.MAPS || 0);
          existing.programmed += Number(r.PROGRAMMED || 0);
          existing.paid += Number(r.PAID || 0);
          existing.notPaid += Number(r.NOT_PAID || 0);
          existing.households += Number(r.HOUSEHOLDS || 0);
          existing.paidHouseholds += Number(r.PAID_HOUSEHOLDS || 0);
          existing.unpaidHouseholds += Number(r.UNPAID_HOUSEHOLDS || 0);
          existing.reconciledMaps += Number(r.RECONCILED_MAPS || 0);
        } else {
          delegMap.set(id, {
            id,
            name: shortDelegationName(String(r.DESCRIPTION || '')),
            province: normalizeProvinceName(String(r.PROVINCE_DESC || '')),
            maps: Number(r.MAPS || 0),
            programmed: Number(r.PROGRAMMED || 0),
            paid: Number(r.PAID || 0),
            notPaid: Number(r.NOT_PAID || 0),
            households: Number(r.HOUSEHOLDS || 0),
            paidHouseholds: Number(r.PAID_HOUSEHOLDS || 0),
            unpaidHouseholds: Number(r.UNPAID_HOUSEHOLDS || 0),
            reconciledMaps: Number(r.RECONCILED_MAPS || 0),
          });
        }
      }

      const topDelegations = Array.from(delegMap.values())
        .map((d) => ({
          ...d,
          executionRate: d.programmed > 0 ? Math.round((d.paid / d.programmed) * 1000) / 10 : 0,
          reconciliationRate: d.maps > 0 ? Math.round((d.reconciledMaps / d.maps) * 1000) / 10 : 0,
        }))
        .sort((a, b) => b.paid - a.paid)
        .slice(0, 10);

      // Preencher 12 meses completos (usa TG quando tem boa cobertura; caso contrário usa PAYMENT_MAP directamente)
      const totalMaps = Number(kpiRow?.TOTAL_MAPS || 0);
      const tgMapsCount = Number(tgMetaRow?.TG_MAPS || 0);
      const usePmMonthly =
        monthlyTgRows.length === 0 || (totalMaps > 0 && tgMapsCount < totalMaps * 0.5);
      const activeMonthlyRows = usePmMonthly ? monthlyPmRows : monthlyTgRows;
      const monthByNum = new Map(activeMonthlyRows.map((m) => [Number(m.MONTH), m]));
      const monthly = Array.from({ length: 12 }, (_, i) => {
        const mNum = i + 1;
        const r = monthByNum.get(mNum);
        const programmed = Number(r?.PROGRAMMED || 0);
        const paid = Number(r?.PAID || 0);
        const unpaid = Number(r?.UNPAID || 0);
        const beneficiaries = Number(r?.BENEFICIARIES || 0);
        const paidBeneficiaries = Number(r?.PAID_BENEFICIARIES || 0);
        return {
          month: mNum,
          label: MONTH_NAMES_PT[mNum],
          programmed,
          paid,
          unpaid,
          beneficiaries,
          paidBeneficiaries,
          unpaidBeneficiaries: Number(r?.UNPAID_BENEFICIARIES || 0),
          men: Number(r?.MEN || 0),
          women: Number(r?.WOMEN || 0),
          maps: Number(r?.MAPS || 0),
          executionRate: programmed > 0 ? Math.round((paid / programmed) * 1000) / 10 : 0,
        };
      });

      const totalProgrammed = Number(kpiRow?.TOTAL_PROGRAMMED || 0);
      const totalPaid = Number(kpiRow?.TOTAL_PAID || 0);
      const totalPaidRaw = Number(kpiRow?.TOTAL_PAID_RAW || 0);
      const totalNotPaid = Number(kpiRow?.TOTAL_NOT_PAID || 0);
      const totalHouseholds = Number(kpiRow?.TOTAL_HOUSEHOLDS || 0);
      const paidHouseholds = Number(kpiRow?.PAID_HOUSEHOLDS || 0);
      const unpaidHouseholds = Number(kpiRow?.UNPAID_HOUSEHOLDS || 0);
      const noRightHouseholds = Number(kpiRow?.NO_RIGHT_HOUSEHOLDS || 0);
      const reconciledMaps = Number(kpiRow?.RECONCILED_MAPS || 0);

      // Desagregação por género garantida (nunca falha, mesmo em Electrónico / Provedores / Programas sem TG)
      const directMenPaid = Number(directGenderRow?.MEN_PAID || 0);
      const directWomenPaid = Number(directGenderRow?.WOMEN_PAID || 0);
      const directMenAll = Number(directGenderRow?.MEN_ALL || 0);
      const directWomenAll = Number(directGenderRow?.WOMEN_ALL || 0);
      const tgMen = Number(tgMetaRow?.MEN || 0);
      const tgWomen = Number(tgMetaRow?.WOMEN || 0);

      let men = 0;
      let women = 0;
      let menTotal = 0;
      let womenTotal = 0;
      let genderBasis: 'paid' | 'expected' = 'paid';

      if (useDirectGender) {
        menTotal = directMenAll;
        womenTotal = directWomenAll;
        if (directMenPaid + directWomenPaid > 0) {
          men = directMenPaid;
          women = directWomenPaid;
          genderBasis = 'paid';
        } else {
          men = directMenAll;
          women = directWomenAll;
          genderBasis = 'expected';
        }
      } else {
        // Todos os Anos sem filtros: soma TG (histórico manual) + transferências electrónicas exactas
        men = tgMen + directMenPaid;
        women = tgWomen + directWomenPaid;
        menTotal = tgMen + directMenAll;
        womenTotal = tgWomen + directWomenAll;
        genderBasis = 'paid';
      }
      const totalGender = men + women;

      const calcDelta = (curr: number, prev: number | null | undefined): number | null => {
        if (prev === null || prev === undefined || prev === 0) return null;
        return Math.round(((curr - prev) / prev) * 1000) / 10;
      };

      const kpis = {
        totalMaps,
        totalProgrammed,
        totalPaid,
        totalPaidRaw,
        totalNotPaid,
        totalHouseholds,
        paidHouseholds,
        unpaidHouseholds,
        noRightHouseholds,
        reconciledMaps,
        pendingAuthMaps: Number(kpiRow?.PENDING_AUTH_MAPS || 0),
        inProgressMaps: Number(kpiRow?.IN_PROGRESS_MAPS || 0),
        draftOrFinalMaps: Number(kpiRow?.DRAFT_OR_FINAL_MAPS || 0),
        electronicMaps: Number(kpiRow?.ELECTRONIC_MAPS || 0),
        electronicPaid: Number(kpiRow?.ELECTRONIC_PAID || 0),
        manualPaid: Number(kpiRow?.MANUAL_PAID || 0),
        electronicValue: Number(kpiRow?.ELECTRONIC_VALUE || 0),
        electronicShare: totalPaid > 0 ? Math.round((Number(kpiRow?.ELECTRONIC_PAID || 0) / totalPaid) * 1000) / 10 : 0,
        advanceMaps: Number(kpiRow?.ADVANCE_MAPS || 0),
        anomalyMaps: Number(kpiRow?.ANOMALY_MAPS || 0),
        executionRate: totalProgrammed > 0 ? Math.round((totalPaid / totalProgrammed) * 1000) / 10 : 0,
        coverageRate: totalHouseholds > 0 ? Math.round((paidHouseholds / totalHouseholds) * 1000) / 10 : 0,
        reconciliationRate: totalMaps > 0 ? Math.round((reconciledMaps / totalMaps) * 1000) / 10 : 0,
        avgPerHousehold: paidHouseholds > 0 ? Math.round((totalPaid / paidHouseholds) * 100) / 100 : 0,
        gender: {
          men,
          women,
          menTotal,
          womenTotal,
          basis: genderBasis,
          womenPct: totalGender > 0 ? Math.round((women / totalGender) * 1000) / 10 : 0,
          menPct: totalGender > 0 ? Math.round((men / totalGender) * 1000) / 10 : 0,
          includedBeneficiaries: Number(tgMetaRow?.INCLUDED_BEN || 0),
          excludedBeneficiaries: Number(tgMetaRow?.EXCLUDED_BEN || 0),
          processedMembers: Number(tgMetaRow?.PROCESSED_MEMBERS || 0),
          paidMembers: Number(tgMetaRow?.PAID_MEMBERS || 0),
        },
        yoy: prevKpiRow
          ? {
              previousYear: filters.year ? filters.year - 1 : null,
              programmedDelta: calcDelta(totalProgrammed, Number(prevKpiRow.TOTAL_PROGRAMMED || 0)),
              paidDelta: calcDelta(totalPaid, Number(prevKpiRow.TOTAL_PAID || 0)),
              mapsDelta: calcDelta(totalMaps, Number(prevKpiRow.TOTAL_MAPS || 0)),
              householdsDelta: calcDelta(totalHouseholds, Number(prevKpiRow.TOTAL_HOUSEHOLDS || 0)),
              paidHouseholdsDelta: calcDelta(paidHouseholds, Number(prevKpiRow.PAID_HOUSEHOLDS || 0)),
            }
          : null,
      };

      const providers = providerRows.map((p) => {
        const programmed = Number(p.PROGRAMMED || 0);
        const paid = Number(p.PAID || 0);
        const households = Number(p.HOUSEHOLDS || 0);
        const paidHH = Number(p.PAID_HOUSEHOLDS || 0);
        return {
          id: Number(p.PSP_ID || 0),
          name: cleanText(String(p.PSP_NAME || '')),
          alias: p.PSP_ALIAS ? cleanText(String(p.PSP_ALIAS)) : null,
          isElectronic: Number(p.IS_ELECTRONIC || 0) === 1,
          maps: Number(p.MAPS || 0),
          programmed,
          paid,
          notPaid: Number(p.NOT_PAID || 0),
          households,
          paidHouseholds: paidHH,
          unpaidHouseholds: Number(p.UNPAID_HOUSEHOLDS || 0),
          executionRate: programmed > 0 ? Math.round((paid / programmed) * 1000) / 10 : 0,
          share: totalPaid > 0 ? Math.round((paid / totalPaid) * 1000) / 10 : 0,
        };
      });

      const programs = programRows.map((p) => {
        const programmed = Number(p.PROGRAMMED || 0);
        const paid = Number(p.PAID || 0);
        const notPaid = Number(p.NOT_PAID || 0);
        const maps = Number(p.MAPS || 0);
        return {
          id: Number(p.PROGRAM_ID),
          acronym: cleanText(String(p.ACRONYM || '')),
          description: cleanText(String(p.DESCRIPTION || '')),
          maps,
          programmed,
          paid,
          notPaid,
          households: Number(p.HOUSEHOLDS || 0),
          paidHouseholds: Number(p.PAID_HOUSEHOLDS || 0),
          unpaidHouseholds: Number(p.UNPAID_HOUSEHOLDS || 0),
          reconciledMaps: Number(p.RECONCILED_MAPS || 0),
          executionRate: programmed > 0 ? Math.round((paid / programmed) * 1000) / 10 : 0,
          share: totalPaid > 0 ? Math.round((paid / totalPaid) * 1000) / 10 : 0,
        };
      });

      const channels = channelRows
        .filter((c) => Number(c.PAYMENT_TYPE) >= 0)
        .map((c) => {
          const type = Number(c.PAYMENT_TYPE);
          const programmed = Number(c.PROGRAMMED || 0);
          const paid = Number(c.PAID || 0);
          return {
            type,
            label: PAYMENT_TYPE_LABELS[type] || `Tipo ${type}`,
            maps: Number(c.MAPS || 0),
            programmed,
            paid,
            notPaid: Number(c.NOT_PAID || 0),
            households: Number(c.HOUSEHOLDS || 0),
            paidHouseholds: Number(c.PAID_HOUSEHOLDS || 0),
            executionRate: programmed > 0 ? Math.round((paid / programmed) * 1000) / 10 : 0,
            share: totalPaid > 0 ? Math.round((paid / totalPaid) * 1000) / 10 : 0,
          };
        });

      const statuses = statusRows.map((s) => {
        const st = Number(s.STATUS);
        return {
          status: st,
          label: MAP_STATUS_LABELS[st] || `Estado ${st}`,
          maps: Number(s.MAPS || 0),
          programmed: Number(s.PROGRAMMED || 0),
          paid: Number(s.PAID || 0),
          households: Number(s.HOUSEHOLDS || 0),
        };
      });

      const pipeline = [
        { stage: 'Mapas Criados', count: Number(pipelineRow?.TOTAL_MAPS || 0) },
        { stage: 'Finalizados / Submetidos', count: Number(pipelineRow?.FINALIZED || 0) },
        { stage: 'Requisição de Fundos', count: Number(pipelineRow?.WITH_FUND_REQUEST || 0) },
        { stage: 'Fundos Disponibilizados', count: Number(pipelineRow?.FUNDS_AVAILABLE || 0) },
        { stage: 'Registo de Pagamento', count: Number(pipelineRow?.WITH_PAYMENT_REC || 0) },
        { stage: 'Reconciliados', count: Number(pipelineRow?.RECONCILED || 0) },
      ];

      const annual = annualRows.map((a) => {
        const programmed = Number(a.PROGRAMMED || 0);
        const paid = Number(a.PAID || 0);
        return {
          year: Number(a.YEAR),
          maps: Number(a.MAPS || 0),
          programmed,
          paid,
          notPaid: Number(a.NOT_PAID || 0),
          households: Number(a.HOUSEHOLDS || 0),
          paidHouseholds: Number(a.PAID_HOUSEHOLDS || 0),
          electronicMaps: Number(a.ELECTRONIC_MAPS || 0),
          executionRate: programmed > 0 ? Math.round((paid / programmed) * 1000) / 10 : 0,
        };
      });

      return {
        kpis,
        monthly,
        annual,
        provinces,
        programs,
        channels,
        providers,
        statuses,
        topDelegations,
        pipeline,
      };
    });

    res.json({
      ...result.data,
      _meta: { fromCache: result.fromCache, cachedAt: result.cachedAt, queryMs: result.queryMs },
    });
  } catch (err: unknown) {
    console.error('[GET /api/executive]', err);
    res.status(500).json({ error: err instanceof Error ? err.message : String(err) });
  }
});

export default router;
