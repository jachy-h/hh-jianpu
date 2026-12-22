/**
 * 站长使用汇总（site_usage_summary）的共用校验、指标与历史增量。
 *
 * 只接受公开汇总的五个字段；不读取账号、设备或明细数据。
 */

import {
  differenceInDays,
  isValidDateKey,
  parseDateKey,
} from './dates.js';

export interface SiteUsageSnapshot {
  /** 北京时间快照日期。 */
  readonly asOfDate: string;
  /** 统计启用日期；无记录时允许为空。 */
  readonly enabledDate: string | null;
  readonly visitedBrowsers: number;
  readonly usedBrowsers: number;
  readonly usedToday: number;
}

export interface SiteUsageMetrics extends SiteUsageSnapshot {
  /** 累计使用浏览器数 / 累计访问浏览器数；访问数为 0 时为空。 */
  readonly usageRatio: number | null;
}

export interface SiteUsageHistoryEntry {
  readonly snapshot: SiteUsageSnapshot;
  readonly metrics: SiteUsageMetrics;
  /** 与上一份快照相比的净增量；无法比较时为 null。 */
  readonly change: {
    readonly visitedBrowsers: number;
    readonly usedBrowsers: number;
    readonly intervalStart: string;
    readonly intervalEnd: string;
    readonly intervalDays: number;
  } | null;
  /** 无法比较的原因；可比较时为空。 */
  readonly breakReason: string | null;
}

export const SITE_USAGE_FIELDS = [
  'as_of_date',
  'enabled_date',
  'visited_browsers',
  'used_browsers',
  'used_today',
] as const;

export class ReportValidationError extends Error {
  readonly field: string | undefined;

  constructor(message: string, field?: string) {
    super(field ? `字段 ${field}：${message}` : message);
    this.name = 'ReportValidationError';
    this.field = field;
  }
}

function parseNonNegativeInteger(value: unknown, field: string): number {
  if (typeof value === 'number') {
    if (!Number.isSafeInteger(value) || value < 0) {
      throw new ReportValidationError('必须为非负整数', field);
    }
    return value;
  }
  if (typeof value === 'string' && /^\d+$/.test(value.trim())) {
    const parsed = Number(value.trim());
    if (!Number.isSafeInteger(parsed) || parsed < 0) {
      throw new ReportValidationError('必须为非负整数', field);
    }
    return parsed;
  }
  throw new ReportValidationError('必须为非负整数', field);
}

function parseEnabledDate(value: unknown): string | null {
  if (value === undefined || value === null || value === '') return null;
  if (typeof value !== 'string' || !isValidDateKey(value.trim())) {
    throw new ReportValidationError('必须是 YYYY-MM-DD 日期或留空', 'enabled_date');
  }
  return value.trim();
}

/** 从站点汇总记录校验并构造快照；字段名固定为数据库导出列名。 */
export function normalizeSiteUsageSnapshot(record: unknown): SiteUsageSnapshot {
  if (!record || typeof record !== 'object' || Array.isArray(record)) {
    throw new ReportValidationError('站长汇总必须是单条对象');
  }
  const input = record as Record<string, unknown>;
  for (const key of Object.keys(input)) {
    if (!(SITE_USAGE_FIELDS as readonly string[]).includes(key)) {
      throw new ReportValidationError('包含未识别的字段', key);
    }
  }
  const asOfRaw = input.as_of_date;
  if (typeof asOfRaw !== 'string' || !isValidDateKey(asOfRaw.trim())) {
    throw new ReportValidationError('必须是 YYYY-MM-DD 日期', 'as_of_date');
  }
  const asOfDate = asOfRaw.trim();
  const enabledDate = parseEnabledDate(input.enabled_date);
  if (enabledDate && enabledDate > asOfDate) {
    throw new ReportValidationError('不能晚于快照日期', 'enabled_date');
  }
  const visitedBrowsers = parseNonNegativeInteger(input.visited_browsers, 'visited_browsers');
  const usedBrowsers = parseNonNegativeInteger(input.used_browsers, 'used_browsers');
  const usedToday = parseNonNegativeInteger(input.used_today, 'used_today');
  if (usedToday > usedBrowsers) {
    throw new ReportValidationError('不能大于累计使用浏览器数', 'used_today');
  }
  if (usedBrowsers > visitedBrowsers) {
    throw new ReportValidationError('不能大于累计访问浏览器数', 'used_browsers');
  }
  if (visitedBrowsers === 0 && (usedBrowsers !== 0 || usedToday !== 0)) {
    throw new ReportValidationError('访问数为 0 时使用数也必须为 0', 'used_browsers');
  }
  return {
    asOfDate,
    enabledDate,
    visitedBrowsers,
    usedBrowsers,
    usedToday,
  };
}

