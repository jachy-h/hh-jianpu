import { ReportValidationError } from '../practiceReport/siteUsage';

export const PUBLIC_COMMUNITY_PRACTICE_INSIGHTS_RPC = 'get_public_community_practice_insights';

export interface CommunityDistributionBucket {
  readonly key: string;
  readonly total: number;
}

export interface CommunityDistribution {
  readonly total: number;
  readonly buckets: readonly CommunityDistributionBucket[];
}

export interface CommunityWeekRow {
  readonly key: string;
  readonly weekEnd: string;
  readonly activeAccounts?: number;
  readonly newAccounts?: number | null;
  readonly returningAccounts?: number | null;
  readonly practiceDays?: number;
  readonly practiceCount?: number;
  readonly durationSeconds?: number;
}

export interface CommunityCohortCell {
  readonly offset: number;
  readonly active: number | null;
}

export interface CommunityCohortRow {
  readonly key: string;
  readonly total?: number;
  readonly cells?: readonly CommunityCohortCell[];
}

export interface CommunitySupplyWeekRow {
  readonly key: string;
  readonly weekEnd: string;
  readonly newScores: number | null;
  readonly activeCreators: number | null;
  readonly newCreators: number | null;
  readonly practicedScores: number | null;
  readonly totalScores: number | null;
}

