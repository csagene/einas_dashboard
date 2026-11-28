export type PageId =
  | 'executive'
  | 'geography'
  | 'programs'
  | 'operations'
  | 'explorer';

export interface FilterState {
  year: number | null;
  months: number[];
  province: string | null;
  delegationId: number | null;
  districtId: number | null;
  programId: number | null;
  paymentType: number | null;
  status: number | null;
  pspId: number | null;
  fundSourceId: number | null;
}

export interface ApiMeta {
  fromCache: boolean;
  cachedAt: string;
  queryMs: number;
}

export interface HealthResponse {
  status: 'ok' | 'degraded' | 'error';
  oracle: {
    connected: boolean;
    latencyMs: number;
    database: string;
    host: string;
    schema: string;
    version: string | null;
    serverTime: string | null;
    poolOpen: number;
    poolInUse: number;
    error: string | null;
  };
  cache: {
    size: number;
    hits: number;
    misses: number;
    hitRate: number;
    ttlSeconds: number;
  };
  timestamp: string;
}

export interface FiltersMetadata {
  years: Array<{ year: number; mapsCount: number }>;
  defaultYear: number;
  provinces: string[];
  delegations: Array<{
    id: number;
    code: string;
    name: string;
    shortName: string;
    province: string;
  }>;
  programs: Array<{
    id: number;
    acronym: string;
    description: string;
    mapsCount: number;
  }>;
  psps: Array<{
    id: number;
    code: string;
    name: string;
    alias: string | null;
    isElectronic: boolean;
    mapsCount: number;
  }>;
  fundSources: Array<{ id: number; code: string; description: string }>;
  statuses: Array<{ value: number; label: string }>;
  paymentTypes: Array<{ value: number; label: string }>;
  categories: Array<{ value: string; label: string }>;
  _meta?: ApiMeta;
}

export interface ExecutiveData {
  kpis: {
    totalMaps: number;
    totalProgrammed: number;
    totalPaid: number;
    totalPaidRaw: number;
    totalNotPaid: number;
    totalHouseholds: number;
    paidHouseholds: number;
    unpaidHouseholds: number;
    noRightHouseholds: number;
    reconciledMaps: number;
    pendingAuthMaps: number;
    inProgressMaps: number;
    draftOrFinalMaps: number;
    electronicMaps: number;
    electronicPaid?: number;
    manualPaid?: number;
    electronicValue: number;
    electronicShare: number;
    advanceMaps: number;
    anomalyMaps: number;
    executionRate: number;
    coverageRate: number;
    reconciliationRate: number;
    avgPerHousehold: number;
    gender: {
      men: number;
      women: number;
      menTotal?: number;
      womenTotal?: number;
      basis?: 'paid' | 'expected';
      womenPct: number;
      menPct: number;
      includedBeneficiaries: number;
      excludedBeneficiaries: number;
      processedMembers: number;
      paidMembers: number;
    };
    yoy: {
      previousYear: number | null;
      programmedDelta: number | null;
      paidDelta: number | null;
      mapsDelta: number | null;
      householdsDelta: number | null;
      paidHouseholdsDelta: number | null;
    } | null;
  };
  monthly: Array<{
    month: number;
    label: string;
    programmed: number;
    paid: number;
    unpaid: number;
    beneficiaries: number;
    paidBeneficiaries: number;
    unpaidBeneficiaries: number;
    men: number;
    women: number;
    maps: number;
    executionRate: number;
  }>;
  annual: Array<{
    year: number;
    maps: number;
    programmed: number;
    paid: number;
    notPaid?: number;
    households: number;
    paidHouseholds: number;
    electronicMaps: number;
    executionRate: number;
  }>;
  provinces: Array<{
    province: string;
    maps: number;
    programmed: number;
    paid: number;
    notPaid: number;
    households: number;
    paidHouseholds: number;
    unpaidHouseholds: number;
    reconciledMaps: number;
    executionRate: number;
    coverageRate: number;
    reconciliationRate: number;
  }>;
  programs: Array<{
    id: number;
    acronym: string;
    description: string;
    maps: number;
    programmed: number;
    paid: number;
    notPaid?: number;
    households: number;
    paidHouseholds: number;
    unpaidHouseholds?: number;
    reconciledMaps: number;
    executionRate: number;
    share: number;
  }>;
  channels: Array<{
    type: number;
    label: string;
    maps: number;
    programmed: number;
    paid: number;
    notPaid?: number;
    households: number;
    paidHouseholds: number;
    executionRate: number;
    share: number;
  }>;
  providers?: Array<{
    id: number;
    name: string;
    alias: string | null;
    isElectronic: boolean;
    maps: number;
    programmed: number;
    paid: number;
    notPaid: number;
    households: number;
    paidHouseholds: number;
    unpaidHouseholds: number;
    executionRate: number;
    share: number;
  }>;
  statuses: Array<{
    status: number;
    label: string;
    maps: number;
    programmed: number;
    paid: number;
    households: number;
  }>;
  topDelegations: Array<{
    id: number;
    name: string;
    province: string;
    maps: number;
    programmed: number;
    paid: number;
    notPaid?: number;
    households: number;
    paidHouseholds: number;
    unpaidHouseholds?: number;
    reconciledMaps: number;
    executionRate: number;
    reconciliationRate: number;
  }>;
  pipeline: Array<{ stage: string; count: number }>;
  _meta?: ApiMeta;
}