/** 计算累计使用占比；访问数为 0 时不显示。 */
export function summarizeSiteUsage(snapshot: SiteUsageSnapshot): SiteUsageMetrics {
  return {
    ...snapshot,
    usageRatio: snapshot.visitedBrowsers > 0
      ? snapshot.usedBrowsers / snapshot.visitedBrowsers
      : null,
  };
}

export function formatUsageRatio(ratio: number | null): string {
  if (ratio === null || !Number.isFinite(ratio)) return '';
  return `${(ratio * 100).toFixed(1)}%`;
}

/** 同一快照日期视为同一条记录。 */
export function isSameSiteUsageSnapshot(
  left: SiteUsageSnapshot,
  right: SiteUsageSnapshot,
): boolean {
  return left.asOfDate === right.asOfDate
    && left.enabledDate === right.enabledDate
    && left.visitedBrowsers === right.visitedBrowsers
    && left.usedBrowsers === right.usedBrowsers
    && left.usedToday === right.usedToday;
}

/** 按快照日期排序，同日只应保留一份（调用方负责冲突处理）。 */
export function sortSiteUsageSnapshots(
  snapshots: readonly SiteUsageSnapshot[],
): readonly SiteUsageSnapshot[] {
  return [...snapshots].sort((left, right) => left.asOfDate.localeCompare(right.asOfDate));
}

/** 比较相邻两份快照；统计起点缺失/变化或累计值回退时中断增量。 */
export function buildSiteUsageHistory(
  snapshots: readonly SiteUsageSnapshot[],
): readonly SiteUsageHistoryEntry[] {
  const sorted = sortSiteUsageSnapshots(snapshots);
  const history: SiteUsageHistoryEntry[] = [];
  for (let index = 0; index < sorted.length; index += 1) {
    const snapshot = sorted[index];
    if (!snapshot) continue;
    const metrics = summarizeSiteUsage(snapshot);
    if (index === 0) {
      history.push({ snapshot, metrics, change: null, breakReason: null });
      continue;
    }
    const previous = sorted[index - 1];
    if (!previous) {
      history.push({ snapshot, metrics, change: null, breakReason: null });
      continue;
    }
    if (!snapshot.enabledDate || !previous.enabledDate) {
      history.push({ snapshot, metrics, change: null, breakReason: '统计起点缺失，已中断增量比较' });
      continue;
    }
    if (snapshot.enabledDate !== previous.enabledDate) {
      history.push({ snapshot, metrics, change: null, breakReason: '统计起点变化，已中断增量比较' });
      continue;
    }
    if (snapshot.visitedBrowsers < previous.visitedBrowsers
      || snapshot.usedBrowsers < previous.usedBrowsers) {
      history.push({ snapshot, metrics, change: null, breakReason: '累计值回退，已中断增量比较' });
      continue;
    }
    history.push({
      snapshot,
      metrics,
      change: {
        visitedBrowsers: snapshot.visitedBrowsers - previous.visitedBrowsers,
        usedBrowsers: snapshot.usedBrowsers - previous.usedBrowsers,
        intervalStart: previous.asOfDate,
        intervalEnd: snapshot.asOfDate,
        intervalDays: differenceInDays(previous.asOfDate, snapshot.asOfDate),
      },
      breakReason: null,
    });
  }
  return history;
}

/** 把快照序列化为统一 JSON 字段（下载合并文件时使用）。 */
export function serializeSiteUsageSnapshot(snapshot: SiteUsageSnapshot): {
  as_of_date: string;
  enabled_date: string | null;
  visited_browsers: number;
  used_browsers: number;
  used_today: number;
} {
  return {
    as_of_date: snapshot.asOfDate,
    enabled_date: snapshot.enabledDate,
    visited_browsers: snapshot.visitedBrowsers,
    used_browsers: snapshot.usedBrowsers,
    used_today: snapshot.usedToday,
  };
}

/** 校验导出用的站点快照日期字段是否合法（供看板读取自身合并文件）。 */
export function isValidSiteUsageDate(value: string): boolean {
  return parseDateKey(value) !== null;
}
