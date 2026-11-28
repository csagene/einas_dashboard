import { Router } from 'express';
import { query, SCHEMA } from '../db.js';
import {
  buildPaymentMapWhere,
  buildTargetGroupWhere,
  canUseDirectGenderQuery,
  filterCacheKey,
  parseFilters,
} from '../filters.js';
import { ADJUSTED_PAID_SQL, cachedQuery, cleanText, MAP_STATUS_LABELS, PAYMENT_TYPE_LABELS } from '../utils.js';

const router = Router();

router.get('/', async (req, res) => {
  try {
    const filters = parseFilters(req);
    const cacheKey = filterCacheKey('programs', filters);

    const result = await cachedQuery(cacheKey, filters.refresh, async () => {
      const { whereSql, binds } = buildPaymentMapWhere(filters);
      const tgWhere = buildTargetGroupWhere(filters);

      const budgetBinds: Record<string, unknown> = {};
      let budgetClause = 'b.ACTIVE = 1';
      if (filters.year) {
        budgetClause += ' AND b.YEAR = :b_year';
        budgetBinds.b_year = filters.year;
      }
      if (filters.programId) {
        budgetClause += ' AND b.SOCIAL_PROGRAM_ID = :b_prog';
        budgetBinds.b_prog = filters.programId;
      }
      if (filters.delegationId) {
        budgetClause += ' AND b.ORGANIC_CLASSIFIER_ID = :b_deleg';
        budgetBinds.b_deleg = filters.delegationId;
      }

      const [programRows, budgetRows, targetGroupRows, sankeyRows, fundSourceRows] = await Promise.all([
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
             SUM(CASE WHEN pm.STATUS = 6 THEN 1 ELSE 0 END) AS RECONCILED_MAPS,
             SUM(CASE WHEN pm.PAYMENT_TYPE = 1 THEN 1 ELSE 0 END) AS ELECTRONIC_MAPS,
             SUM(CASE WHEN pm.PAYMENT_CATEGORY = 'ADVANCE_PAYMENT' THEN 1 ELSE 0 END) AS ADVANCE_MAPS
           FROM ${SCHEMA}.PAYMENT_MAP pm
           JOIN ${SCHEMA}.SOCIAL_PROGRAM sp ON pm.SOCIAL_PROGRAM_ID = sp.ID
           LEFT JOIN ${SCHEMA}.TERRITORIAL_CLASSIFIER dist ON pm.DISTRICT_ID = dist.ID
           WHERE ${whereSql}
           GROUP BY sp.ID, sp.ACRONYM, sp.DESCRIPTION
           ORDER BY PAID DESC, PROGRAMMED DESC`,
          binds
        ),

        query<Record<string, unknown>>(
          `SELECT
             sp.ID AS PROGRAM_ID,
             sp.ACRONYM,
             SUM(NVL(b.BUDGET, 0)) AS ALLOCATED_BUDGET,
             SUM(NVL(b.TOTAL, 0)) AS UNIT_REFERENCE
           FROM ${SCHEMA}.BUDGET b
           JOIN ${SCHEMA}.SOCIAL_PROGRAM sp ON b.SOCIAL_PROGRAM_ID = sp.ID
           WHERE ${budgetClause}
           GROUP BY sp.ID, sp.ACRONYM`,
          budgetBinds
        ),

        query<Record<string, unknown>>(
          `SELECT
             tg.TARGET_GROUP_CODE,
             tg.TARGET_GROUP_DESCRIPTION,
             tg.SOCIAL_PROGRAM_ACRONYM,
             SUM(NVL(tg.PROCESSED_BENEFICIARIES, 0)) AS PROCESSED_BEN,
             SUM(NVL(tg.PAID_BENEFICIARIES, 0)) AS PAID_BEN,
             SUM(NVL(tg.UNPAID_BENEFICIARIES, 0)) AS UNPAID_BEN,
             SUM(NVL(tg.INCLUDED_BENEFICIARIES, 0)) AS INCLUDED_BEN,
             SUM(NVL(tg.EXCLUDED_BENEFICIARIES, 0)) AS EXCLUDED_BEN,
             SUM(NVL(tg.MEN, 0)) AS MEN,
             SUM(NVL(tg.WOMEN, 0)) AS WOMEN,
             SUM(NVL(tg.PROCESSED_TOTAL_VALUE, 0)) AS PROGRAMMED,
             SUM(NVL(tg.PAID_TOTAL_VALUE, 0)) AS PAID
           FROM ${SCHEMA}.TARGET_GROUP_PAYMENT_REPORT tg
           JOIN ${SCHEMA}.PAYMENT_MAP pm ON tg.PAYMENT_MAP_ID = pm.ID AND pm.ACTIVE = 1
           LEFT JOIN ${SCHEMA}.TERRITORIAL_CLASSIFIER dist ON tg.DISTRICT_ID = dist.ID
           WHERE ${tgWhere.whereSql}
           GROUP BY tg.TARGET_GROUP_CODE, tg.TARGET_GROUP_DESCRIPTION, tg.SOCIAL_PROGRAM_ACRONYM
           ORDER BY PROGRAMMED DESC`,
          tgWhere.binds
        ),

        // Fluxo: Programa -> Tipo de Pagamento (Numerário / Transferência Electrónica) -> Estado
        query<Record<string, unknown>>(
          `SELECT
             sp.ACRONYM,
             CASE WHEN pm.PAYMENT_TYPE = 1 THEN 1 ELSE 0 END AS PAYMENT_TYPE,
             pm.STATUS,
             SUM(${ADJUSTED_PAID_SQL}) AS VALUE_MT
           FROM ${SCHEMA}.PAYMENT_MAP pm
           JOIN ${SCHEMA}.SOCIAL_PROGRAM sp ON pm.SOCIAL_PROGRAM_ID = sp.ID
           LEFT JOIN ${SCHEMA}.TERRITORIAL_CLASSIFIER dist ON pm.DISTRICT_ID = dist.ID
           WHERE ${whereSql} AND NVL(pm.TOTAL_CASH, 0) > 0 AND NVL(pm.PAYMENT_TYPE, 0) >= 0
           GROUP BY sp.ACRONYM, CASE WHEN pm.PAYMENT_TYPE = 1 THEN 1 ELSE 0 END, pm.STATUS
           ORDER BY VALUE_MT DESC`,
          binds
        ),

        query<Record<string, unknown>>(
          `SELECT
             NVL(l.DESCRIPTION, 'Não Associada / Geral') AS FUND_SOURCE,
             COUNT(*) AS MAPS,
             SUM(NVL(pm.TOTAL_CASH, 0)) AS PROGRAMMED,
             SUM(${ADJUSTED_PAID_SQL}) AS PAID
           FROM ${SCHEMA}.PAYMENT_MAP pm
           LEFT JOIN ${SCHEMA}.LOOKUP l ON pm.FUND_SOURCE_ID = l.ID
           LEFT JOIN ${SCHEMA}.TERRITORIAL_CLASSIFIER dist ON pm.DISTRICT_ID = dist.ID
           WHERE ${whereSql}
           GROUP BY NVL(l.DESCRIPTION, 'Não Associada / Geral')
           ORDER BY PROGRAMMED DESC`,
          binds
        ),
      ]);

      const budgetByProgram = new Map(
        budgetRows.map((b) => [Number(b.PROGRAM_ID), Number(b.ALLOCATED_BUDGET || 0)])
      );

      const programs = programRows.map((p) => {
        const id = Number(p.PROGRAM_ID);
        const programmed = Number(p.PROGRAMMED || 0);
        const paid = Number(p.PAID || 0);
        const maps = Number(p.MAPS || 0);
        const households = Number(p.HOUSEHOLDS || 0);
        const paidHouseholds = Number(p.PAID_HOUSEHOLDS || 0);
        const budget = budgetByProgram.get(id) || 0;
        return {
          id,
          acronym: cleanText(String(p.ACRONYM || '')),
          description: cleanText(String(p.DESCRIPTION || '')),
          maps,
          budget,
          programmed,
          paid,
          notPaid: Number(p.NOT_PAID || 0),
          households,
          paidHouseholds,
          unpaidHouseholds: Number(p.UNPAID_HOUSEHOLDS || 0),
          reconciledMaps: Number(p.RECONCILED_MAPS || 0),
          electronicMaps: Number(p.ELECTRONIC_MAPS || 0),
          advanceMaps: Number(p.ADVANCE_MAPS || 0),
          executionRate: programmed > 0 ? Math.round((paid / programmed) * 1000) / 10 : 0,
          budgetExecutionRate: budget > 0 ? Math.round((paid / budget) * 1000) / 10 : null,
          coverageRate: households > 0 ? Math.round((paidHouseholds / households) * 1000) / 10 : 0,
          avgTicket: paidHouseholds > 0 ? Math.round((paid / paidHouseholds) * 100) / 100 : 0,
        };
      });

      // Fallback garantido de grupos-alvo e género via PMB -> HB -> HP quando TG não cobre os mapas filtrados (ex.: Electrónico, CRIANCA-02, SPERM, PASD)
      const tgGenderTotal = targetGroupRows.reduce(
        (sum, r) => sum + Number(r.MEN || 0) + Number(r.WOMEN || 0),
        0
      );
      const totalPaidHHInMaps = programRows.reduce(
        (sum, r) => sum + Number(r.PAID_HOUSEHOLDS || 0),
        0
      );
      const needsDirectTgGender =
        targetGroupRows.length === 0 ||
        tgGenderTotal === 0 ||
        (totalPaidHHInMaps > 0 && tgGenderTotal < totalPaidHHInMaps * 0.5);

      let effectiveTargetGroupRows = targetGroupRows;
      if (needsDirectTgGender && canUseDirectGenderQuery(filters)) {
        effectiveTargetGroupRows = await query<Record<string, unknown>>(
          `WITH agg AS (
             SELECT sp.ACRONYM AS SOCIAL_PROGRAM_ACRONYM,
                    NVL(l.CODE, 'GERAL') AS TARGET_GROUP_CODE,
                    NVL(l.DESCRIPTION, sp.DESCRIPTION) AS TARGET_GROUP_DESCRIPTION,
                    pmb.HOUSEHOLD_BENEFICIARY_ID,
                    COUNT(*) AS PROCESSED_BEN,
                    SUM(CASE WHEN pmb.PAYMENT_STATUS = 'PAID' THEN 1 ELSE 0 END) AS PAID_BEN,
                    SUM(CASE WHEN pmb.PAYMENT_STATUS IN ('NOT_PAID', 'NO_RIGHT') THEN 1 ELSE 0 END) AS UNPAID_BEN,
                    SUM(NVL(pmb.CASH_TO_PAY, 0)) AS PROGRAMMED,
                    SUM(CASE WHEN pmb.PAYMENT_STATUS = 'PAID' THEN NVL(pmb.PAID_CASH, 0) ELSE 0 END) AS PAID
             FROM ${SCHEMA}.PAYMENT_MAP pm
             JOIN ${SCHEMA}.SOCIAL_PROGRAM sp ON pm.SOCIAL_PROGRAM_ID = sp.ID
             JOIN ${SCHEMA}.PAYMENT_MAP_BENEFICIARY pmb ON pmb.PAYMENT_MAP_ID = pm.ID AND pmb.ACTIVE = 1
             LEFT JOIN ${SCHEMA}.LOOKUP l ON pm.TARGET_GROUP_ID = l.ID
             LEFT JOIN ${SCHEMA}.TERRITORIAL_CLASSIFIER dist ON pm.DISTRICT_ID = dist.ID
             WHERE ${whereSql}
             GROUP BY sp.ACRONYM, NVL(l.CODE, 'GERAL'), NVL(l.DESCRIPTION, sp.DESCRIPTION), pmb.HOUSEHOLD_BENEFICIARY_ID
           )
           SELECT
             agg.TARGET_GROUP_CODE,
             agg.TARGET_GROUP_DESCRIPTION,
             agg.SOCIAL_PROGRAM_ACRONYM,
             SUM(agg.PROCESSED_BEN) AS PROCESSED_BEN,
             SUM(agg.PAID_BEN) AS PAID_BEN,
             SUM(agg.UNPAID_BEN) AS UNPAID_BEN,
             0 AS INCLUDED_BEN,
             0 AS EXCLUDED_BEN,
             SUM(CASE WHEN UPPER(hp.GENDER) = 'M' THEN CASE WHEN agg.PAID_BEN > 0 THEN agg.PAID_BEN ELSE agg.PROCESSED_BEN END ELSE 0 END) AS MEN,
             SUM(CASE WHEN UPPER(hp.GENDER) = 'F' THEN CASE WHEN agg.PAID_BEN > 0 THEN agg.PAID_BEN ELSE agg.PROCESSED_BEN END ELSE 0 END) AS WOMEN,
             SUM(agg.PROGRAMMED) AS PROGRAMMED,
             SUM(agg.PAID) AS PAID
           FROM agg
           JOIN ${SCHEMA}.HOUSEHOLD_BENEFICIARY hb ON agg.HOUSEHOLD_BENEFICIARY_ID = hb.ID
           LEFT JOIN ${SCHEMA}.HOUSEHOLD_PERSON hp ON hb.MAIN_RECEIVER_NUIB = hp.NUIB
           GROUP BY agg.TARGET_GROUP_CODE, agg.TARGET_GROUP_DESCRIPTION, agg.SOCIAL_PROGRAM_ACRONYM
           ORDER BY PAID DESC, PROGRAMMED DESC`,
          binds
        );
      }

      const targetGroups = effectiveTargetGroupRows.map((t) => {
        const programmed = Number(t.PROGRAMMED || 0);
        const paid = Number(t.PAID || 0);
        const men = Number(t.MEN || 0);
        const women = Number(t.WOMEN || 0);
        const totalG = men + women;
        return {
          code: String(t.TARGET_GROUP_CODE || ''),
          description: cleanText(String(t.TARGET_GROUP_DESCRIPTION || 'Não Especificado')),
          program: cleanText(String(t.SOCIAL_PROGRAM_ACRONYM || '')),
          processedBeneficiaries: Number(t.PROCESSED_BEN || 0),
          paidBeneficiaries: Number(t.PAID_BEN || 0),
          unpaidBeneficiaries: Number(t.UNPAID_BEN || 0),
          includedBeneficiaries: Number(t.INCLUDED_BEN || 0),
          excludedBeneficiaries: Number(t.EXCLUDED_BEN || 0),
          men,
          women,
          womenPct: totalG > 0 ? Math.round((women / totalG) * 1000) / 10 : 0,
          programmed,
          paid,
          executionRate: programmed > 0 ? Math.round((paid / programmed) * 1000) / 10 : 0,
        };
      });

      // Construir nós e ligações do Sankey (Top 7 programas + "Outros")
      const topProgSet = new Set(programs.slice(0, 7).map((p) => p.acronym));
      const linkMap = new Map<string, number>();
      const nodeSet = new Set<string>();

      for (const r of sankeyRows) {
        const rawAcronym = cleanText(String(r.ACRONYM || ''));
        const progNode = topProgSet.has(rawAcronym) ? rawAcronym : 'Outros Programas';
        const ptype = Number(r.PAYMENT_TYPE);
        if (ptype < 0) continue;
        const chanNode = PAYMENT_TYPE_LABELS[ptype] || 'Outro Canal';
        const statusNum = Number(r.STATUS);
        const statusNode = `Estado: ${MAP_STATUS_LABELS[statusNum] || statusNum}`;
        const val = Number(r.VALUE_MT || 0);
        if (val <= 0) continue;

        nodeSet.add(progNode);
        nodeSet.add(chanNode);
        nodeSet.add(statusNode);

        const k1 = `${progNode}|||${chanNode}`;
        const k2 = `${chanNode}|||${statusNode}`;
        linkMap.set(k1, (linkMap.get(k1) || 0) + val);
        linkMap.set(k2, (linkMap.get(k2) || 0) + val);
      }

      const sankey = {
        nodes: Array.from(nodeSet).map((name) => ({ name })),
        links: Array.from(linkMap.entries()).map(([k, value]) => {
          const [source, target] = k.split('|||');
          return { source, target, value: Math.round(value) };
        }),
      };

      const fundSources = fundSourceRows.map((f) => ({
        name: cleanText(String(f.FUND_SOURCE || '')),
        maps: Number(f.MAPS || 0),
        programmed: Number(f.PROGRAMMED || 0),
        paid: Number(f.PAID || 0),
      }));

      return { programs, targetGroups, sankey, fundSources };
    });

    res.json({
      ...result.data,
      _meta: { fromCache: result.fromCache, cachedAt: result.cachedAt, queryMs: result.queryMs },
    });
  } catch (err: unknown) {
    console.error('[GET /api/programs]', err);
    res.status(500).json({ error: err instanceof Error ? err.message : String(err) });
  }
});

export default router;
