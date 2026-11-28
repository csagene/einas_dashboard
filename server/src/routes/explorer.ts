import { Router } from 'express';
import ExcelJS from 'exceljs';
import { query, queryOne, SCHEMA } from '../db.js';
import { buildPaymentMapWhere, filterCacheKey, parseFilters } from '../filters.js';
import {
  ADJUSTED_PAID_SQL,
  BENEFICIARY_STATUS_LABELS,
  cachedQuery,
  cleanText,
  fullCleanDelegationName,
  MAP_STATUS_LABELS,
  normalizeProvinceName,
  PAYMENT_TYPE_LABELS,
  shortDelegationName,
  titleCaseMoz,
} from '../utils.js';

const router = Router();

const ALLOWED_SORT_COLUMNS: Record<string, string> = {
  creationDate: 'pm.CREATION_DATE',
  code: 'pm.CODE',
  year: 'pm.YEAR',
  totalCash: 'NVL(pm.TOTAL_CASH, 0)',
  totalPaid: ADJUSTED_PAID_SQL,
  households: 'NVL(pm.NUMBER_OF_HOUSHOLDS, 0)',
  status: 'pm.STATUS',
};

// 1. Listagem paginada e pesquisável de Mapas de Pagamento
router.get('/maps', async (req, res) => {
  try {
    const filters = parseFilters(req);
    const page = Math.max(1, Number(req.query.page || 1));
    const pageSize = Math.min(100, Math.max(10, Number(req.query.pageSize || 25)));
    const sortBy = ALLOWED_SORT_COLUMNS[String(req.query.sortBy || 'creationDate')] || 'pm.CREATION_DATE';
    const sortDir = String(req.query.sortDir || 'desc').toLowerCase() === 'asc' ? 'ASC' : 'DESC';
    const offset = (page - 1) * pageSize;

    const { whereSql, binds } = buildPaymentMapWhere(filters);

    const [countRow, rows] = await Promise.all([
      queryOne<{ TOTAL: number }>(
        `SELECT COUNT(*) AS TOTAL
         FROM ${SCHEMA}.PAYMENT_MAP pm
         LEFT JOIN ${SCHEMA}.TERRITORIAL_CLASSIFIER dist ON pm.DISTRICT_ID = dist.ID
         WHERE ${whereSql}`,
        binds
      ),
      query<Record<string, unknown>>(
        `SELECT * FROM (
           SELECT inner_q.*, ROWNUM AS RN FROM (
             SELECT
               pm.ID,
               pm.CODE,
               pm.YEAR,
               pm.MONTH,
               pm.STATUS,
               NVL(pm.PAYMENT_TYPE, 0) AS PAYMENT_TYPE,
               NVL(pm.PAYMENT_CATEGORY, 'NORMAL_PAYMENT') AS PAYMENT_CATEGORY,
               pm.ADVANCE_PAYMENT_AUTHORIZATION,
               NVL(pm.NUMBER_OF_HOUSHOLDS, 0) AS HOUSEHOLDS,
               NVL(pm.TOTAL_HPM_SUCCESS_PAID, 0) AS PAID_HOUSEHOLDS,
               NVL(pm.TOTAL_HPM_NOT_PAID, 0) AS UNPAID_HOUSEHOLDS,
               NVL(pm.TOTAL_CASH, 0) AS TOTAL_CASH,
               ${ADJUSTED_PAID_SQL} AS TOTAL_PAID,
               NVL(pm.TOTAL_PAID_VALUE, 0) AS TOTAL_PAID_RAW,
               NVL(pm.TOTAL_VALUE_NOT_PAID, 0) AS TOTAL_NOT_PAID,
               pm.CREATION_DATE,
               pm.UPDATE_DATE,
               sp.ACRONYM AS PROGRAM,
               oc.DESCRIPTION AS DELEGATION,
               dist.DESCRIPTION AS DISTRICT,
               prov.DESCRIPTION AS PROVINCE,
               psp.NAME AS PSP_NAME,
               ps.DESCRIPTION AS STATION_NAME,
               tg.DESCRIPTION AS TARGET_GROUP,
               fs.DESCRIPTION AS FUND_SOURCE
             FROM ${SCHEMA}.PAYMENT_MAP pm
             JOIN ${SCHEMA}.SOCIAL_PROGRAM sp ON pm.SOCIAL_PROGRAM_ID = sp.ID
             JOIN ${SCHEMA}.ORGANIC_CLASSIFIER oc ON pm.ORGANIC_CLASSIFIER_ID = oc.ID
             LEFT JOIN ${SCHEMA}.TERRITORIAL_CLASSIFIER dist ON pm.DISTRICT_ID = dist.ID
             LEFT JOIN ${SCHEMA}.TERRITORIAL_CLASSIFIER prov ON dist.PARENT_ID = prov.ID
             LEFT JOIN ${SCHEMA}.PAYMENT_SERVICE_PROVIDER psp ON pm.PAYMENT_SERVICE_PROVIDER_ID = psp.ID
             LEFT JOIN ${SCHEMA}.PAYMENT_STATION ps ON pm.PAYMENT_STATION_ID = ps.ID
             LEFT JOIN ${SCHEMA}.LOOKUP tg ON pm.TARGET_GROUP_ID = tg.ID
             LEFT JOIN ${SCHEMA}.LOOKUP fs ON pm.FUND_SOURCE_ID = fs.ID
             WHERE ${whereSql}
             ORDER BY ${sortBy} ${sortDir}, pm.ID DESC
           ) inner_q
           WHERE ROWNUM <= :p_end
         ) WHERE RN > :p_start`,
        { ...binds, p_start: offset, p_end: offset + pageSize }
      ),
    ]);

    const total = Number(countRow?.TOTAL || 0);
    const items = rows.map((r) => {
      const totalCash = Number(r.TOTAL_CASH || 0);
      const totalPaid = Number(r.TOTAL_PAID || 0);
      const totalPaidRaw = Number(r.TOTAL_PAID_RAW || 0);
      const hasScaleAnomaly = totalCash > 0 && totalPaidRaw > totalCash * 1.05;
      return {
        id: Number(r.ID),
        code: String(r.CODE || ''),
        year: Number(r.YEAR),
        month: cleanText(String(r.MONTH || '')),
        status: Number(r.STATUS),
        statusLabel: MAP_STATUS_LABELS[Number(r.STATUS)] || String(r.STATUS),
        paymentType: Number(r.PAYMENT_TYPE),
        paymentTypeLabel: PAYMENT_TYPE_LABELS[Number(r.PAYMENT_TYPE)] || 'Numerário',
        category: String(r.PAYMENT_CATEGORY || 'NORMAL_PAYMENT'),
        advanceAuth: r.ADVANCE_PAYMENT_AUTHORIZATION ? String(r.ADVANCE_PAYMENT_AUTHORIZATION) : null,
        households: Number(r.HOUSEHOLDS || 0),
        paidHouseholds: Number(r.PAID_HOUSEHOLDS || 0),
        unpaidHouseholds: Number(r.UNPAID_HOUSEHOLDS || 0),
        totalCash,
        totalPaid,
        totalPaidRaw,
        totalNotPaid: Number(r.TOTAL_NOT_PAID || 0),
        hasScaleAnomaly,
        executionRate: totalCash > 0 ? Math.round((totalPaid / totalCash) * 1000) / 10 : 0,
        creationDate: r.CREATION_DATE,
        updateDate: r.UPDATE_DATE,
        program: cleanText(String(r.PROGRAM || '')),
        delegation: shortDelegationName(String(r.DELEGATION || '')),
        delegationFull: fullCleanDelegationName(String(r.DELEGATION || '')),
        district: titleCaseMoz(cleanText(String(r.DISTRICT || ''))),
        province: normalizeProvinceName(String(r.PROVINCE || '')),
        pspName: r.PSP_NAME ? cleanText(String(r.PSP_NAME)) : 'Pagamento Directo',
        stationName: r.STATION_NAME ? titleCaseMoz(cleanText(String(r.STATION_NAME))) : null,
        targetGroup: r.TARGET_GROUP ? cleanText(String(r.TARGET_GROUP)) : null,
        fundSource: r.FUND_SOURCE ? cleanText(String(r.FUND_SOURCE)) : null,
      };
    });

    res.json({
      items,
      pagination: {
        page,
        pageSize,
        total,
        totalPages: Math.ceil(total / pageSize),
      },
    });
  } catch (err: unknown) {
    console.error('[GET /api/maps]', err);
    res.status(500).json({ error: err instanceof Error ? err.message : String(err) });
  }
});

