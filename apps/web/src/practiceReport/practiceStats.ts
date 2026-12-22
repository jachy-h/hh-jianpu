/**
 * 社区练习周报、月报与里程碑的共用计算。
 *
 * 只处理已公开的按日汇总（日期、去重账号数、遍数、时长），
 * 主站与开发者看板使用同一套日期口径和文案规则。
 */

import {
  addDaysToKey,
  enumeratePeriodDateKeys,
  formatDateKey,
  formatPeriodRange,
  formatWeekdayLabel,
  isValidDateKey,
  listCompletePeriods,
  parseDateKey,
  periodContainingDate,
  weekContaining,
  type PracticeDatePeriod,
  type PracticePeriodKind,
} from './dates.js';

/** 平台导出、看板和报表统一使用的每日明细。 */
export interface PracticeReportDay {
  /** 本地练习日期 `YYYY-MM-DD`。 */
  readonly date: string;
  /** 当天去重练习账号数。 */
  readonly participants: number;
  /** 当天练习遍数。 */
  readonly practiceCount: number;
  /** 当天已记录练习时长（秒），旧记录可能为 0。 */
  readonly durationSeconds: number;
}

export interface PracticeDailyDetail extends PracticeReportDay {
  readonly recorded: boolean;
}

export interface PracticePeriodSummary {
  readonly period: PracticeDatePeriod;
  readonly days: readonly PracticeDailyDetail[];
  readonly recordedDays: number;
  readonly multiParticipantDays: number;
  readonly practiceCount: number;
  readonly durationSeconds: number;
  /** 周期内最早和最近的公开记录日期。 */
  readonly firstRecordedDate: string | null;
  readonly lastRecordedDate: string | null;
}

export interface PracticePeriodReport extends PracticePeriodSummary {
  readonly summaryText: string;
  readonly rangeLabel: string;
  readonly subline: string;
  readonly durationText: string | null;
  readonly milestone: PracticeMilestone | null;
}

export interface PracticeMilestone {
  readonly id: string;
  readonly text: string;
  readonly achievedDate: string;
  readonly rangeStart: string;
  readonly rangeEnd: string;
}

export const PRACTICE_REPORT_MILESTONE = {
  multiWeekThresholds: [2, 4, 8, 12] as const,
  monthPracticeThresholds: [10, 50, 100, 500] as const,
  monthActiveDayThresholds: [4, 8, 16, 24] as const,
} as const;

/** 格式化为报表使用的已记录时长；恰好整小时/整分钟时不带 0 单位。 */
export function formatRecordedPracticeDuration(seconds: number): string {
  const safe = Number.isFinite(seconds) && seconds > 0 ? Math.floor(seconds) : 0;
  const hours = Math.floor(safe / 3600);
  const minutes = Math.floor((safe % 3600) / 60);
  const remainingSeconds = safe % 60;
  if (hours > 0) {
    if (minutes > 0) return `${hours} 小时 ${minutes} 分钟`;
    if (remainingSeconds > 0 && hours < 2) return `${hours} 小时 ${remainingSeconds} 秒`;
    return `${hours} 小时`;
  }
  if (minutes > 0) {
    return remainingSeconds > 0 ? `${minutes} 分钟 ${remainingSeconds} 秒` : `${minutes} 分钟`;
  }
  return `${remainingSeconds} 秒`;
}

function normalizeReportDays(days: readonly PracticeReportDay[]): readonly PracticeReportDay[] {
  const byDate = new Map<string, PracticeReportDay>();
  for (const day of days) {
    if (!isValidDateKey(day.date)) continue;
    const participants = Number.isSafeInteger(day.participants) && day.participants > 0
      ? day.participants : 0;
    const practiceCount = Number.isSafeInteger(day.practiceCount) && day.practiceCount > 0
      ? day.practiceCount : 0;
    const durationSeconds = Number.isSafeInteger(day.durationSeconds) && day.durationSeconds > 0
      ? day.durationSeconds : 0;
    if (participants === 0 && practiceCount === 0) continue;
    byDate.set(day.date, {
      date: day.date,
      participants,
      practiceCount,
      durationSeconds,
    });
  }
  return [...byDate.values()].sort((left, right) => left.date.localeCompare(right.date));
}

