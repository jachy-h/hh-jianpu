import { ReportValidationError } from '../practiceReport/siteUsage';

export interface SiteInsightRow {
  readonly key: string;
  readonly total: number;
}

export interface SiteVitalSummary {
  readonly samples: number;
  readonly p75: number | null;
}

export interface SiteInsightDay {
  readonly date: string;
  readonly pageviews: number;
  readonly visits: number;
  readonly visitors: number;
}

export interface SiteUsageInsights {
  readonly version: 1;
  readonly startDate: string;
  readonly endDate: string;
  readonly days: readonly SiteInsightDay[];
  readonly summary: {
    readonly pageviews: number;
    readonly visits: number;
    readonly visitors: number;
    readonly bounceRate: { readonly visits: number; readonly bounces: number } | null;
    readonly averageDurationSeconds: number | null;
    readonly pages: readonly SiteInsightRow[] | null;
    readonly sources: readonly SiteInsightRow[] | null;
    readonly firstSources: readonly SiteInsightRow[] | null;
    readonly versions: readonly SiteInsightRow[] | null;
    readonly utmSources: readonly SiteInsightRow[] | null;
    readonly utmMediums: readonly SiteInsightRow[] | null;
    readonly utmCampaigns: readonly SiteInsightRow[] | null;
    readonly devices: readonly SiteInsightRow[] | null;
    readonly browsers: readonly SiteInsightRow[] | null;
    readonly os: readonly SiteInsightRow[] | null;
    readonly screens: readonly SiteInsightRow[] | null;
    readonly languages: readonly SiteInsightRow[] | null;
    readonly shortfalls?: Readonly<Record<string, number>>;
  };
  readonly vitals: Readonly<Record<string, SiteVitalSummary>>;
}

const DATE_KEY = /^\d{4}-\d{2}-\d{2}$/;
const ROW_FIELDS = [
  'pages', 'sources', 'firstSources', 'versions', 'utmSources', 'utmMediums', 'utmCampaigns',
  'devices', 'browsers', 'os', 'screens', 'languages',
] as const;
const OPTIONAL_ROW_FIELDS = new Set<string>(['firstSources', 'versions']);

function nonNegativeInteger(value: unknown, field: string): number {
  if (typeof value === 'number' && Number.isSafeInteger(value) && value >= 0) return value;
  if (typeof value === 'string' && /^\d+$/.test(value.trim())) {
    const parsed = Number(value.trim());
    if (Number.isSafeInteger(parsed) && parsed >= 0) return parsed;
  }
  throw new ReportValidationError('必须为非负整数', field);
}

function nonNegativeNumberOrNull(value: unknown, field: string): number | null {
  if (value === null) return null;
  if (typeof value === 'number' && Number.isFinite(value) && value >= 0) return value;
  throw new ReportValidationError('必须为非负数或空', field);
}

function parseDateKey(value: unknown, field: string): string {
  if (typeof value !== 'string' || !DATE_KEY.test(value)) {
    throw new ReportValidationError('必须是 YYYY-MM-DD 日期', field);
  }
  return value;
}

function parseRows(value: unknown, field: string): readonly SiteInsightRow[] | null {
  if (value === null) return null;
  if (!Array.isArray(value)) throw new ReportValidationError('必须是数组或空', field);
  return value.map((row, index) => {
    if (!row || typeof row !== 'object' || Array.isArray(row)) {
      throw new ReportValidationError('数组项必须是对象', `${field}[${index}]`);
    }
    const input = row as Record<string, unknown>;
    if (typeof input.key !== 'string') {
      throw new ReportValidationError('必须为字符串', `${field}[${index}].key`);
    }
    return {
      key: input.key,
      total: nonNegativeInteger(input.total, `${field}[${index}].total`),
    };
  });
}

function parseVitals(value: unknown): Readonly<Record<string, SiteVitalSummary>> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new ReportValidationError('必须是对象', 'vitals');
  }
  const result: Record<string, SiteVitalSummary> = {};
  for (const metric of ['LCP', 'INP', 'CLS', 'FCP', 'TTFB']) {
    const raw = (value as Record<string, unknown>)[metric];
    if (raw === undefined) continue;
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
      throw new ReportValidationError('必须是对象', `vitals.${metric}`);
    }
    const item = raw as Record<string, unknown>;
    result[metric] = {
      samples: nonNegativeInteger(item.samples, `vitals.${metric}.samples`),
      p75: nonNegativeNumberOrNull(item.p75, `vitals.${metric}.p75`),
    };
  }
  return result;
}