export interface CommunityPracticeInsights {
  readonly version: 1;
  readonly startDate: string;
  readonly endDate: string;
  readonly currentWeekStart: string;
  readonly weeks: readonly CommunityWeekRow[];
  readonly cohorts: readonly CommunityCohortRow[];
  readonly activity: {
    readonly sevenDays: (CommunityDistribution & { readonly weekStart?: string }) | null;
    readonly streaks: CommunityDistribution | null;
  };
  readonly supply: {
    readonly weeks: readonly CommunitySupplyWeekRow[];
    readonly creatorCohorts: readonly CommunityCohortRow[];
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function readOptionalNumber(value: unknown, field: string): number | null | undefined {
  if (value === undefined) return undefined;
  if (value === null) return null;
  if (typeof value === 'number' && Number.isFinite(value) && value >= 0) return value;
  throw new ReportValidationError('必须为非负数或空', field);
}

function readBuckets(value: unknown, field: string): CommunityDistribution | null {
  if (value === null || value === undefined) return null;
  if (!isRecord(value)) throw new ReportValidationError('必须是对象或空', field);
  const total = readOptionalNumber(value.total, `${field}.total`);
  if (!Array.isArray(value.buckets) || typeof total !== 'number') {
    throw new ReportValidationError('分布结构不完整', field);
  }
  const buckets = value.buckets.map((bucket, index) => {
    if (!isRecord(bucket) || typeof bucket.key !== 'string') {
      throw new ReportValidationError('分档项缺少 key', `${field}.buckets[${index}]`);
    }
    const count = readOptionalNumber(bucket.total, `${field}.buckets[${index}].total`);
    if (typeof count !== 'number') {
      throw new ReportValidationError('分档项缺少 total', `${field}.buckets[${index}].total`);
    }
    return { key: bucket.key, total: count };
  });
  return { total, buckets };
}

function readCohorts(value: unknown, field: string): readonly CommunityCohortRow[] {
  if (!Array.isArray(value)) throw new ReportValidationError('必须是数组', field);
  return value.map((row, index) => {
    if (!isRecord(row) || typeof row.key !== 'string') {
      throw new ReportValidationError('队列项缺少 key', `${field}[${index}]`);
    }
    const total = readOptionalNumber(row.total, `${field}[${index}].total`);
    const cells = row.cells === undefined
      ? undefined
      : Array.isArray(row.cells)
        ? row.cells.map((cell, cellIndex) => {
          if (!isRecord(cell) || typeof cell.offset !== 'number') {
            throw new ReportValidationError('队列单元格缺少 offset', `${field}[${index}].cells[${cellIndex}]`);
          }
          const active = readOptionalNumber(cell.active, `${field}[${index}].cells[${cellIndex}].active`);
          return { offset: cell.offset, active: typeof active === 'number' ? active : null };
        })
        : (() => { throw new ReportValidationError('必须是数组', `${field}[${index}].cells`); })();
    return {
      key: row.key,
      ...(typeof total === 'number' ? { total } : {}),
      ...(cells ? { cells } : {}),
    };
  });
}

export function normalizeCommunityPracticeInsights(data: unknown): CommunityPracticeInsights {
  if (!isRecord(data)) throw new ReportValidationError('社区练习洞察必须是对象');
  if (data.version !== 1) throw new ReportValidationError('版本必须为 1', 'version');
  if (typeof data.startDate !== 'string' || typeof data.endDate !== 'string'
    || typeof data.currentWeekStart !== 'string') {
    throw new ReportValidationError('日期字段缺失', 'startDate');
  }
  if (!Array.isArray(data.weeks)) throw new ReportValidationError('必须是数组', 'weeks');
  const weeks = data.weeks.map((row, index) => {
    if (!isRecord(row) || typeof row.key !== 'string' || typeof row.weekEnd !== 'string') {
      throw new ReportValidationError('周数据缺少 key 或 weekEnd', `weeks[${index}]`);
    }
    const activeAccounts = readOptionalNumber(row.activeAccounts, `weeks[${index}].activeAccounts`);
    const newAccounts = readOptionalNumber(row.newAccounts, `weeks[${index}].newAccounts`);
    const returningAccounts = readOptionalNumber(row.returningAccounts, `weeks[${index}].returningAccounts`);
    const practiceDays = readOptionalNumber(row.practiceDays, `weeks[${index}].practiceDays`);
    const practiceCount = readOptionalNumber(row.practiceCount, `weeks[${index}].practiceCount`);
    const durationSeconds = readOptionalNumber(row.durationSeconds, `weeks[${index}].durationSeconds`);
    return {
      key: row.key,
      weekEnd: row.weekEnd,
      ...(typeof activeAccounts === 'number' ? { activeAccounts } : {}),
      ...(newAccounts !== undefined ? { newAccounts } : {}),
      ...(returningAccounts !== undefined ? { returningAccounts } : {}),
      ...(typeof practiceDays === 'number' ? { practiceDays } : {}),
      ...(typeof practiceCount === 'number' ? { practiceCount } : {}),
      ...(typeof durationSeconds === 'number' ? { durationSeconds } : {}),
    };
  });
  if (!isRecord(data.activity)) throw new ReportValidationError('必须是对象', 'activity');
  const sevenDays = readBuckets(data.activity.sevenDays, 'activity.sevenDays');
  const streaks = readBuckets(data.activity.streaks, 'activity.streaks');
  if (!isRecord(data.supply)) throw new ReportValidationError('必须是对象', 'supply');
  if (!Array.isArray(data.supply.weeks)) throw new ReportValidationError('必须是数组', 'supply.weeks');
  const supplyWeeks = data.supply.weeks.map((row, index) => {
    if (!isRecord(row) || typeof row.key !== 'string' || typeof row.weekEnd !== 'string') {
      throw new ReportValidationError('供给周数据缺少 key', `supply.weeks[${index}]`);
    }
    const read = (field: string) => {
      const value = readOptionalNumber(row[field], `supply.weeks[${index}].${field}`);
      return value === undefined ? null : value;
    };
    return {
      key: row.key,
      weekEnd: row.weekEnd,
      newScores: read('newScores'),
      activeCreators: read('activeCreators'),
      newCreators: read('newCreators'),
      practicedScores: read('practicedScores'),
      totalScores: read('totalScores'),
    };
  });
  return {
    version: 1,
    startDate: data.startDate,
    endDate: data.endDate,
    currentWeekStart: data.currentWeekStart,
    weeks,
    cohorts: readCohorts(data.cohorts, 'cohorts'),
    activity: { sevenDays, streaks },
    supply: {
      weeks: supplyWeeks,
      creatorCohorts: readCohorts(data.supply.creatorCohorts, 'supply.creatorCohorts'),
    },
  };
}