/** 把任意公开日汇总规范化为按日期排序的报表日数据。 */
export function normalizePracticeReportDays(
  days: readonly PracticeReportDay[],
): readonly PracticeReportDay[] {
  return normalizeReportDays(days);
}

/** 在给定周期内汇总公开练习记录。 */
export function summarizePracticePeriod(
  days: readonly PracticeReportDay[],
  period: PracticeDatePeriod,
): PracticePeriodSummary {
  const normalized = normalizeReportDays(days);
  const byDate = new Map(normalized.map(day => [day.date, day]));
  const dateKeys = enumeratePeriodDateKeys(period);
  const detailDays: PracticeDailyDetail[] = dateKeys.map((dateKey) => {
    const day = byDate.get(dateKey);
    return day
      ? { ...day, recorded: true }
      : { date: dateKey, participants: 0, practiceCount: 0, durationSeconds: 0, recorded: false };
  });
  const recorded = detailDays.filter(day => day.recorded);
  let practiceCount = 0;
  let durationSeconds = 0;
  let multiParticipantDays = 0;
  for (const day of recorded) {
    practiceCount += day.practiceCount;
    durationSeconds += day.durationSeconds;
    if (day.participants >= 2) multiParticipantDays += 1;
  }
  return {
    period,
    days: detailDays,
    recordedDays: recorded.length,
    multiParticipantDays,
    practiceCount,
    durationSeconds,
    firstRecordedDate: recorded[0]?.date ?? null,
    lastRecordedDate: recorded[recorded.length - 1]?.date ?? null,
  };
}

function periodPrefix(kind: PracticePeriodKind, prefix?: string): string {
  if (prefix) return prefix;
  return kind === 'week' ? '上周' : '上月';
}

/** 生成周报/月报主摘要句。 */
export function formatPracticeSummaryText(
  summary: PracticePeriodSummary,
  prefix?: string,
): string {
  const leading = periodPrefix(summary.period.kind, prefix);
  if (summary.recordedDays === 0) return `${leading}暂无公开练习记录。`;

  const multiClause = summary.multiParticipantDays > 0
    ? `，其中 ${summary.multiParticipantDays} 天有多个账号练习`
    : '';
  const durationClause = summary.durationSeconds > 0
    ? `，已记录 ${formatRecordedPracticeDuration(summary.durationSeconds)}`
    : '';

  if (summary.recordedDays <= 2) {
    const labels = summary.days
      .filter(day => day.recorded)
      .map(day => formatWeekdayLabel(day.date).replace(/^周/, ''));
    const joined = labels.length <= 1
      ? (labels[0] ?? '')
      : `${labels[0]}、周${labels.slice(1).join('、周')}`;
    const dayLabel = joined ? `${leading}${joined}` : leading;
    return `${dayLabel}有 ${summary.practiceCount} 遍练习记录${multiClause}${durationClause}。`;
  }
  // 多天摘要保持一句主结论，时长放在副标题里，避免主句过长。
  return `${leading}有 ${summary.recordedDays} 天留下了练习记录${multiClause}。`;
}

/** 生成周期副标题：`12月14日至20日 · 共 42 遍 · 已记录 3 小时`。 */
export function formatPracticeSubline(
  summary: PracticePeriodSummary,
  referenceYear?: number,
): string {
  const parts = [
    formatPeriodRange(summary.period, referenceYear),
    `共 ${summary.practiceCount} 遍`,
  ];
  if (summary.durationSeconds > 0) {
    parts.push(`已记录 ${formatRecordedPracticeDuration(summary.durationSeconds)}`);
  }
  return parts.join(' · ');
}

/** 找到早于指定日期的最近一条公开记录日期。 */
export function findLatestRecordedDate(
  days: readonly PracticeReportDay[],
  beforeOrOnKey: string,
): string | null {
  const normalized = normalizeReportDays(days);
  for (let index = normalized.length - 1; index >= 0; index -= 1) {
    const day = normalized[index];
    if (day && day.date <= beforeOrOnKey) return day.date;
  }
  return null;
}