// 2. Detalhe completo de um Mapa de Pagamento específico
router.get('/maps/:id', async (req, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isFinite(id)) {
      res.status(400).json({ error: 'ID de mapa inválido' });
      return;
    }

    const [mapRow, fundReqRow, statusBreakdown] = await Promise.all([
      queryOne<Record<string, unknown>>(
        `SELECT
           pm.ID, pm.CODE, pm.YEAR, pm.MONTH, pm.STATUS, NVL(pm.PAYMENT_TYPE, 0) AS PAYMENT_TYPE,
           NVL(pm.PAYMENT_CATEGORY, 'NORMAL_PAYMENT') AS PAYMENT_CATEGORY,
           pm.ADVANCE_PAYMENT_AUTHORIZATION, pm.REGISTRATION_STATUS,
           NVL(pm.NUMBER_OF_HOUSHOLDS, 0) AS HOUSEHOLDS,
           NVL(pm.TOTAL_HPM_SUCCESS_PAID, 0) AS PAID_HOUSEHOLDS,
           NVL(pm.TOTAL_HPM_NOT_PAID, 0) AS UNPAID_HOUSEHOLDS,
           NVL(pm.TOTAL_HPM_NO_RIGHT, 0) AS NO_RIGHT_HOUSEHOLDS,
           NVL(pm.TOTAL_CASH, 0) AS TOTAL_CASH,
           ${ADJUSTED_PAID_SQL} AS TOTAL_PAID,
           NVL(pm.TOTAL_PAID_VALUE, 0) AS TOTAL_PAID_RAW,
           NVL(pm.TOTAL_VALUE_NOT_PAID, 0) AS TOTAL_NOT_PAID,
           pm.REMARKS, pm.CREATION_DATE, pm.UPDATE_DATE, pm.PAYMENT_AUTHORIZATION_DATE,
           sp.ACRONYM AS PROGRAM, sp.DESCRIPTION AS PROGRAM_DESC,
           oc.DESCRIPTION AS DELEGATION,
           dist.DESCRIPTION AS DISTRICT,
           prov.DESCRIPTION AS PROVINCE,
           psp.NAME AS PSP_NAME, psp.PSP_ALIAS,
           ps.DESCRIPTION AS STATION_NAME,
           tg.DESCRIPTION AS TARGET_GROUP,
           fs.DESCRIPTION AS FUND_SOURCE
         FROM ${SCHEMA}.PAYMENT_MAP pm
         JOIN ${SCHEMA}.SOCIAL_PROGRAM sp ON pm.SOCIAL_PROGRAM_ID = sp.ID
         JOIN ${SCHEMA}.ORGANIC_CLASSIFIER oc ON pm.ORGANIC_CLASSIFIER_ID = oc.ID
         LEFT JOIN ${SCHEMA}.TERRITORIAL_CLASSIFIER dist ON pm.DISTRICT_ID = dist.ID
         LEFT JOIN ${SCHEMA}.TERRITORIAL_CLASSIFIER prov ON dist.PARENT_ID = prov.ID
         LEFT JOIN ${SCHEMA}.PAYMENT_SERVICE_PROVIDER psp ON pm.PAYMENT_SERVICE_PROVIDER_ID = psp.ID
         LEFT JOIN ${SCHEMA}.PAYMENT_STATION ps ON pm.PAYMENT_STATION_ID = ps.ID
         LEFT JOIN ${SCHEMA}.LOOKUP tg ON pm.TARGET_GROUP_ID = tg.ID
         LEFT JOIN ${SCHEMA}.LOOKUP fs ON pm.FUND_SOURCE_ID = fs.ID
         WHERE pm.ID = :id`,
        { id }
      ),
      queryOne<Record<string, unknown>>(
        `SELECT
           pfr.ID, pfr.CODE, pfr.ISSUE_DATE, pfr.AVAILABLE_VALUE_PERCENTAGE, pfr.CREATION_DATE,
           pfrc.STATUS AS COMPLIANCE_STATUS, pfrc.AVAILABL_FUND_COMPLIANC_STATUS AS AVAIL_STATUS,
           p.ID AS PAYMENT_ID, p.TOTAL_CASH AS RECONCILED_CASH,
           p.NUMBER_OF_PAYED_HOUSEHOLD, p.NUMBER_OF_NOT_PAYED_HOUSEHOLD,
           pc.STATUS AS PAYMENT_COMPLIANCE_STATUS
         FROM ${SCHEMA}.PAYMENT_FUND_REQUEST pfr
         LEFT JOIN ${SCHEMA}.PAYMENT_FUND_REQUEST_COMPLIANC pfrc ON pfrc.PAYMENT_FUND_REQUEST_ID = pfr.ID AND pfrc.ACTIVE = 1
         LEFT JOIN ${SCHEMA}.PAYMENT p ON p.PAYMENT_FUND_REQUEST_ID = pfr.ID AND p.ACTIVE = 1
         LEFT JOIN ${SCHEMA}.PAYMENT_COMPLIANCE pc ON pc.PAYMENT_ID = p.ID AND pc.ACTIVE = 1
         WHERE pfr.PAYMENT_MAP_ID = :id AND pfr.ACTIVE = 1 AND ROWNUM = 1`,
        { id }
      ),
      query<Record<string, unknown>>(
        `SELECT
           NVL(pmb.PAYMENT_STATUS, 'PENDING') AS STATUS,
           COUNT(*) AS CNT,
           SUM(NVL(pmb.CASH_TO_PAY, 0)) AS CASH_TO_PAY,
           SUM(NVL(pmb.PAID_CASH, 0)) AS PAID_CASH
         FROM ${SCHEMA}.PAYMENT_MAP_BENEFICIARY pmb
         WHERE pmb.PAYMENT_MAP_ID = :id AND pmb.ACTIVE = 1
         GROUP BY NVL(pmb.PAYMENT_STATUS, 'PENDING')`,
        { id }
      ),
    ]);

    if (!mapRow) {
      res.status(404).json({ error: 'Mapa de pagamento não encontrado' });
      return;
    }

    const totalCash = Number(mapRow.TOTAL_CASH || 0);
    const totalPaid = Number(mapRow.TOTAL_PAID || 0);
    const totalPaidRaw = Number(mapRow.TOTAL_PAID_RAW || 0);

    res.json({
      map: {
        id: Number(mapRow.ID),
        code: String(mapRow.CODE || ''),
        year: Number(mapRow.YEAR),
        month: cleanText(String(mapRow.MONTH || '')),
        status: Number(mapRow.STATUS),
        statusLabel: MAP_STATUS_LABELS[Number(mapRow.STATUS)] || String(mapRow.STATUS),
        paymentType: Number(mapRow.PAYMENT_TYPE),
        paymentTypeLabel: PAYMENT_TYPE_LABELS[Number(mapRow.PAYMENT_TYPE)] || 'Numerário',
        category: String(mapRow.PAYMENT_CATEGORY || 'NORMAL_PAYMENT'),
        advanceAuth: mapRow.ADVANCE_PAYMENT_AUTHORIZATION ? String(mapRow.ADVANCE_PAYMENT_AUTHORIZATION) : null,
        households: Number(mapRow.HOUSEHOLDS || 0),
        paidHouseholds: Number(mapRow.PAID_HOUSEHOLDS || 0),
        unpaidHouseholds: Number(mapRow.UNPAID_HOUSEHOLDS || 0),
        noRightHouseholds: Number(mapRow.NO_RIGHT_HOUSEHOLDS || 0),
        totalCash,
        totalPaid,
        totalPaidRaw,
        totalNotPaid: Number(mapRow.TOTAL_NOT_PAID || 0),
        hasScaleAnomaly: totalCash > 0 && totalPaidRaw > totalCash * 1.05,
        executionRate: totalCash > 0 ? Math.round((totalPaid / totalCash) * 1000) / 10 : 0,
        remarks: mapRow.REMARKS ? cleanText(String(mapRow.REMARKS)) : null,
        creationDate: mapRow.CREATION_DATE,
        updateDate: mapRow.UPDATE_DATE,
        authorizationDate: mapRow.PAYMENT_AUTHORIZATION_DATE,
        program: cleanText(String(mapRow.PROGRAM || '')),
        programDesc: cleanText(String(mapRow.PROGRAM_DESC || '')),
        delegation: fullCleanDelegationName(String(mapRow.DELEGATION || '')),
        district: titleCaseMoz(cleanText(String(mapRow.DISTRICT || ''))),
        province: normalizeProvinceName(String(mapRow.PROVINCE || '')),
        pspName: mapRow.PSP_NAME ? cleanText(String(mapRow.PSP_NAME)) : 'Pagamento Directo',
        stationName: mapRow.STATION_NAME ? titleCaseMoz(cleanText(String(mapRow.STATION_NAME))) : null,
        targetGroup: mapRow.TARGET_GROUP ? cleanText(String(mapRow.TARGET_GROUP)) : null,
        fundSource: mapRow.FUND_SOURCE ? cleanText(String(mapRow.FUND_SOURCE)) : null,
      },
      fundRequest: fundReqRow
        ? {
            id: Number(fundReqRow.ID),
            code: String(fundReqRow.CODE || ''),
            issueDate: fundReqRow.ISSUE_DATE,
            availablePercentage: Number(fundReqRow.AVAILABLE_VALUE_PERCENTAGE || 0),
            complianceStatus: Number(fundReqRow.COMPLIANCE_STATUS || 0),
            availableComplianceStatus: String(fundReqRow.AVAIL_STATUS || 'UNDEFINED'),
            paymentId: fundReqRow.PAYMENT_ID ? Number(fundReqRow.PAYMENT_ID) : null,
            reconciledCash: Number(fundReqRow.RECONCILED_CASH || 0),
            reconciledPaidHouseholds: Number(fundReqRow.NUMBER_OF_PAYED_HOUSEHOLD || 0),
            reconciledUnpaidHouseholds: Number(fundReqRow.NUMBER_OF_NOT_PAYED_HOUSEHOLD || 0),
            paymentComplianceStatus: fundReqRow.PAYMENT_COMPLIANCE_STATUS !== null ? Number(fundReqRow.PAYMENT_COMPLIANCE_STATUS) : null,
          }
        : null,
      beneficiaryBreakdown: statusBreakdown.map((s) => ({
        status: String(s.STATUS),
        label: BENEFICIARY_STATUS_LABELS[String(s.STATUS)] || 'Pendente',
        count: Number(s.CNT || 0),
        cashToPay: Number(s.CASH_TO_PAY || 0),
        paidCash: Number(s.PAID_CASH || 0),
      })),
    });
  } catch (err: unknown) {
    console.error('[GET /api/maps/:id]', err);
    res.status(500).json({ error: err instanceof Error ? err.message : String(err) });
  }
});

