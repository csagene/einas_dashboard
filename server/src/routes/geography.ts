import { Router } from 'express';
import { query, SCHEMA } from '../db.js';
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
  fullCleanDelegationName,
  MONTH_NAMES_PT,
  normalizeProvinceName,
  shortDelegationName,
  titleCaseMoz,
} from '../utils.js';

const router = Router();

router.get('/', async (req, res) => {
  try {
    const filters = parseFilters(req);
    const cacheKey = filterCacheKey('geography', filters);

    const result = await cachedQuery(cacheKey, filters.refresh, async () => {
      const { whereSql, binds } = buildPaymentMapWhere(filters);
      const tgWhere = buildTargetGroupWhere(filters);
      const tgHeatWhere = buildTargetGroupWhere(filters, { includeMonth: false });
      const pmHeatWhere = buildPaymentMapWhere(filters, { includeMonth: false });
      const useDirectGender = canUseDirectGenderQuery(filters);

      const [provinceRows, provGenderRows, delegationRows, districtRows, heatmapTgRows, heatmapPmRows] = await Promise.all([
        query<Record<string, unknown>>(
          `SELECT
             prov.DESCRIPTION AS PROVINCE_DESC,
             COUNT(*) AS MAPS,
             COUNT(DISTINCT pm.ORGANIC_CLASSIFIER_ID) AS DELEGATIONS,
             COUNT(DISTINCT pm.DISTRICT_ID) AS DISTRICTS,
             COUNT(DISTINCT pm.PAYMENT_STATION_ID) AS STATIONS,
             SUM(NVL(pm.TOTAL_CASH, 0)) AS PROGRAMMED,
             SUM(${ADJUSTED_PAID_SQL}) AS PAID,
             SUM(NVL(pm.TOTAL_VALUE_NOT_PAID, 0)) AS NOT_PAID,
             SUM(NVL(pm.NUMBER_OF_HOUSHOLDS, 0)) AS HOUSEHOLDS,
             SUM(NVL(pm.TOTAL_HPM_SUCCESS_PAID, 0)) AS PAID_HOUSEHOLDS,
             SUM(NVL(pm.TOTAL_HPM_NOT_PAID, 0)) AS UNPAID_HOUSEHOLDS,
             SUM(CASE WHEN pm.STATUS = 6 THEN 1 ELSE 0 END) AS RECONCILED_MAPS,
             SUM(CASE WHEN pm.PAYMENT_TYPE = 1 THEN 1 ELSE 0 END) AS ELECTRONIC_MAPS
           FROM ${SCHEMA}.PAYMENT_MAP pm
           LEFT JOIN ${SCHEMA}.TERRITORIAL_CLASSIFIER dist ON pm.DISTRICT_ID = dist.ID
           LEFT JOIN ${SCHEMA}.TERRITORIAL_CLASSIFIER prov ON dist.PARENT_ID = prov.ID
           WHERE ${whereSql}
           GROUP BY prov.DESCRIPTION`,
          binds
        ),

        // Género exacto por Província via índice único NUIB (nunca falha para Electrónico ou programas fora de TG)
        useDirectGender
          ? query<Record<string, unknown>>(
              `WITH agg AS (
                 SELECT dist.PARENT_ID AS PROV_ID,
                        pmb.HOUSEHOLD_BENEFICIARY_ID,
                        COUNT(*) AS ALL_CNT,
                        SUM(CASE WHEN pmb.PAYMENT_STATUS = 'PAID' THEN 1 ELSE 0 END) AS PAID_CNT
                 FROM ${SCHEMA}.PAYMENT_MAP pm
                 JOIN ${SCHEMA}.PAYMENT_MAP_BENEFICIARY pmb ON pmb.PAYMENT_MAP_ID = pm.ID AND pmb.ACTIVE = 1
                 LEFT JOIN ${SCHEMA}.TERRITORIAL_CLASSIFIER dist ON pm.DISTRICT_ID = dist.ID
                 WHERE ${whereSql}
                 GROUP BY dist.PARENT_ID, pmb.HOUSEHOLD_BENEFICIARY_ID
               )
               SELECT
                 prov.DESCRIPTION AS PROVINCE_DESC,
                 SUM(CASE WHEN UPPER(hp.GENDER) = 'M' THEN agg.PAID_CNT ELSE 0 END) AS MEN_PAID,
                 SUM(CASE WHEN UPPER(hp.GENDER) = 'F' THEN agg.PAID_CNT ELSE 0 END) AS WOMEN_PAID,
                 SUM(CASE WHEN UPPER(hp.GENDER) = 'M' THEN agg.ALL_CNT ELSE 0 END) AS MEN,
                 SUM(CASE WHEN UPPER(hp.GENDER) = 'F' THEN agg.ALL_CNT ELSE 0 END) AS WOMEN
               FROM agg
               JOIN ${SCHEMA}.HOUSEHOLD_BENEFICIARY hb ON agg.HOUSEHOLD_BENEFICIARY_ID = hb.ID
               LEFT JOIN ${SCHEMA}.HOUSEHOLD_PERSON hp ON hb.MAIN_RECEIVER_NUIB = hp.NUIB
               LEFT JOIN ${SCHEMA}.TERRITORIAL_CLASSIFIER prov ON agg.PROV_ID = prov.ID
               GROUP BY prov.DESCRIPTION`,
              binds
            )
          : query<Record<string, unknown>>(
              `SELECT
                 prov.DESCRIPTION AS PROVINCE_DESC,
                 SUM(NVL(tg.MEN, 0)) AS MEN_PAID,
                 SUM(NVL(tg.WOMEN, 0)) AS WOMEN_PAID,
                 SUM(NVL(tg.MEN, 0)) AS MEN,
                 SUM(NVL(tg.WOMEN, 0)) AS WOMEN
               FROM ${SCHEMA}.TARGET_GROUP_PAYMENT_REPORT tg
               JOIN ${SCHEMA}.PAYMENT_MAP pm ON tg.PAYMENT_MAP_ID = pm.ID AND pm.ACTIVE = 1
               LEFT JOIN ${SCHEMA}.TERRITORIAL_CLASSIFIER dist ON tg.DISTRICT_ID = dist.ID
               LEFT JOIN ${SCHEMA}.TERRITORIAL_CLASSIFIER prov ON dist.PARENT_ID = prov.ID
               WHERE ${tgWhere.whereSql}
               GROUP BY prov.DESCRIPTION`,
              tgWhere.binds
            ),

        query<Record<string, unknown>>(
          `SELECT
             oc.ID AS DELEGATION_ID,
             oc.CODE,
             oc.DESCRIPTION,
             p_oc.DESCRIPTION AS PROVINCE_DESC,
             COUNT(*) AS MAPS,
             COUNT(DISTINCT pm.DISTRICT_ID) AS DISTRICTS,
             SUM(NVL(pm.TOTAL_CASH, 0)) AS PROGRAMMED,
             SUM(${ADJUSTED_PAID_SQL}) AS PAID,
             SUM(NVL(pm.TOTAL_VALUE_NOT_PAID, 0)) AS NOT_PAID,
             SUM(NVL(pm.NUMBER_OF_HOUSHOLDS, 0)) AS HOUSEHOLDS,
             SUM(NVL(pm.TOTAL_HPM_SUCCESS_PAID, 0)) AS PAID_HOUSEHOLDS,
             SUM(NVL(pm.TOTAL_HPM_NOT_PAID, 0)) AS UNPAID_HOUSEHOLDS,
             SUM(CASE WHEN pm.STATUS = 6 THEN 1 ELSE 0 END) AS RECONCILED_MAPS,
             SUM(CASE WHEN pm.PAYMENT_TYPE = 1 THEN 1 ELSE 0 END) AS ELECTRONIC_MAPS
           FROM ${SCHEMA}.PAYMENT_MAP pm
           JOIN ${SCHEMA}.ORGANIC_CLASSIFIER oc ON pm.ORGANIC_CLASSIFIER_ID = oc.ID
           LEFT JOIN ${SCHEMA}.TERRITORIAL_CLASSIFIER tc_oc ON oc.TERRITORIAL_CLASSIFIER_ID = tc_oc.ID
           LEFT JOIN ${SCHEMA}.TERRITORIAL_CLASSIFIER p_oc ON tc_oc.PARENT_ID = p_oc.ID
           LEFT JOIN ${SCHEMA}.TERRITORIAL_CLASSIFIER dist ON pm.DISTRICT_ID = dist.ID
           WHERE ${whereSql}
           GROUP BY oc.ID, oc.CODE, oc.DESCRIPTION, p_oc.DESCRIPTION
           ORDER BY PAID DESC, PROGRAMMED DESC`,
          binds
        ),

        query<Record<string, unknown>>(
          `SELECT * FROM (
             SELECT
               dist.ID AS DISTRICT_ID,
               dist.DESCRIPTION AS DISTRICT_DESC,
               prov.DESCRIPTION AS PROVINCE_DESC,
               oc.DESCRIPTION AS DELEGATION_DESC,
               COUNT(*) AS MAPS,
               COUNT(DISTINCT pm.PAYMENT_STATION_ID) AS STATIONS,
               SUM(NVL(pm.TOTAL_CASH, 0)) AS PROGRAMMED,
               SUM(${ADJUSTED_PAID_SQL}) AS PAID,
               SUM(NVL(pm.NUMBER_OF_HOUSHOLDS, 0)) AS HOUSEHOLDS,
               SUM(NVL(pm.TOTAL_HPM_SUCCESS_PAID, 0)) AS PAID_HOUSEHOLDS,
               SUM(NVL(pm.TOTAL_HPM_NOT_PAID, 0)) AS UNPAID_HOUSEHOLDS,
               SUM(CASE WHEN pm.STATUS = 6 THEN 1 ELSE 0 END) AS RECONCILED_MAPS
             FROM ${SCHEMA}.PAYMENT_MAP pm
             JOIN ${SCHEMA}.TERRITORIAL_CLASSIFIER dist ON pm.DISTRICT_ID = dist.ID
             LEFT JOIN ${SCHEMA}.TERRITORIAL_CLASSIFIER prov ON dist.PARENT_ID = prov.ID
             LEFT JOIN ${SCHEMA}.ORGANIC_CLASSIFIER oc ON pm.ORGANIC_CLASSIFIER_ID = oc.ID
             WHERE ${whereSql}
             GROUP BY dist.ID, dist.DESCRIPTION, prov.DESCRIPTION, oc.DESCRIPTION
             ORDER BY PAID DESC, PROGRAMMED DESC
           ) WHERE ROWNUM <= 160`,
          binds
        ),

        query<Record<string, unknown>>(
          `SELECT
             prov.DESCRIPTION AS PROVINCE_DESC,
             tg.MONTH,
             SUM(NVL(tg.PAID_TOTAL_VALUE, 0)) AS PAID,
             SUM(NVL(tg.PROCESSED_TOTAL_VALUE, 0)) AS PROGRAMMED
           FROM ${SCHEMA}.TARGET_GROUP_PAYMENT_REPORT tg
           JOIN ${SCHEMA}.PAYMENT_MAP pm ON tg.PAYMENT_MAP_ID = pm.ID AND pm.ACTIVE = 1
           LEFT JOIN ${SCHEMA}.TERRITORIAL_CLASSIFIER dist ON tg.DISTRICT_ID = dist.ID
           LEFT JOIN ${SCHEMA}.TERRITORIAL_CLASSIFIER prov ON dist.PARENT_ID = prov.ID
           WHERE ${tgHeatWhere.whereSql} AND tg.MONTH BETWEEN 1 AND 12
           GROUP BY prov.DESCRIPTION, tg.MONTH`,
          tgHeatWhere.binds
        ),

        query<Record<string, unknown>>(
          `SELECT
             prov.DESCRIPTION AS PROVINCE_DESC,
             ${PM_MONTH_NUM_SQL} AS MONTH,
             SUM(${ADJUSTED_PAID_SQL}) AS PAID,
             SUM(NVL(pm.TOTAL_CASH, 0)) AS PROGRAMMED
           FROM ${SCHEMA}.PAYMENT_MAP pm
           LEFT JOIN ${SCHEMA}.TERRITORIAL_CLASSIFIER dist ON pm.DISTRICT_ID = dist.ID
           LEFT JOIN ${SCHEMA}.TERRITORIAL_CLASSIFIER prov ON dist.PARENT_ID = prov.ID
           WHERE ${pmHeatWhere.whereSql}
           GROUP BY prov.DESCRIPTION, ${PM_MONTH_NUM_SQL}`,
          pmHeatWhere.binds
        ),
      ]);

      // Gender lookup by normalized province (prioriza pagos; se 0 pagos, usa previstos)
      const genderByProv = new Map<string, { men: number; women: number }>();
      for (const r of provGenderRows) {
        const name = normalizeProvinceName(String(r.PROVINCE_DESC || ''));
        const cur = genderByProv.get(name) || { men: 0, women: 0 };
        const mPaid = Number(r.MEN_PAID || 0);
        const wPaid = Number(r.WOMEN_PAID || 0);
        if (mPaid + wPaid > 0) {
          cur.men += mPaid;
          cur.women += wPaid;
        } else {
          cur.men += Number(r.MEN || 0);
          cur.women += Number(r.WOMEN || 0);
        }
        genderByProv.set(name, cur);
      }

      const heatmapRows = heatmapTgRows.length > 0 ? heatmapTgRows : heatmapPmRows;

      // Merge provinces
      const provAgg = new Map<string, {
        province: string;
        maps: number;
        delegations: number;
        districts: number;
        stations: number;
        programmed: number;
        paid: number;
        notPaid: number;
        households: number;
        paidHouseholds: number;
        unpaidHouseholds: number;
        reconciledMaps: number;
        electronicMaps: number;
      }>();

      for (const r of provinceRows) {
        const name = normalizeProvinceName(String(r.PROVINCE_DESC || ''));
        if (name === 'Não Especificada') continue;
        const cur = provAgg.get(name) || {
          province: name,
          maps: 0,
          delegations: 0,
          districts: 0,
          stations: 0,
          programmed: 0,
          paid: 0,
          notPaid: 0,
          households: 0,
          paidHouseholds: 0,
          unpaidHouseholds: 0,
          reconciledMaps: 0,
          electronicMaps: 0,
        };
        cur.maps += Number(r.MAPS || 0);
        cur.delegations += Number(r.DELEGATIONS || 0);
        cur.districts += Number(r.DISTRICTS || 0);
        cur.stations += Number(r.STATIONS || 0);
        cur.programmed += Number(r.PROGRAMMED || 0);
        cur.paid += Number(r.PAID || 0);
        cur.notPaid += Number(r.NOT_PAID || 0);
        cur.households += Number(r.HOUSEHOLDS || 0);
        cur.paidHouseholds += Number(r.PAID_HOUSEHOLDS || 0);
        cur.unpaidHouseholds += Number(r.UNPAID_HOUSEHOLDS || 0);
        cur.reconciledMaps += Number(r.RECONCILED_MAPS || 0);
        cur.electronicMaps += Number(r.ELECTRONIC_MAPS || 0);
        provAgg.set(name, cur);
      }

      const provinces = Array.from(provAgg.values())
        .map((p) => {
          const g = genderByProv.get(p.province) || { men: 0, women: 0 };
          const totG = g.men + g.women;
          return {
            ...p,
            men: g.men,
            women: g.women,
            womenPct: totG > 0 ? Math.round((g.women / totG) * 1000) / 10 : 0,
            executionRate: p.programmed > 0 ? Math.round((p.paid / p.programmed) * 1000) / 10 : 0,
            coverageRate: p.households > 0 ? Math.round((p.paidHouseholds / p.households) * 1000) / 10 : 0,
            reconciliationRate: p.maps > 0 ? Math.round((p.reconciledMaps / p.maps) * 1000) / 10 : 0,
            electronicPct: p.maps > 0 ? Math.round((p.electronicMaps / p.maps) * 1000) / 10 : 0,
          };
        })
        .sort((a, b) => b.programmed - a.programmed);

      const delegations = delegationRows.map((d) => {
        const programmed = Number(d.PROGRAMMED || 0);
        const paid = Number(d.PAID || 0);
        const maps = Number(d.MAPS || 0);
        const households = Number(d.HOUSEHOLDS || 0);
        const paidHouseholds = Number(d.PAID_HOUSEHOLDS || 0);
        return {
          id: Number(d.DELEGATION_ID),
          code: String(d.CODE || ''),
          name: fullCleanDelegationName(String(d.DESCRIPTION || '')),
          shortName: shortDelegationName(String(d.DESCRIPTION || '')),
          province: normalizeProvinceName(String(d.PROVINCE_DESC || '')),
          maps,
          districts: Number(d.DISTRICTS || 0),
          programmed,
          paid,
          notPaid: Number(d.NOT_PAID || 0),
          households,
          paidHouseholds,
          unpaidHouseholds: Number(d.UNPAID_HOUSEHOLDS || 0),
          reconciledMaps: Number(d.RECONCILED_MAPS || 0),
          electronicMaps: Number(d.ELECTRONIC_MAPS || 0),
          executionRate: programmed > 0 ? Math.round((paid / programmed) * 1000) / 10 : 0,
          coverageRate: households > 0 ? Math.round((paidHouseholds / households) * 1000) / 10 : 0,
          reconciliationRate: maps > 0 ? Math.round((Number(d.RECONCILED_MAPS || 0) / maps) * 1000) / 10 : 0,
          electronicPct: maps > 0 ? Math.round((Number(d.ELECTRONIC_MAPS || 0) / maps) * 1000) / 10 : 0,
        };
      });

      const districts = districtRows.map((d) => {
        const programmed = Number(d.PROGRAMMED || 0);
        const paid = Number(d.PAID || 0);
        const maps = Number(d.MAPS || 0);
        const households = Number(d.HOUSEHOLDS || 0);
        const paidHouseholds = Number(d.PAID_HOUSEHOLDS || 0);
        return {
          id: Number(d.DISTRICT_ID),
          name: titleCaseMoz(cleanText(String(d.DISTRICT_DESC || ''))),
          province: normalizeProvinceName(String(d.PROVINCE_DESC || '')),
          delegation: shortDelegationName(String(d.DELEGATION_DESC || '')),
          maps,
          stations: Number(d.STATIONS || 0),
          programmed,
          paid,
          households,
          paidHouseholds,
          unpaidHouseholds: Number(d.UNPAID_HOUSEHOLDS || 0),
          reconciledMaps: Number(d.RECONCILED_MAPS || 0),
          executionRate: programmed > 0 ? Math.round((paid / programmed) * 1000) / 10 : 0,
          coverageRate: households > 0 ? Math.round((paidHouseholds / households) * 1000) / 10 : 0,
        };
      });

      // Heatmap matrix (provinces x 12 months)
      const heatMap = new Map<string, number>();
      for (const h of heatmapRows) {
        const p = normalizeProvinceName(String(h.PROVINCE_DESC || ''));
        if (p === 'Não Especificada') continue;
        const m = Number(h.MONTH);
        const key = `${p}::${m}`;
        heatMap.set(key, (heatMap.get(key) || 0) + Number(h.PAID || 0));
      }
      const provList = provinces.map((p) => p.province);
      const heatmapData: Array<{ province: string; month: number; monthLabel: string; paid: number }> = [];
      for (const p of provList) {
        for (let m = 1; m <= 12; m++) {
          heatmapData.push({
            province: p,
            month: m,
            monthLabel: MONTH_NAMES_PT[m],
            paid: heatMap.get(`${p}::${m}`) || 0,
          });
        }
      }

      return { provinces, delegations, districts, heatmap: { provinces: provList, data: heatmapData } };
    });

    res.json({
      ...result.data,
      _meta: { fromCache: result.fromCache, cachedAt: result.cachedAt, queryMs: result.queryMs },
    });
  } catch (err: unknown) {
    console.error('[GET /api/geography]', err);
    res.status(500).json({ error: err instanceof Error ? err.message : String(err) });
  }
});