/** 构造完整周期报表，附上适用于展开区的单条里程碑。 */
export function buildPracticePeriodReport(
  days: readonly PracticeReportDay[],
  period: PracticeDatePeriod,
  options: { readonly prefix?: string; readonly referenceYear?: number } = {},
): PracticePeriodReport {
  const summary = summarizePracticePeriod(days, period);
  return {
    ...summary,
    summaryText: formatPracticeSummaryText(summary, options.prefix),
    rangeLabel: formatPeriodRange(period, options.referenceYear),
    subline: formatPracticeSubline(summary, options.referenceYear),
    durationText: summary.durationSeconds > 0
      ? formatRecordedPracticeDuration(summary.durationSeconds)
      : null,
    milestone: buildPeriodMilestone(days, period),
  };
}

function latestThreshold(thresholds: readonly number[], value: number): number | null {
  let matched: number | null = null;
  for (const threshold of thresholds) {
    if (value >= threshold) matched = threshold;
  }
  return matched;
}

function latestMultiDayInRange(
  normalized: readonly PracticeReportDay[],
  startKey: string,
  endKey: string,
): string | null {
  for (let index = normalized.length - 1; index >= 0; index -= 1) {
    const day = normalized[index];
    if (!day) continue;
    if (day.date <= endKey && day.date >= startKey && day.participants >= 2) return day.date;
  }
  return null;
}

function daysInRange(
  normalized: readonly PracticeReportDay[],
  startKey: string,
  endKey: string,
): readonly PracticeReportDay[] {
  return normalized.filter(day => day.date >= startKey && day.date <= endKey);
}

function buildWeekMilestone(
  normalized: readonly PracticeReportDay[],
  period: PracticeDatePeriod,
): PracticeMilestone | null {
  const week = weekContaining(parseDateKey(period.endKey) ?? new Date());
  let streak = 0;
  let current: PracticeDatePeriod = { ...period };
  // 只接受完整周；第一个周期必须是给定的完整周。
  if (week.startKey !== period.startKey || week.endKey !== period.endKey) return null;
  for (let index = 0; index < 52; index += 1) {
    const hasMulti = daysInRange(normalized, current.startKey, current.endKey)
      .some(day => day.participants >= 2);
    if (!hasMulti) break;
    streak += 1;
    const previousEnd = addDaysToKey(current.startKey, -1);
    current = {
      kind: 'week',
      startKey: addDaysToKey(previousEnd, -6),
      endKey: previousEnd,
    };
  }
  const threshold = latestThreshold(PRACTICE_REPORT_MILESTONE.multiWeekThresholds, streak);
  if (!threshold) return null;
  const startKey = addDaysToKey(period.startKey, -(threshold - 1) * 7);
  const achievedDate = latestMultiDayInRange(normalized, period.startKey, period.endKey)
    ?? period.endKey;
  return {
    id: `multi-week-${threshold}-${period.endKey}`,
    text: `近 ${threshold} 个完整周，每周都有多个账号练习的日子`,
    achievedDate,
    rangeStart: startKey,
    rangeEnd: period.endKey,
  };
}

function buildMonthMilestone(
  normalized: readonly PracticeReportDay[],
  period: PracticeDatePeriod,
): PracticeMilestone | null {
  const monthDays = daysInRange(normalized, period.startKey, period.endKey);
  let totalPractices = 0;
  const daysWithPractice = new Set<string>();
  for (const day of monthDays) {
    totalPractices += day.practiceCount;
    if (day.practiceCount > 0) daysWithPractice.add(day.date);
  }

  const practiceThreshold = latestThreshold(
    PRACTICE_REPORT_MILESTONE.monthPracticeThresholds,
    totalPractices,
  );
  if (practiceThreshold) {
    let running = 0;
    let achievedDate = period.endKey;
    for (const day of monthDays) {
      running += day.practiceCount;
      if (running >= practiceThreshold) {
        achievedDate = day.date;
        break;
      }
    }
    return {
      id: `month-practice-${practiceThreshold}-${period.startKey}`,
      text: `所选月份累计记录 ${practiceThreshold} 遍`,
      achievedDate,
      rangeStart: period.startKey,
      rangeEnd: period.endKey,
    };
  }

  const dayThreshold = latestThreshold(
    PRACTICE_REPORT_MILESTONE.monthActiveDayThresholds,
    daysWithPractice.size,
  );
  if (dayThreshold) {
    const sortedDates = [...daysWithPractice].sort();
    const achievedDate = sortedDates[dayThreshold - 1] ?? period.endKey;
    return {
      id: `month-days-${dayThreshold}-${period.startKey}`,
      text: `所选月份累计记录 ${dayThreshold} 天练习`,
      achievedDate,
      rangeStart: period.startKey,
      rangeEnd: period.endKey,
    };
  }
  return null;
}