// 3. Beneficiários de um Mapa específico (acesso indexado instantâneo por PAYMENT_MAP_ID)
router.get('/maps/:id/beneficiaries', async (req, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isFinite(id)) {
      res.status(400).json({ error: 'ID inválido' });
      return;
    }
    const page = Math.max(1, Number(req.query.page || 1));
    const pageSize = Math.min(100, Math.max(10, Number(req.query.pageSize || 25)));
    const offset = (page - 1) * pageSize;
    const status = req.query.status ? String(req.query.status) : null;
    const search = req.query.search ? String(req.query.search).trim() : null;

    const clauses = ['pmb.PAYMENT_MAP_ID = :id', 'pmb.ACTIVE = 1'];
    const binds: Record<string, unknown> = { id };

    if (status && status !== 'all') {
      if (status === 'PENDING') {
        clauses.push('pmb.PAYMENT_STATUS IS NULL');
      } else {
        clauses.push('pmb.PAYMENT_STATUS = :b_status');
        binds.b_status = status;
      }
    }

    if (search) {
      clauses.push(
        '(UPPER(h.CODE) LIKE :b_q OR UPPER(NVL(hb.MAIN_RECEIVER_NAME, hp.NAME)) LIKE :b_q OR UPPER(NVL(pmb.ACCOUNT_NUMBER, \'\')) LIKE :b_q OR UPPER(NVL(hb.MAIN_RECEIVER_NUIB, \'\')) LIKE :b_q)'
      );
      binds.b_q = `%${search.toUpperCase()}%`;
    }

    const whereSql = clauses.join(' AND ');

    const [countRow, rows] = await Promise.all([
      queryOne<{ TOTAL: number }>(
        `SELECT COUNT(*) AS TOTAL
         FROM ${SCHEMA}.PAYMENT_MAP_BENEFICIARY pmb
         JOIN ${SCHEMA}.HOUSEHOLD_BENEFICIARY hb ON pmb.HOUSEHOLD_BENEFICIARY_ID = hb.ID
         JOIN ${SCHEMA}.HOUSEHOLD h ON hb.HOUSEHOLD_ID = h.ID
         LEFT JOIN ${SCHEMA}.HOUSEHOLD_PERSON hp ON hb.MAIN_RECEIVER_NUIB = hp.NUIB
         WHERE ${whereSql}`,
        binds
      ),
      query<Record<string, unknown>>(
        `SELECT * FROM (
           SELECT inner_q.*, ROWNUM AS RN FROM (
             SELECT
               pmb.ID,
               h.CODE AS HOUSEHOLD_CODE,
               COALESCE(hp.NAME || ' ' || hp.LAST_NAME, hb.MAIN_RECEIVER_NAME) AS FULL_NAME,
               hb.MAIN_RECEIVER_NUIB AS NUIB,
               hp.GENDER,
               pmb.ACCOUNT_NUMBER,
               NVL(pmb.CASH_TO_PAY, 0) AS CASH_TO_PAY,
               NVL(pmb.PAID_CASH, 0) AS PAID_CASH,
               NVL(pmb.DIFFERENTIAL_CASH, 0) AS DIFFERENTIAL_CASH,
               NVL(pmb.PAYMENT_STATUS, 'PENDING') AS PAYMENT_STATUS,
               pmb.RECEIPT_NUMBER,
               pmb.REMARKS,
               pmb.SENT_STATUS,
               pmb.UPDATE_DATE,
               ne.DESCRIPTION AS NEIGHBORHOOD
             FROM ${SCHEMA}.PAYMENT_MAP_BENEFICIARY pmb
             JOIN ${SCHEMA}.HOUSEHOLD_BENEFICIARY hb ON pmb.HOUSEHOLD_BENEFICIARY_ID = hb.ID
             JOIN ${SCHEMA}.HOUSEHOLD h ON hb.HOUSEHOLD_ID = h.ID
             LEFT JOIN ${SCHEMA}.HOUSEHOLD_PERSON hp ON hb.MAIN_RECEIVER_NUIB = hp.NUIB
             LEFT JOIN ${SCHEMA}.ADDRESS ad ON pmb.ADDRESS_ID = ad.ID
             LEFT JOIN ${SCHEMA}.TERRITORIAL_CLASSIFIER ne ON ad.TERRITORIAL_CLASSIFIER_ID = ne.ID
             WHERE ${whereSql}
             ORDER BY pmb.ID ASC
           ) inner_q
           WHERE ROWNUM <= :p_end
         ) WHERE RN > :p_start`,
        { ...binds, p_start: offset, p_end: offset + pageSize }
      ),
    ]);

    const total = Number(countRow?.TOTAL || 0);
    res.json({
      items: rows.map((r) => ({
        id: Number(r.ID),
        householdCode: String(r.HOUSEHOLD_CODE || ''),
        fullName: titleCaseMoz(cleanText(String(r.FULL_NAME || 'Sem Nome'))),
        nuib: r.NUIB ? String(r.NUIB) : null,
        gender: r.GENDER ? String(r.GENDER) : null,
        accountNumber: r.ACCOUNT_NUMBER ? String(r.ACCOUNT_NUMBER) : null,
        cashToPay: Number(r.CASH_TO_PAY || 0),
        paidCash: Number(r.PAID_CASH || 0),
        differentialCash: Number(r.DIFFERENTIAL_CASH || 0),
        paymentStatus: String(r.PAYMENT_STATUS),
        paymentStatusLabel: BENEFICIARY_STATUS_LABELS[String(r.PAYMENT_STATUS)] || 'Pendente',
        receiptNumber: r.RECEIPT_NUMBER ? String(r.RECEIPT_NUMBER) : null,
        remarks: r.REMARKS ? cleanText(String(r.REMARKS)) : null,
        sentStatus: r.SENT_STATUS ? String(r.SENT_STATUS) : null,
        neighborhood: r.NEIGHBORHOOD ? titleCaseMoz(cleanText(String(r.NEIGHBORHOOD))) : null,
        updateDate: r.UPDATE_DATE,
      })),
      pagination: {
        page,
        pageSize,
        total,
        totalPages: Math.ceil(total / pageSize),
      },
    });
  } catch (err: unknown) {
    console.error('[GET /api/maps/:id/beneficiaries]', err);
    res.status(500).json({ error: err instanceof Error ? err.message : String(err) });
  }
});