// Drill-down profundo de um Distrito específico: Postos Administrativos, Localidades e Postos de Pagamento
router.get('/district/:districtId', async (req, res) => {
  try {
    const districtId = Number(req.params.districtId);
    if (!Number.isFinite(districtId)) {
      res.status(400).json({ error: 'districtId inválido' });
      return;
    }
    const filters = { ...parseFilters(req), districtId };
    const cacheKey = filterCacheKey(`geo_district_${districtId}`, filters);

    const result = await cachedQuery(cacheKey, filters.refresh, async () => {
      const tgWhere = buildTargetGroupWhere(filters);
      const { whereSql, binds } = buildPaymentMapWhere(filters);

      const [adminPosts, stations] = await Promise.all([
        query<Record<string, unknown>>(
          `SELECT
             tg.ADMINISTRACTIVE_POST_ID AS ADMIN_POST_ID,
             tg.ADMIN_POST_DESCRIPTION,
             COUNT(DISTINCT tg.LOCALITY_ID) AS LOCALITIES,
             SUM(NVL(tg.PROCESSED_BENEFICIARIES, 0)) AS BENEFICIARIES,
             SUM(NVL(tg.PAID_BENEFICIARIES, 0)) AS PAID_BENEFICIARIES,
             SUM(NVL(tg.UNPAID_BENEFICIARIES, 0)) AS UNPAID_BENEFICIARIES,
             SUM(NVL(tg.PROCESSED_TOTAL_VALUE, 0)) AS PROGRAMMED,
             SUM(NVL(tg.PAID_TOTAL_VALUE, 0)) AS PAID,
             SUM(NVL(tg.MEN, 0)) AS MEN,
             SUM(NVL(tg.WOMEN, 0)) AS WOMEN
           FROM ${SCHEMA}.TARGET_GROUP_PAYMENT_REPORT tg
           JOIN ${SCHEMA}.PAYMENT_MAP pm ON tg.PAYMENT_MAP_ID = pm.ID AND pm.ACTIVE = 1
           LEFT JOIN ${SCHEMA}.TERRITORIAL_CLASSIFIER dist ON tg.DISTRICT_ID = dist.ID
           WHERE ${tgWhere.whereSql}
           GROUP BY tg.ADMINISTRACTIVE_POST_ID, tg.ADMIN_POST_DESCRIPTION
           ORDER BY PROGRAMMED DESC`,
          tgWhere.binds
        ),

        query<Record<string, unknown>>(
          `SELECT * FROM (
             SELECT
               ps.ID AS STATION_ID,
               ps.CODE,
               ps.DESCRIPTION,
               COUNT(*) AS MAPS,
               SUM(NVL(pm.TOTAL_CASH, 0)) AS PROGRAMMED,
               SUM(${ADJUSTED_PAID_SQL}) AS PAID,
               SUM(NVL(pm.NUMBER_OF_HOUSHOLDS, 0)) AS HOUSEHOLDS,
               SUM(NVL(pm.TOTAL_HPM_SUCCESS_PAID, 0)) AS PAID_HOUSEHOLDS
             FROM ${SCHEMA}.PAYMENT_MAP pm
             JOIN ${SCHEMA}.PAYMENT_STATION ps ON pm.PAYMENT_STATION_ID = ps.ID
             LEFT JOIN ${SCHEMA}.TERRITORIAL_CLASSIFIER dist ON pm.DISTRICT_ID = dist.ID
             WHERE ${whereSql}
             GROUP BY ps.ID, ps.CODE, ps.DESCRIPTION
             ORDER BY PROGRAMMED DESC
           ) WHERE ROWNUM <= 40`,
          binds
        ),
      ]);

      return {
        districtId,
        adminPosts: adminPosts.map((a) => {
          const programmed = Number(a.PROGRAMMED || 0);
          const paid = Number(a.PAID || 0);
          return {
            id: Number(a.ADMIN_POST_ID),
            name: titleCaseMoz(cleanText(String(a.ADMIN_POST_DESCRIPTION || ''))),
            localities: Number(a.LOCALITIES || 0),
            beneficiaries: Number(a.BENEFICIARIES || 0),
            paidBeneficiaries: Number(a.PAID_BENEFICIARIES || 0),
            unpaidBeneficiaries: Number(a.UNPAID_BENEFICIARIES || 0),
            programmed,
            paid,
            men: Number(a.MEN || 0),
            women: Number(a.WOMEN || 0),
            executionRate: programmed > 0 ? Math.round((paid / programmed) * 1000) / 10 : 0,
          };
        }),
        stations: stations.map((s) => {
          const programmed = Number(s.PROGRAMMED || 0);
          const paid = Number(s.PAID || 0);
          return {
            id: Number(s.STATION_ID),
            code: String(s.CODE || ''),
            name: titleCaseMoz(cleanText(String(s.DESCRIPTION || ''))),
            maps: Number(s.MAPS || 0),
            programmed,
            paid,
            households: Number(s.HOUSEHOLDS || 0),
            paidHouseholds: Number(s.PAID_HOUSEHOLDS || 0),
            executionRate: programmed > 0 ? Math.round((paid / programmed) * 1000) / 10 : 0,
          };
        }),
      };
    });

    res.json({
      ...result.data,
      _meta: { fromCache: result.fromCache, cachedAt: result.cachedAt, queryMs: result.queryMs },
    });
  } catch (err: unknown) {
    console.error('[GET /api/geography/district]', err);
    res.status(500).json({ error: err instanceof Error ? err.message : String(err) });
  }
});

export default router;
