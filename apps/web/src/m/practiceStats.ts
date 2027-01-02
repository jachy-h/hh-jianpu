import type { MPracticeRecord } from './types';

function dateKey(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function startOfWeek(now: number): number {
  const date = new Date(now);
  const weekday = date.getDay();
  const offset = weekday === 0 ? 6 : weekday - 1;
  date.setHours(0, 0, 0, 0);
  date.setDate(date.getDate() - offset);
  return date.getTime();
}

export interface MPracticeStats {
  readonly weekMinutes: number;
  readonly activeDays: number;
  readonly accuracy: number | null;
  readonly streakDays: number;
}

export const M_PRACTICE_HEATMAP_WEEKS = 16;
export const M_PRACTICE_HEATMAP_LEVEL_MAX = 4;

export interface MPracticeHeatmapDay {
  readonly dateKey: string;
  readonly date: Date;
  readonly count: number;
  readonly seconds: number;
  readonly level: number;
  readonly isToday: boolean;
  readonly isFuture: boolean;
}

export interface MPracticeHeatmapWeek {
  readonly monthLabel: string | null;
  readonly days: readonly MPracticeHeatmapDay[];
}

export interface MPracticeHeatmapData {
  readonly weeks: readonly MPracticeHeatmapWeek[];
  readonly totalCount: number;
  readonly activeDays: number;
  readonly totalSeconds: number;
  readonly currentStreak: number;
  readonly maxCount: number;
}

function heatmapLevelForCount(count: number, maxCount: number): number {
  if (!Number.isFinite(count) || count <= 0) return 0;
  if (!Number.isFinite(maxCount) || maxCount <= 0) return 0;
  if (maxCount <= M_PRACTICE_HEATMAP_LEVEL_MAX) {
    return Math.min(M_PRACTICE_HEATMAP_LEVEL_MAX, Math.round(count));
  }
  const level = Math.ceil((count / maxCount) * M_PRACTICE_HEATMAP_LEVEL_MAX);
  return Math.min(M_PRACTICE_HEATMAP_LEVEL_MAX, Math.max(1, level));
}

/** 按每日练习次数与时长生成截至 `now` 所在周的移动端热力图（社区账号云端视图同源）。 */
export function buildMPracticeHeatmapFromLog(
  log: Readonly<Record<string, number>>,
  durationLog: Readonly<Record<string, number>> = {},
  now = Date.now(),
  weekCount = M_PRACTICE_HEATMAP_WEEKS,
): MPracticeHeatmapData {
  const safeWeekCount = Math.max(1, Math.floor(weekCount));
  const today = new Date(now);
  today.setHours(0, 0, 0, 0);
  const currentWeekStart = new Date(now);
  const weekday = currentWeekStart.getDay();
  currentWeekStart.setHours(0, 0, 0, 0);
  currentWeekStart.setDate(currentWeekStart.getDate() - (weekday === 0 ? 6 : weekday - 1));
  const firstWeekStart = new Date(currentWeekStart);
  firstWeekStart.setDate(firstWeekStart.getDate() - (safeWeekCount - 1) * 7);

  let maxCount = 0;
  const rawWeeks: {
    monthLabel: string | null;
    rawDays: (Omit<MPracticeHeatmapDay, 'level'>)[];
  }[] = [];
  for (let weekIndex = 0; weekIndex < safeWeekCount; weekIndex += 1) {
    const weekStart = new Date(firstWeekStart);
    weekStart.setDate(weekStart.getDate() + weekIndex * 7);
    const previousWeekStart = weekIndex > 0 ? new Date(firstWeekStart) : null;
    if (previousWeekStart) previousWeekStart.setDate(previousWeekStart.getDate() + (weekIndex - 1) * 7);
    const monthLabel = weekIndex === 0 || !previousWeekStart || weekStart.getMonth() !== previousWeekStart.getMonth()
      ? `${weekStart.getMonth() + 1}月`
      : null;
    const rawDays: (Omit<MPracticeHeatmapDay, 'level'>)[] = [];
    for (let dayIndex = 0; dayIndex < 7; dayIndex += 1) {
      const date = new Date(weekStart);
      date.setDate(date.getDate() + dayIndex);
      const key = dateKey(date);
      const isFuture = date.getTime() > today.getTime();
      const rawCount = isFuture ? 0 : log[key] ?? 0;
      const count = Number.isFinite(rawCount) && rawCount > 0 ? Math.floor(rawCount) : 0;
      const rawSeconds = isFuture || count === 0 ? 0 : durationLog[key] ?? 0;
      const seconds = Number.isFinite(rawSeconds) && rawSeconds > 0 ? Math.round(rawSeconds) : 0;
      if (!isFuture && count > maxCount) maxCount = count;
      rawDays.push({
        dateKey: key,
        date,
        count,
        seconds,
        isToday: date.getTime() === today.getTime(),
        isFuture,
      });
    }
    rawWeeks.push({ monthLabel, rawDays });
  }

  let totalCount = 0;
  let activeDays = 0;
  let totalSeconds = 0;
  const weeks = rawWeeks.map(({ monthLabel, rawDays }) => ({
    monthLabel,
    days: rawDays.map((day): MPracticeHeatmapDay => {
      if (!day.isFuture) {
        totalCount += day.count;
        totalSeconds += day.seconds;
        if (day.count > 0) activeDays += 1;
      }
      return { ...day, level: heatmapLevelForCount(day.count, maxCount) };
    }),
  }));

  const activeKeys = new Set(
    Object.entries(log)
      .filter(([, count]) => Number.isFinite(count) && count > 0)
      .map(([key]) => key),
  );
  const currentStreak = computeStreakDays(activeKeys, now);
  return { weeks, totalCount, activeDays, totalSeconds, currentStreak, maxCount };
}

/** 将 M 站本地练习记录转换为按日汇总后生成热力图。 */
export function buildMPracticeHeatmap(
  history: readonly MPracticeRecord[],
  now = Date.now(),
  weekCount = M_PRACTICE_HEATMAP_WEEKS,
): MPracticeHeatmapData {
  const log: Record<string, number> = {};
  const durationLog: Record<string, number> = {};
  for (const record of history) {
    if (!Number.isFinite(record.at) || record.at > now) continue;
    const key = dateKey(new Date(record.at));
    log[key] = (log[key] ?? 0) + 1;
    durationLog[key] = (durationLog[key] ?? 0)
      + (Number.isFinite(record.seconds) && record.seconds > 0 ? Math.round(record.seconds) : 0);
  }
  return buildMPracticeHeatmapFromLog(log, durationLog, now, weekCount);
}

export function formatMPracticeHeatmapDaySummary(
  day: MPracticeHeatmapDay,
  now = Date.now(),
): string {
  if (day.isFuture) return '';
  const today = new Date(now);
  today.setHours(0, 0, 0, 0);
  const yesterday = new Date(today);
  yesterday.setDate(yesterday.getDate() - 1);
  const dayKey = dateKey(day.date);
  const label = dayKey === dateKey(today)
    ? '今天'
    : dayKey === dateKey(yesterday)
      ? '昨天'
      : day.date.getFullYear() !== today.getFullYear()
        ? `${day.date.getFullYear()}年${day.date.getMonth() + 1}月${day.date.getDate()}日`
        : `${day.date.getMonth() + 1}月${day.date.getDate()}日`;
  if (day.count <= 0) return `${label}\u3000未练习`;
  const duration = day.seconds > 0 ? `${Math.max(1, Math.round(day.seconds / 60))} 分钟` : '时长未记录';
  return `${label}\u3000练习 ${day.count} 次 · ${duration}`;
}

function computeStreakDays(activeKeys: ReadonlySet<string>, now: number): number {
  const today = new Date(now);
  const todayKey = dateKey(today);
  const yesterday = new Date(now);
  yesterday.setDate(yesterday.getDate() - 1);
  const start = activeKeys.has(todayKey) ? today : activeKeys.has(dateKey(yesterday)) ? yesterday : null;
  let streakDays = 0;
  if (start) {
    const cursor = new Date(start);
    while (activeKeys.has(dateKey(cursor))) {
      streakDays += 1;
      cursor.setDate(cursor.getDate() - 1);
    }
  }
  return streakDays;
}

export function computePracticeStats(history: readonly MPracticeRecord[], now = Date.now()): MPracticeStats {
  const weekStart = startOfWeek(now);
  const weekRecords = history.filter(record => record.at >= weekStart && record.at <= now);
  const weekSeconds = weekRecords.reduce((sum, record) => sum + record.seconds, 0);
  const weekMinutes = weekSeconds > 0 ? Math.max(1, Math.round(weekSeconds / 60)) : 0;
  const activeDays = new Set(weekRecords.map(record => dateKey(new Date(record.at)))).size;
  const scored = history.filter(record => record.accuracy !== null);
  const accuracy = scored.length > 0
    ? Math.round(scored.reduce((sum, record) => sum + (record.accuracy ?? 0), 0) / scored.length)
    : null;
  const activeKeys = new Set(history.map(record => dateKey(new Date(record.at))));
  return { weekMinutes, activeDays, accuracy, streakDays: computeStreakDays(activeKeys, now) };
}

export function formatPracticeDate(timestamp: number, now = Date.now()): string {
  const target = new Date(timestamp);
  const today = new Date(now);
  const targetKey = dateKey(target);
  if (targetKey === dateKey(today)) {
    return `今天 ${String(target.getHours()).padStart(2, '0')}:${String(target.getMinutes()).padStart(2, '0')}`;
  }
  const yesterday = new Date(now);
  yesterday.setDate(yesterday.getDate() - 1);
  if (targetKey === dateKey(yesterday)) {
    return `昨天 ${String(target.getHours()).padStart(2, '0')}:${String(target.getMinutes()).padStart(2, '0')}`;
  }
  return `${String(target.getMonth() + 1).padStart(2, '0')}-${String(target.getDate()).padStart(2, '0')}`;
}

export function formatPracticeMinutes(seconds: number): number {
  return Math.max(1, Math.round(seconds / 60));
}
