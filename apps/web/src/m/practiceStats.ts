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
  return { weekMinutes, activeDays, accuracy, streakDays };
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