/** 生成单个完整周期的里程碑（周看连续多人练习周，月看累计遍数/练习天数）。 */
export function buildPeriodMilestone(
  days: readonly PracticeReportDay[],
  period: PracticeDatePeriod,
): PracticeMilestone | null {
  const normalized = normalizeReportDays(days);
  return period.kind === 'week'
    ? buildWeekMilestone(normalized, period)
    : buildMonthMilestone(normalized, period);
}

/** 扫描整个快照范围内最新的里程碑，用于离线看板汇总展示。 */
export function buildPracticeMilestones(
  days: readonly PracticeReportDay[],
  rangeStartKey: string,
  rangeEndKey: string,
): readonly PracticeMilestone[] {
  if (!isValidDateKey(rangeStartKey) || !isValidDateKey(rangeEndKey) || rangeStartKey > rangeEndKey) {
    return [];
  }
  const normalized = normalizeReportDays(days);
  const milestones: PracticeMilestone[] = [];

  // 找到快照范围内最近一个达到多人练习周连续阈值的完整周。
  const weeks = listCompletePeriods('week', rangeStartKey, rangeEndKey);
  let weekStreak = 0;
  let latestWeekMilestone: PracticeMilestone | null = null;
  for (const week of weeks) {
    const hasMulti = daysInRange(normalized, week.startKey, week.endKey)
      .some(day => day.participants >= 2);
    weekStreak = hasMulti ? weekStreak + 1 : 0;
    const threshold = latestThreshold(PRACTICE_REPORT_MILESTONE.multiWeekThresholds, weekStreak);
    if (!threshold) continue;
    latestWeekMilestone = {
      id: `multi-week-${threshold}-${week.endKey}`,
      text: `近 ${threshold} 个完整周，每周都有多个账号练习的日子`,
      achievedDate: latestMultiDayInRange(normalized, week.startKey, week.endKey) ?? week.endKey,
      rangeStart: addDaysToKey(week.startKey, -(threshold - 1) * 7),
      rangeEnd: week.endKey,
    };
  }
  if (latestWeekMilestone) milestones.push(latestWeekMilestone);

  // 找到快照范围内最近一个有里程碑的完整月份。
  const months = listCompletePeriods('month', rangeStartKey, rangeEndKey);
  for (let index = months.length - 1; index >= 0; index -= 1) {
    const month = months[index];
    if (!month) continue;
    const milestone = buildMonthMilestone(normalized, month);
    if (milestone) {
      milestones.push(milestone);
      break;
    }
  }
  return milestones;
}

/**
 * 选出某日期之后最近的完整周期，用于“回看最近有记录日期”。
 *
 * 若该日期不在任何完整周期内（例如只落在残缺周期），返回 null。
 */
export function findCompletePeriodContaining(
  kind: PracticePeriodKind,
  dateKey: string,
  rangeStartKey: string,
  rangeEndKey: string,
): PracticeDatePeriod | null {
  if (!isValidDateKey(dateKey)) return null;
  const period = periodContainingDate(kind, dateKey);
  return listCompletePeriods(kind, rangeStartKey, rangeEndKey)
    .some(candidate => candidate.startKey === period.startKey) ? period : null;
}

/** 把原始日期键转换为 Date，供调用方展示时使用。 */
export function formatPracticeDateLabel(dateKey: string, referenceYear?: number): string {
  const date = parseDateKey(dateKey);
  if (!date) return dateKey;
  const yearPart = referenceYear !== undefined && date.getFullYear() !== referenceYear
    ? `${date.getFullYear()}年`
    : '';
  return `${yearPart}${date.getMonth() + 1}月${date.getDate()}日`;
}

/** 生成今日日期键（本地时区），方便测试注入。 */
export function todayDateKey(now = new Date()): string {
  return formatDateKey(now);
}