export interface GeographyData {
  provinces: Array<{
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
    men: number;
    women: number;
    womenPct: number;
    executionRate: number;
    coverageRate: number;
    reconciliationRate: number;
    electronicPct: number;
  }>;
  delegations: Array<{
    id: number;
    code: string;
    name: string;
    shortName: string;
    province: string;
    maps: number;
    districts: number;
    programmed: number;
    paid: number;
    notPaid: number;
    households: number;
    paidHouseholds: number;
    unpaidHouseholds: number;
    reconciledMaps: number;
    electronicMaps: number;
    executionRate: number;
    coverageRate: number;
    reconciliationRate: number;
    electronicPct: number;
  }>;
  districts: Array<{
    id: number;
    name: string;
    province: string;
    delegation: string;
    maps: number;
    stations: number;
    programmed: number;
    paid: number;
    households: number;
    paidHouseholds: number;
    unpaidHouseholds: number;
    reconciledMaps: number;
    executionRate: number;
    coverageRate: number;
  }>;
  heatmap: {
    provinces: string[];
    data: Array<{ province: string; month: number; monthLabel: string; paid: number }>;
  };
  _meta?: ApiMeta;
}

export interface DistrictDrilldown {
  districtId: number;
  adminPosts: Array<{
    id: number;
    name: string;
    localities: number;
    beneficiaries: number;
    paidBeneficiaries: number;
    unpaidBeneficiaries: number;
    programmed: number;
    paid: number;
    men: number;
    women: number;
    executionRate: number;
  }>;
  stations: Array<{
    id: number;
    code: string;
    name: string;
    maps: number;
    programmed: number;
    paid: number;
    households: number;
    paidHouseholds: number;
    executionRate: number;
  }>;
}

export interface ProgramsData {
  programs: Array<{
    id: number;
    acronym: string;
    description: string;
    maps: number;
    budget: number;
    programmed: number;
    paid: number;
    notPaid: number;
    households: number;
    paidHouseholds: number;
    unpaidHouseholds: number;
    reconciledMaps: number;
    electronicMaps: number;
    advanceMaps: number;
    executionRate: number;
    budgetExecutionRate: number | null;
    coverageRate: number;
    avgTicket: number;
  }>;
  targetGroups: Array<{
    code: string;
    description: string;
    program: string;
    processedBeneficiaries: number;
    paidBeneficiaries: number;
    unpaidBeneficiaries: number;
    includedBeneficiaries: number;
    excludedBeneficiaries: number;
    men: number;
    women: number;
    womenPct: number;
    programmed: number;
    paid: number;
    executionRate: number;
  }>;
  sankey: {
    nodes: Array<{ name: string }>;
    links: Array<{ source: string; target: string; value: number }>;
  };
  fundSources: Array<{
    name: string;
    maps: number;
    programmed: number;
    paid: number;
  }>;
  _meta?: ApiMeta;
}

export interface OperationsData {
  pipeline: Array<{ stage: string; maps: number; value: number }>;
  fundCompliance: Array<{ reqStatus: string; availStatus: string; count: number; value: number }>;
  paymentCompliance: Array<{ status: number; label: string; count: number; programmed: number; paid: number }>;
  advancePayments: Array<{
    category: string;
    rawCategory: string;
    authStatus: string;
    maps: number;
    programmed: number;
    paid: number;
  }>;
  fundAvailability: Array<{ percentage: number; label: string; count: number; value: number }>;
  sla: {
    avgDaysToFundReq: number;
    avgDaysToAuth: number;
    avgDaysToReconcile: number;
    stalledOver30Days: number;
    stalledValueOver30Days: number;
  };
  bottlenecks: Array<{
    id: number;
    code: string;
    year: number;
    month: string;
    status: number;
    statusLabel: string;
    paymentTypeLabel: string;
    category: string;
    households: number;
    totalCash: number;
    creationDate: string;
    daysOpen: number;
    program: string;
    delegation: string;
    province: string;
  }>;
  _meta?: ApiMeta;
}