export function normalizeSiteUsageInsights(data: unknown): SiteUsageInsights {
  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    throw new ReportValidationError('站点访问洞察必须是对象');
  }
  const input = data as Record<string, unknown>;
  if (input.version !== 1) throw new ReportValidationError('版本必须为 1', 'version');
  const startDate = parseDateKey(input.startDate, 'startDate');
  const endDate = parseDateKey(input.endDate, 'endDate');
  if (!Array.isArray(input.days)) throw new ReportValidationError('必须是数组', 'days');
  const days = input.days.map((row, index) => {
    if (!row || typeof row !== 'object' || Array.isArray(row)) {
      throw new ReportValidationError('数组项必须是对象', `days[${index}]`);
    }
    const item = row as Record<string, unknown>;
    return {
      date: parseDateKey(item.date, `days[${index}].date`),
      pageviews: nonNegativeInteger(item.pageviews, `days[${index}].pageviews`),
      visits: nonNegativeInteger(item.visits, `days[${index}].visits`),
      visitors: nonNegativeInteger(item.visitors, `days[${index}].visitors`),
    };
  });
  const summaryRaw = input.summary;
  if (!summaryRaw || typeof summaryRaw !== 'object' || Array.isArray(summaryRaw)) {
    throw new ReportValidationError('必须是对象', 'summary');
  }
  const summaryInput = summaryRaw as Record<string, unknown>;
  const bounceRaw = summaryInput.bounceRate;
  let bounceRate: { readonly visits: number; readonly bounces: number } | null = null;
  if (bounceRaw !== null) {
    if (!bounceRaw || typeof bounceRaw !== 'object' || Array.isArray(bounceRaw)) {
      throw new ReportValidationError('必须是对象或空', 'summary.bounceRate');
    }
    const bounce = bounceRaw as Record<string, unknown>;
    bounceRate = {
      visits: nonNegativeInteger(bounce.visits, 'summary.bounceRate.visits'),
      bounces: nonNegativeInteger(bounce.bounces, 'summary.bounceRate.bounces'),
    };
  }
  const rows: Partial<Record<(typeof ROW_FIELDS)[number], readonly SiteInsightRow[] | null>> = {};
  for (const field of ROW_FIELDS) {
    rows[field] = OPTIONAL_ROW_FIELDS.has(field) && summaryInput[field] === undefined
      ? []
      : parseRows(summaryInput[field], `summary.${field}`);
  }
  const shortfalls: Record<string, number> = {};
  const shortfallsRaw = summaryInput.shortfalls;
  if (shortfallsRaw !== undefined && shortfallsRaw !== null) {
    if (typeof shortfallsRaw !== 'object' || Array.isArray(shortfallsRaw)) {
      throw new ReportValidationError('必须是对象或空', 'summary.shortfalls');
    }
    const shortfallsInput = shortfallsRaw as Record<string, unknown>;
    for (const field of ROW_FIELDS) {
      const value = shortfallsInput[field];
      if (value === undefined || value === null) continue;
      shortfalls[field] = nonNegativeInteger(value, `summary.shortfalls.${field}`);
    }
  }
  return {
    version: 1,
    startDate,
    endDate,
    days,
    summary: {
      pageviews: nonNegativeInteger(summaryInput.pageviews, 'summary.pageviews'),
      visits: nonNegativeInteger(summaryInput.visits, 'summary.visits'),
      visitors: nonNegativeInteger(summaryInput.visitors, 'summary.visitors'),
      bounceRate,
      averageDurationSeconds: nonNegativeNumberOrNull(
        summaryInput.averageDurationSeconds,
        'summary.averageDurationSeconds',
      ),
      pages: rows.pages ?? null,
      sources: rows.sources ?? null,
      firstSources: rows.firstSources ?? null,
      versions: rows.versions ?? null,
      utmSources: rows.utmSources ?? null,
      utmMediums: rows.utmMediums ?? null,
      utmCampaigns: rows.utmCampaigns ?? null,
      devices: rows.devices ?? null,
      browsers: rows.browsers ?? null,
      os: rows.os ?? null,
      screens: rows.screens ?? null,
      languages: rows.languages ?? null,
      shortfalls,
    },
    vitals: parseVitals(input.vitals),
  };
}
