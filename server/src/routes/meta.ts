import { Router } from 'express';
import { getHealthStatus, query, SCHEMA } from '../db.js';
import {
  cache,
  cachedQuery,
  cleanText,
  fullCleanDelegationName,
  MAP_STATUS_LABELS,
  normalizeProvinceName,
  shortDelegationName,
} from '../utils.js';

const router = Router();

router.get('/health', async (_req, res) => {
  try {
    const health = await getHealthStatus();
    res.json({
      status: health.connected ? 'ok' : 'degraded',
      oracle: health,
      cache: cache.stats(),
      timestamp: new Date().toISOString(),
    });
  } catch (err: unknown) {
    res.status(500).json({
      status: 'error',
      error: err instanceof Error ? err.message : String(err),
    });
  }
});

router.post('/cache/clear', (_req, res) => {
  cache.clear();
  res.json({ cleared: true, timestamp: new Date().toISOString() });
});

router.get('/filters', async (req, res) => {
  try {
    const force = req.query.refresh === '1';
    const result = await cachedQuery(
      'meta:filters',
      force,
      async () => {
        const [yearsRows, delegationsRows, programsRows, pspsRows, fundSourcesRows, provincesRows] =
          await Promise.all([
            query<{ YEAR: number; MAPS: number }>(
              `SELECT YEAR, COUNT(*) AS MAPS
               FROM ${SCHEMA}.PAYMENT_MAP
               WHERE ACTIVE = 1 AND YEAR IS NOT NULL
               GROUP BY YEAR
               ORDER BY YEAR DESC`
            ),
            query<{
              ID: number;
              CODE: string;
              DESCRIPTION: string;
              PROVINCE_DESC: string;
            }>(
              `SELECT oc.ID, oc.CODE, oc.DESCRIPTION, p.DESCRIPTION AS PROVINCE_DESC
               FROM ${SCHEMA}.ORGANIC_CLASSIFIER oc
               LEFT JOIN ${SCHEMA}.TERRITORIAL_CLASSIFIER tc ON oc.TERRITORIAL_CLASSIFIER_ID = tc.ID
               LEFT JOIN ${SCHEMA}.TERRITORIAL_CLASSIFIER p ON tc.PARENT_ID = p.ID
               WHERE oc.ACTIVE = 1
               ORDER BY oc.CODE`
            ),
            query<{ ID: number; ACRONYM: string; DESCRIPTION: string; MAPS: number }>(
              `SELECT sp.ID, sp.ACRONYM, sp.DESCRIPTION, COUNT(pm.ID) AS MAPS
               FROM ${SCHEMA}.SOCIAL_PROGRAM sp
               LEFT JOIN ${SCHEMA}.PAYMENT_MAP pm ON pm.SOCIAL_PROGRAM_ID = sp.ID AND pm.ACTIVE = 1
               WHERE sp.ACTIVE = 1
               GROUP BY sp.ID, sp.ACRONYM, sp.DESCRIPTION
               ORDER BY MAPS DESC, sp.ACRONYM`
            ),
            query<{ ID: number; CODE: string; NAME: string; PSP_ALIAS: string | null; MAPS: number }>(
              `SELECT psp.ID, psp.CODE, psp.NAME, psp.PSP_ALIAS, COUNT(pm.ID) AS MAPS
               FROM ${SCHEMA}.PAYMENT_SERVICE_PROVIDER psp
               LEFT JOIN ${SCHEMA}.PAYMENT_MAP pm ON pm.PAYMENT_SERVICE_PROVIDER_ID = psp.ID AND pm.ACTIVE = 1
               WHERE psp.ACTIVE = 1
               GROUP BY psp.ID, psp.CODE, psp.NAME, psp.PSP_ALIAS
               HAVING COUNT(pm.ID) > 0 OR psp.PSP_ALIAS IS NOT NULL
               ORDER BY CASE WHEN psp.PSP_ALIAS IS NOT NULL THEN 0 ELSE 1 END, MAPS DESC, psp.NAME`
            ),
            query<{ ID: number; CODE: string; DESCRIPTION: string }>(
              `SELECT ID, CODE, DESCRIPTION
               FROM ${SCHEMA}.LOOKUP
               WHERE CLASS_TYPE = 'source-fund' AND ACTIVE = 1
               ORDER BY DESCRIPTION`
            ),
            query<{ DESCRIPTION: string }>(
              `SELECT DISTINCT DESCRIPTION
               FROM ${SCHEMA}.TERRITORIAL_CLASSIFIER
               WHERE CLASS_TYPE = 'province' AND ACTIVE = 1`
            ),
          ]);

        const provinceSet = new Set<string>();
        provincesRows.forEach((r) => {
          const norm = normalizeProvinceName(r.DESCRIPTION);
          if (norm && norm !== 'Não Especificada') provinceSet.add(norm);
        });
        const provinces = Array.from(provinceSet).sort((a, b) => a.localeCompare(b, 'pt'));

        const delegations = delegationsRows.map((d) => ({
          id: d.ID,
          code: d.CODE,
          name: fullCleanDelegationName(d.DESCRIPTION),
          shortName: shortDelegationName(d.DESCRIPTION),
          province: normalizeProvinceName(d.PROVINCE_DESC),
        }));

        const programs = programsRows.map((p) => ({
          id: p.ID,
          acronym: cleanText(p.ACRONYM),
          description: cleanText(p.DESCRIPTION),
          mapsCount: Number(p.MAPS || 0),
        }));

        const psps = pspsRows.map((p) => ({
          id: p.ID,
          code: p.CODE,
          name: cleanText(p.NAME),
          alias: p.PSP_ALIAS ? cleanText(p.PSP_ALIAS) : null,
          isElectronic: Boolean(p.PSP_ALIAS),
          mapsCount: Number(p.MAPS || 0),
        }));

        const fundSources = fundSourcesRows.map((f) => ({
          id: f.ID,
          code: f.CODE,
          description: cleanText(f.DESCRIPTION),
        }));

        const statuses = Object.entries(MAP_STATUS_LABELS).map(([k, v]) => ({
          value: Number(k),
          label: v,
        }));

        const paymentTypes = [
          { value: 0, label: 'Numerário (Manual)' },
          { value: 1, label: 'Transferência Electrónica' },
        ];

        return {
          years: yearsRows.map((y) => ({ year: y.YEAR, mapsCount: y.MAPS })),
          defaultYear: yearsRows[0]?.YEAR || 2026,
          provinces,
          delegations,
          programs,
          psps,
          fundSources,
          statuses,
          paymentTypes,
          categories: [],
        };
      },
      600
    );

    res.json({ ...result.data, _meta: { fromCache: result.fromCache, cachedAt: result.cachedAt, queryMs: result.queryMs } });
  } catch (err: unknown) {
    console.error('[GET /api/filters]', err);
    res.status(500).json({ error: err instanceof Error ? err.message : String(err) });
  }
});

export default router;