// 4. Pesquisa global de histórico de pagamentos de um beneficiário por Código de Agregado / NUIB / Conta
router.get('/beneficiaries/search', async (req, res) => {
  try {
    const q = String(req.query.q || '').trim();
    if (q.length < 4) {
      res.status(400).json({ error: 'Introduza pelo menos 4 caracteres (Código de Agregado, NUIB ou Nº de Conta).' });
      return;
    }

    const rows = await query<Record<string, unknown>>(
      `SELECT * FROM (
         SELECT
           pmb.ID,
           pm.ID AS MAP_ID,
           pm.CODE AS MAP_CODE,
           pm.YEAR,
           pm.MONTH,
           sp.ACRONYM AS PROGRAM,
           oc.DESCRIPTION AS DELEGATION,
           h.CODE AS HOUSEHOLD_CODE,
           hb.MAIN_RECEIVER_NAME AS RECEIVER_NAME,
           hb.MAIN_RECEIVER_NUIB AS NUIB,
           pmb.ACCOUNT_NUMBER,
           NVL(pmb.CASH_TO_PAY, 0) AS CASH_TO_PAY,
           NVL(pmb.PAID_CASH, 0) AS PAID_CASH,
           NVL(pmb.PAYMENT_STATUS, 'PENDING') AS PAYMENT_STATUS,
           pmb.RECEIPT_NUMBER,
           pmb.REMARKS,
           pmb.CREATION_DATE
         FROM ${SCHEMA}.HOUSEHOLD h
         JOIN ${SCHEMA}.HOUSEHOLD_BENEFICIARY hb ON hb.HOUSEHOLD_ID = h.ID
         JOIN ${SCHEMA}.PAYMENT_MAP_BENEFICIARY pmb ON pmb.HOUSEHOLD_BENEFICIARY_ID = hb.ID AND pmb.ACTIVE = 1
         JOIN ${SCHEMA}.PAYMENT_MAP pm ON pmb.PAYMENT_MAP_ID = pm.ID AND pm.ACTIVE = 1
         JOIN ${SCHEMA}.SOCIAL_PROGRAM sp ON pm.SOCIAL_PROGRAM_ID = sp.ID
         JOIN ${SCHEMA}.ORGANIC_CLASSIFIER oc ON pm.ORGANIC_CLASSIFIER_ID = oc.ID
         WHERE h.CODE = :exact_q
            OR hb.MAIN_RECEIVER_NUIB = :exact_q
            OR UPPER(h.CODE) LIKE :like_q
         ORDER BY pm.YEAR DESC, pmb.CREATION_DATE DESC
       ) WHERE ROWNUM <= 50`,
      { exact_q: q, like_q: `${q.toUpperCase()}%` }
    );

    res.json({
      query: q,
      items: rows.map((r) => ({
        id: Number(r.ID),
        mapId: Number(r.MAP_ID),
        mapCode: String(r.MAP_CODE || ''),
        year: Number(r.YEAR),
        month: cleanText(String(r.MONTH || '')),
        program: cleanText(String(r.PROGRAM || '')),
        delegation: shortDelegationName(String(r.DELEGATION || '')),
        householdCode: String(r.HOUSEHOLD_CODE || ''),
        receiverName: titleCaseMoz(cleanText(String(r.RECEIVER_NAME || ''))),
        nuib: r.NUIB ? String(r.NUIB) : null,
        accountNumber: r.ACCOUNT_NUMBER ? String(r.ACCOUNT_NUMBER) : null,
        cashToPay: Number(r.CASH_TO_PAY || 0),
        paidCash: Number(r.PAID_CASH || 0),
        paymentStatus: String(r.PAYMENT_STATUS),
        paymentStatusLabel: BENEFICIARY_STATUS_LABELS[String(r.PAYMENT_STATUS)] || 'Pendente',
        receiptNumber: r.RECEIPT_NUMBER ? String(r.RECEIPT_NUMBER) : null,
        remarks: r.REMARKS ? cleanText(String(r.REMARKS)) : null,
        creationDate: r.CREATION_DATE,
      })),
    });
  } catch (err: unknown) {
    console.error('[GET /api/beneficiaries/search]', err);
    res.status(500).json({ error: err instanceof Error ? err.message : String(err) });
  }
});