export interface ProvidersData {
  providers: Array<{
    id: number;
    name: string;
    alias: string | null;
    type: string;
    isElectronic: boolean;
    maps: number;
    programmed: number;
    paid: number;
    notPaid: number;
    households: number;
    paidHouseholds: number;
    unpaidHouseholds: number;
    reconciledMaps: number;
    executionRate: number;
    successRate: number;
  }>;
  channelTrend: Array<{
    year: number;
    manualValue: number;
    electronicValue: number;
    manualMaps: number;
    electronicMaps: number;
    manualHouseholds: number;
    electronicHouseholds: number;
    electronicShare: number;
  }>;
  stations: Array<{
    id: number;
    code: string;
    name: string;
    delegation: string;
    province: string;
    maps: number;
    programmed: number;
    paid: number;
    households: number;
    paidHouseholds: number;
    unpaidHouseholds: number;
    executionRate: number;
  }>;
  failureReasons: Array<{ reason: string; count: number; value: number }>;
  _meta?: ApiMeta;
}

export interface PaymentMapRow {
  id: number;
  code: string;
  year: number;
  month: string;
  status: number;
  statusLabel: string;
  paymentType: number;
  paymentTypeLabel: string;
  category: string;
  advanceAuth: string | null;
  households: number;
  paidHouseholds: number;
  unpaidHouseholds: number;
  totalCash: number;
  totalPaid: number;
  totalPaidRaw: number;
  totalNotPaid: number;
  hasScaleAnomaly: boolean;
  executionRate: number;
  creationDate: string;
  updateDate: string;
  program: string;
  delegation: string;
  delegationFull: string;
  district: string;
  province: string;
  pspName: string;
  stationName: string | null;
  targetGroup: string | null;
  fundSource: string | null;
}

export interface MapsPageResponse {
  items: PaymentMapRow[];
  pagination: {
    page: number;
    pageSize: number;
    total: number;
    totalPages: number;
  };
}

export interface MapDetailResponse {
  map: PaymentMapRow & {
    noRightHouseholds: number;
    remarks: string | null;
    authorizationDate: string | null;
    programDesc: string;
  };
  fundRequest: {
    id: number;
    code: string;
    issueDate: string | null;
    availablePercentage: number;
    complianceStatus: number;
    availableComplianceStatus: string;
    paymentId: number | null;
    reconciledCash: number;
    reconciledPaidHouseholds: number;
    reconciledUnpaidHouseholds: number;
    paymentComplianceStatus: number | null;
  } | null;
  beneficiaryBreakdown: Array<{
    status: string;
    label: string;
    count: number;
    cashToPay: number;
    paidCash: number;
  }>;
}

export interface BeneficiaryPaymentRow {
  id: number;
  householdCode: string;
  fullName: string;
  nuib: string | null;
  gender: string | null;
  accountNumber: string | null;
  cashToPay: number;
  paidCash: number;
  differentialCash: number;
  paymentStatus: string;
  paymentStatusLabel: string;
  receiptNumber: string | null;
  remarks: string | null;
  sentStatus: string | null;
  neighborhood: string | null;
  updateDate: string | null;
}

export interface AuditData {
  summary: {
    totalMaps: number;
    qualityScore: number;
    scaleAnomalyCount: number;
    scaleExcessValue: number;
    zeroValueCount: number;
    pendingAdvanceCount: number;
    pendingAuthCount: number;
    electronicInFlightCount: number;
    invalidTypeCount: number;
  };
  scaleAnomalies: Array<{
    id: number;
    code: string;
    year: number;
    month: string;
    statusLabel: string;
    households: number;
    totalCash: number;
    totalPaidRaw: number;
    totalPaidAdjusted: number;
    ratio: number;
    program: string;
    delegation: string;
    province: string;
  }>;
  zeroValueMaps: Array<{
    id: number;
    code: string;
    year: number;
    month: string;
    statusLabel: string;
    households: number;
    program: string;
    delegation: string;
    creationDate: string;
  }>;
  pendingAdvanceMaps: Array<{
    id: number;
    code: string;
    year: number;
    month: string;
    statusLabel: string;
    households: number;
    totalCash: number;
    program: string;
    delegation: string;
    creationDate: string;
  }>;
  tables: Array<{
    tableName: string;
    estimatedRows: number;
    lastAnalyzed: string | null;
  }>;
  _meta?: ApiMeta;
}