// 5. Motor de Auditoria, Qualidade de Dados e Detecção Automática de Anomalias
router.get('/audit', async (req, res) => {
  try {
    const filters = parseFilters(req);
    const cacheKey = filterCacheKey('audit', filters);

    const result = await cachedQuery(cacheKey, filters.refresh, async () => {
      const { whereSql, binds } = buildPaymentMapWhere(filters);

      const [summaryRow, scaleAnomalyRows, zeroValueRows, pendingAdvanceRows, tableCounts] = await Promise.all([
        queryOne<Record<string, number>>(
          `SELECT
             COUNT(*) AS TOTAL_MAPS,
             SUM(CASE WHEN NVL(pm.TOTAL_CASH, 0) > 0 AND NVL(pm.TOTAL_PAID_VALUE, 0) > pm.TOTAL_CASH * 1.05 THEN 1 ELSE 0 END) AS SCALE_ANOMALY_COUNT,
             SUM(CASE WHEN NVL(pm.TOTAL_CASH, 0) > 0 AND NVL(pm.TOTAL_PAID_VALUE, 0) > pm.TOTAL_CASH * 1.05 THEN NVL(pm.TOTAL_PAID_VALUE, 0) - pm.TOTAL_CASH ELSE 0 END) AS SCALE_EXCESS_VALUE,
             SUM(CASE WHEN (pm.TOTAL_CASH IS NULL OR pm.TOTAL_CASH = 0) AND NVL(pm.NUMBER_OF_HOUSHOLDS, 0) > 0 THEN 1 ELSE 0 END) AS ZERO_VALUE_COUNT,
             SUM(CASE WHEN pm.PAYMENT_CATEGORY = 'ADVANCE_PAYMENT' AND pm.ADVANCE_PAYMENT_AUTHORIZATION = 'AUTHORIZATION_PENDING' THEN 1 ELSE 0 END) AS PENDING_ADVANCE_COUNT,
             SUM(CASE WHEN pm.STATUS = 2 THEN 1 ELSE 0 END) AS PENDING_AUTH_COUNT,
             SUM(CASE WHEN pm.STATUS IN (4, 5) THEN 1 ELSE 0 END) AS ELECTRONIC_IN_FLIGHT_COUNT,
             SUM(CASE WHEN pm.PAYMENT_TYPE = -1 THEN 1 ELSE 0 END) AS INVALID_TYPE_COUNT
           FROM ${SCHEMA}.PAYMENT_MAP pm
           LEFT JOIN ${SCHEMA}.TERRITORIAL_CLASSIFIER dist ON pm.DISTRICT_ID = dist.ID
           WHERE ${whereSql}`,
          binds
        ),

        // Top 30 mapas com anomalia de escala (ex. 100x PASD-DAG)
        query<Record<string, unknown>>(
          `SELECT * FROM (
             SELECT
               pm.ID, pm.CODE, pm.YEAR, pm.MONTH, pm.STATUS,
               NVL(pm.NUMBER_OF_HOUSHOLDS, 0) AS HOUSEHOLDS,
               NVL(pm.TOTAL_CASH, 0) AS TOTAL_CASH,
               NVL(pm.TOTAL_PAID_VALUE, 0) AS TOTAL_PAID_RAW,
               ${ADJUSTED_PAID_SQL} AS TOTAL_PAID_ADJUSTED,
               ROUND(NVL(pm.TOTAL_PAID_VALUE, 0) / NULLIF(pm.TOTAL_CASH, 0), 2) AS RATIO,
               sp.ACRONYM AS PROGRAM,
               oc.DESCRIPTION AS DELEGATION,
               prov.DESCRIPTION AS PROVINCE
             FROM ${SCHEMA}.PAYMENT_MAP pm
             JOIN ${SCHEMA}.SOCIAL_PROGRAM sp ON pm.SOCIAL_PROGRAM_ID = sp.ID
             JOIN ${SCHEMA}.ORGANIC_CLASSIFIER oc ON pm.ORGANIC_CLASSIFIER_ID = oc.ID
             LEFT JOIN ${SCHEMA}.TERRITORIAL_CLASSIFIER dist ON pm.DISTRICT_ID = dist.ID
             LEFT JOIN ${SCHEMA}.TERRITORIAL_CLASSIFIER prov ON dist.PARENT_ID = prov.ID
             WHERE ${whereSql}
               AND NVL(pm.TOTAL_CASH, 0) > 0
               AND NVL(pm.TOTAL_PAID_VALUE, 0) > pm.TOTAL_CASH * 1.05
             ORDER BY (NVL(pm.TOTAL_PAID_VALUE, 0) - pm.TOTAL_CASH) DESC
           ) WHERE ROWNUM <= 30`,
          binds
        ),

        // Mapas com valor zero mas com agregados
        query<Record<string, unknown>>(
          `SELECT * FROM (
             SELECT
               pm.ID, pm.CODE, pm.YEAR, pm.MONTH, pm.STATUS,
               NVL(pm.NUMBER_OF_HOUSHOLDS, 0) AS HOUSEHOLDS,
               sp.ACRONYM AS PROGRAM,
               oc.DESCRIPTION AS DELEGATION,
               pm.CREATION_DATE
             FROM ${SCHEMA}.PAYMENT_MAP pm
             JOIN ${SCHEMA}.SOCIAL_PROGRAM sp ON pm.SOCIAL_PROGRAM_ID = sp.ID
             JOIN ${SCHEMA}.ORGANIC_CLASSIFIER oc ON pm.ORGANIC_CLASSIFIER_ID = oc.ID
             LEFT JOIN ${SCHEMA}.TERRITORIAL_CLASSIFIER dist ON pm.DISTRICT_ID = dist.ID
             WHERE ${whereSql}
               AND (pm.TOTAL_CASH IS NULL OR pm.TOTAL_CASH = 0)
               AND NVL(pm.NUMBER_OF_HOUSHOLDS, 0) > 0
             ORDER BY pm.CREATION_DATE DESC
           ) WHERE ROWNUM <= 20`,
          binds
        ),

        // Mapas Antecipados Pendentes de Autorização
        query<Record<string, unknown>>(
          `SELECT * FROM (
             SELECT
               pm.ID, pm.CODE, pm.YEAR, pm.MONTH, pm.STATUS,
               NVL(pm.NUMBER_OF_HOUSHOLDS, 0) AS HOUSEHOLDS,
               NVL(pm.TOTAL_CASH, 0) AS TOTAL_CASH,
               sp.ACRONYM AS PROGRAM,
               oc.DESCRIPTION AS DELEGATION,
               pm.CREATION_DATE
             FROM ${SCHEMA}.PAYMENT_MAP pm
             JOIN ${SCHEMA}.SOCIAL_PROGRAM sp ON pm.SOCIAL_PROGRAM_ID = sp.ID
             JOIN ${SCHEMA}.ORGANIC_CLASSIFIER oc ON pm.ORGANIC_CLASSIFIER_ID = oc.ID
             LEFT JOIN ${SCHEMA}.TERRITORIAL_CLASSIFIER dist ON pm.DISTRICT_ID = dist.ID
             WHERE ${whereSql}
               AND pm.PAYMENT_CATEGORY = 'ADVANCE_PAYMENT'
               AND pm.ADVANCE_PAYMENT_AUTHORIZATION = 'AUTHORIZATION_PENDING'
             ORDER BY NVL(pm.TOTAL_CASH, 0) DESC
           ) WHERE ROWNUM <= 20`,
          binds
        ),

        // Inventário de tabelas de pagamentos no Oracle (estatísticas do dicionário ALL_TABLES — instantâneo!)
        query<{ TABLE_NAME: string; NUM_ROWS: number; LAST_ANALYZED: Date }>(
          `SELECT TABLE_NAME, NVL(NUM_ROWS, 0) AS NUM_ROWS, LAST_ANALYZED
           FROM ALL_TABLES
           WHERE OWNER = :owner
             AND TABLE_NAME IN (
               'PAYMENT_MAP', 'PAYMENT_MAP_BENEFICIARY', 'MONTH_REFERENCE',
               'TARGET_GROUP_PAYMENT_REPORT', 'PAYMENT_FUND_REQUEST',
               'PAYMENT_FUND_REQUEST_COMPLIANC', 'PAYMENT', 'PAYMENT_COMPLIANCE',
               'PAYMENT_MOVIMENT', 'PAYMENT_SERVICE_PROVIDER', 'PAYMENT_STATION',
               'BUDGET', 'SOCIAL_PROGRAM', 'ORGANIC_CLASSIFIER'
             )
           ORDER BY NUM_ROWS DESC`,
          { owner: SCHEMA }
        ),
      ]);

      const totalMaps = Number(summaryRow?.TOTAL_MAPS || 0);
      const scaleAnomaliesCount = Number(summaryRow?.SCALE_ANOMALY_COUNT || 0);
      const zeroValueCount = Number(summaryRow?.ZERO_VALUE_COUNT || 0);
      const qualityScore =
        totalMaps > 0
          ? Math.max(0, Math.round((1 - (scaleAnomaliesCount + zeroValueCount) / totalMaps) * 1000) / 10)
          : 100;

      return {
        summary: {
          totalMaps,
          qualityScore,
          scaleAnomalyCount: scaleAnomaliesCount,
          scaleExcessValue: Number(summaryRow?.SCALE_EXCESS_VALUE || 0),
          zeroValueCount,
          pendingAdvanceCount: Number(summaryRow?.PENDING_ADVANCE_COUNT || 0),
          pendingAuthCount: Number(summaryRow?.PENDING_AUTH_COUNT || 0),
          electronicInFlightCount: Number(summaryRow?.ELECTRONIC_IN_FLIGHT_COUNT || 0),
          invalidTypeCount: Number(summaryRow?.INVALID_TYPE_COUNT || 0),
        },
        scaleAnomalies: scaleAnomalyRows.map((r) => ({
          id: Number(r.ID),
          code: String(r.CODE || ''),
          year: Number(r.YEAR),
          month: cleanText(String(r.MONTH || '')),
          statusLabel: MAP_STATUS_LABELS[Number(r.STATUS)] || String(r.STATUS),
          households: Number(r.HOUSEHOLDS || 0),
          totalCash: Number(r.TOTAL_CASH || 0),
          totalPaidRaw: Number(r.TOTAL_PAID_RAW || 0),
          totalPaidAdjusted: Number(r.TOTAL_PAID_ADJUSTED || 0),
          ratio: Number(r.RATIO || 0),
          program: cleanText(String(r.PROGRAM || '')),
          delegation: shortDelegationName(String(r.DELEGATION || '')),
          province: normalizeProvinceName(String(r.PROVINCE || '')),
        })),
        zeroValueMaps: zeroValueRows.map((r) => ({
          id: Number(r.ID),
          code: String(r.CODE || ''),
          year: Number(r.YEAR),
          month: cleanText(String(r.MONTH || '')),
          statusLabel: MAP_STATUS_LABELS[Number(r.STATUS)] || String(r.STATUS),
          households: Number(r.HOUSEHOLDS || 0),
          program: cleanText(String(r.PROGRAM || '')),
          delegation: shortDelegationName(String(r.DELEGATION || '')),
          creationDate: r.CREATION_DATE,
        })),
        pendingAdvanceMaps: pendingAdvanceRows.map((r) => ({
          id: Number(r.ID),
          code: String(r.CODE || ''),
          year: Number(r.YEAR),
          month: cleanText(String(r.MONTH || '')),
          statusLabel: MAP_STATUS_LABELS[Number(r.STATUS)] || String(r.STATUS),
          households: Number(r.HOUSEHOLDS || 0),
          totalCash: Number(r.TOTAL_CASH || 0),
          program: cleanText(String(r.PROGRAM || '')),
          delegation: shortDelegationName(String(r.DELEGATION || '')),
          creationDate: r.CREATION_DATE,
        })),
        tables: tableCounts.map((t) => ({
          tableName: t.TABLE_NAME,
          estimatedRows: Number(t.NUM_ROWS || 0),
          lastAnalyzed: t.LAST_ANALYZED,
        })),
      };
    });

    res.json({
      ...result.data,
      _meta: { fromCache: result.fromCache, cachedAt: result.cachedAt, queryMs: result.queryMs },
    });
  } catch (err: unknown) {
    console.error('[GET /api/audit]', err);
    res.status(500).json({ error: err instanceof Error ? err.message : String(err) });
  }
});

// 6. Exportação Real em Excel (.xlsx) ou CSV dos Mapas Filtrados
router.get('/export/maps', async (req, res) => {
  try {
    const filters = parseFilters(req);
    const format = String(req.query.format || 'xlsx').toLowerCase();
    const { whereSql, binds } = buildPaymentMapWhere(filters);

    const rows = await query<Record<string, unknown>>(
      `SELECT * FROM (
         SELECT
           pm.CODE, pm.YEAR, pm.MONTH, pm.STATUS, NVL(pm.PAYMENT_TYPE, 0) AS PAYMENT_TYPE,
           sp.ACRONYM AS PROGRAM,
           oc.DESCRIPTION AS DELEGATION,
           dist.DESCRIPTION AS DISTRICT,
           prov.DESCRIPTION AS PROVINCE,
           NVL(psp.NAME, 'Pagamento Directo') AS PSP_NAME,
           NVL(pm.NUMBER_OF_HOUSHOLDS, 0) AS HOUSEHOLDS,
           NVL(pm.TOTAL_HPM_SUCCESS_PAID, 0) AS PAID_HOUSEHOLDS,
           NVL(pm.TOTAL_HPM_NOT_PAID, 0) AS UNPAID_HOUSEHOLDS,
           NVL(pm.TOTAL_CASH, 0) AS TOTAL_CASH,
           ${ADJUSTED_PAID_SQL} AS TOTAL_PAID,
           NVL(pm.TOTAL_VALUE_NOT_PAID, 0) AS TOTAL_NOT_PAID,
           pm.CREATION_DATE
         FROM ${SCHEMA}.PAYMENT_MAP pm
         JOIN ${SCHEMA}.SOCIAL_PROGRAM sp ON pm.SOCIAL_PROGRAM_ID = sp.ID
         JOIN ${SCHEMA}.ORGANIC_CLASSIFIER oc ON pm.ORGANIC_CLASSIFIER_ID = oc.ID
         LEFT JOIN ${SCHEMA}.TERRITORIAL_CLASSIFIER dist ON pm.DISTRICT_ID = dist.ID
         LEFT JOIN ${SCHEMA}.TERRITORIAL_CLASSIFIER prov ON dist.PARENT_ID = prov.ID
         LEFT JOIN ${SCHEMA}.PAYMENT_SERVICE_PROVIDER psp ON pm.PAYMENT_SERVICE_PROVIDER_ID = psp.ID
         WHERE ${whereSql}
         ORDER BY pm.CREATION_DATE DESC
       ) WHERE ROWNUM <= 5000`,
      binds
    );

    const filenameBase = `INAS_Monitoria_Pagamentos_${filters.year || 'Todos'}_${new Date().toISOString().slice(0, 10)}`;

    if (format === 'csv') {
      const header = [
        'Código do Mapa',
        'Ano',
        'Mês',
        'Província',
        'Delegação',
        'Distrito',
        'Programa Social',
        'Modalidade',
        'Provedor (PSP)',
        'Estado',
        'Agregados',
        'Pagos',
        'Não Pagos',
        'Valor Previsto (MT)',
        'Valor Pago (MT)',
        'Valor Não Pago (MT)',
        'Taxa Pagamento (%)',
      ];
      const csvLines = [header.join(';')];
      for (const r of rows) {
        const tc = Number(r.TOTAL_CASH || 0);
        const tp = Number(r.TOTAL_PAID || 0);
        const tnp = Number(r.TOTAL_NOT_PAID || 0);
        const rate = tc > 0 ? ((tp / tc) * 100).toFixed(1) : '0.0';
        const line = [
          String(r.CODE || ''),
          String(r.YEAR || ''),
          cleanText(String(r.MONTH || '')),
          normalizeProvinceName(String(r.PROVINCE || '')),
          shortDelegationName(String(r.DELEGATION || '')),
          titleCaseMoz(cleanText(String(r.DISTRICT || ''))),
          cleanText(String(r.PROGRAM || '')),
          PAYMENT_TYPE_LABELS[Number(r.PAYMENT_TYPE)] || 'Numerário (Manual)',
          cleanText(String(r.PSP_NAME || '')),
          MAP_STATUS_LABELS[Number(r.STATUS)] || String(r.STATUS),
          Number(r.HOUSEHOLDS || 0),
          Number(r.PAID_HOUSEHOLDS || 0),
          Number(r.UNPAID_HOUSEHOLDS || 0),
          tc.toFixed(2),
          tp.toFixed(2),
          tnp.toFixed(2),
          rate,
        ].map((v) => `"${String(v).replace(/"/g, '""')}"`);
        csvLines.push(line.join(';'));
      }
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', `attachment; filename="${filenameBase}.csv"`);
      res.send('\uFEFF' + csvLines.join('\r\n'));
      return;
    }

    const workbook = new ExcelJS.Workbook();
    workbook.creator = 'INAS, IP · Monitoria de Pagamentos';
    workbook.created = new Date();
    const sheet = workbook.addWorksheet('Mapas de Pagamento', {
      views: [{ state: 'frozen', ySplit: 1 }],
    });

    sheet.columns = [
      { header: 'Código do Mapa', key: 'code', width: 34 },
      { header: 'Ano', key: 'year', width: 8 },
      { header: 'Meses', key: 'month', width: 22 },
      { header: 'Província', key: 'province', width: 18 },
      { header: 'Delegação', key: 'delegation', width: 26 },
      { header: 'Distrito', key: 'district', width: 20 },
      { header: 'Programa', key: 'program', width: 18 },
      { header: 'Tipo de Pagamento', key: 'type', width: 20 },
      { header: 'Provedor de Pagamento', key: 'psp', width: 28 },
      { header: 'Estado', key: 'status', width: 20 },
      { header: 'Agregados', key: 'households', width: 13 },
      { header: 'Pagos', key: 'paidHouseholds', width: 12 },
      { header: 'Não Pagos', key: 'unpaidHouseholds', width: 12 },
      { header: 'Valor Previsto (MT)', key: 'totalCash', width: 20 },
      { header: 'Valor Pago (MT)', key: 'totalPaid', width: 20 },
      { header: 'Valor Não Pago (MT)', key: 'totalNotPaid', width: 20 },
      { header: 'Taxa Pagamento (%)', key: 'execRate', width: 16 },
    ];

    const headerRow = sheet.getRow(1);
    headerRow.font = { bold: true, color: { argb: 'FFFFFFFF' }, size: 11 };
    headerRow.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF006B38' } };
    headerRow.alignment = { vertical: 'middle', horizontal: 'center' };
    headerRow.height = 24;

    for (const r of rows) {
      const tc = Number(r.TOTAL_CASH || 0);
      const tp = Number(r.TOTAL_PAID || 0);
      sheet.addRow({
        code: String(r.CODE || ''),
        year: Number(r.YEAR),
        month: cleanText(String(r.MONTH || '')),
        province: normalizeProvinceName(String(r.PROVINCE || '')),
        delegation: shortDelegationName(String(r.DELEGATION || '')),
        district: titleCaseMoz(cleanText(String(r.DISTRICT || ''))),
        program: cleanText(String(r.PROGRAM || '')),
        type: PAYMENT_TYPE_LABELS[Number(r.PAYMENT_TYPE)] || 'Numerário',
        psp: cleanText(String(r.PSP_NAME || '')),
        status: MAP_STATUS_LABELS[Number(r.STATUS)] || String(r.STATUS),
        households: Number(r.HOUSEHOLDS || 0),
        paidHouseholds: Number(r.PAID_HOUSEHOLDS || 0),
        unpaidHouseholds: Number(r.UNPAID_HOUSEHOLDS || 0),
        totalCash: tc,
        totalPaid: tp,
        totalNotPaid: Number(r.TOTAL_NOT_PAID || 0),
        execRate: tc > 0 ? Math.round((tp / tc) * 1000) / 1000 : 0,
      });
    }

    sheet.getColumn('totalCash').numFmt = '#,##0.00';
    sheet.getColumn('totalPaid').numFmt = '#,##0.00';
    sheet.getColumn('totalNotPaid').numFmt = '#,##0.00';
    sheet.getColumn('execRate').numFmt = '0.0%';
    sheet.getColumn('households').numFmt = '#,##0';
    sheet.getColumn('paidHouseholds').numFmt = '#,##0';
    sheet.getColumn('unpaidHouseholds').numFmt = '#,##0';

    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', `attachment; filename="${filenameBase}.xlsx"`);
    await workbook.xlsx.write(res);
    res.end();
  } catch (err: unknown) {
    console.error('[GET /api/export/maps]', err);
    res.status(500).json({ error: err instanceof Error ? err.message : String(err) });
  }
});

export default router;
