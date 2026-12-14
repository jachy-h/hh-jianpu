/**
 * 每日练习记录（贡献热力图数据）。
 *
 * 存储键为本地日期 `YYYY-MM-DD`，值为当天完成的练习遍数（播放或录音）。
 * 与曲谱里的累计 `practiceCount` 分开：累计次数用于列表展示，
 * 这里只关心“哪天练了几遍”，方便渲染类似 GitHub 的贡献热力图。
 *
 * localStorage 始终是主副本；选择本地目录后，额外镜像到
 * `hh-jianpu-practice-log.json`，与「曲谱」「录音」目录并列。
 */

import { getActiveDirectoryHandle } from './storageLocation';
import { PRACTICE_LOG_FILE_NAME } from './storageLayout';
import { toPracticeDateKey } from './practiceDate';
import {
  clearPracticeSessions,
  practiceSessionDays,
  scanPracticeSessionsFromFileSystem,
  syncPracticeSessionsToFileSystem,
} from './practiceSessions';

export { toPracticeDateKey } from './practiceDate';

const STORAGE_KEY = 'hh-jianpu-practice-log';
const PRACTICE_LOG_FILE_FORMAT = 'hh-jianpu-practice-log';
const PRACTICE_LOG_FILE_VERSION = 1;

/** 热力图固定展示的周数（含当前周）。 */
export const HEATMAP_WEEK_COUNT = 53;
/** 热力图色阶数量：0 为未练习，1–4 为练习强度。 */
export const HEATMAP_LEVEL_MAX = 4;

export type PracticeLog = Readonly<Record<string, number>>;

export interface PracticeHeatmapDay {
  readonly dateKey: string;
  readonly date: Date;
  readonly count: number;
  readonly level: number;
  readonly isToday: boolean;
  readonly isFuture: boolean;
}

export interface PracticeHeatmapWeek {
  /** 周一到周日固定 7 天。 */
  readonly days: readonly PracticeHeatmapDay[];
  /** 该周第一天所在月份变化时显示的月份标签。 */
  readonly monthLabel: string | null;
}

export interface PracticeHeatmapData {
  readonly weeks: readonly PracticeHeatmapWeek[];
  readonly totalCount: number;
  readonly activeDays: number;
  /** 截至今天（今天尚未练习时从昨天）连续练习的天数。 */
  readonly currentStreak: number;
  readonly maxCount: number;
}

const DATE_KEY_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

function startOfDay(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate());
}

function addDays(date: Date, days: number): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() + days);
}

/** 取所在周的周一（周日算上一周的周日）。 */
function startOfWeekMonday(date: Date): Date {
  const day = date.getDay();
  const offset = (day + 6) % 7;
  return addDays(date, -offset);
}

function sanitizePracticeLog(value: unknown): PracticeLog {
  if (!value || typeof value !== 'object') return {};
  const log: Record<string, number> = {};
  for (const [key, rawCount] of Object.entries(value as Record<string, unknown>)) {
    if (!DATE_KEY_PATTERN.test(key)) continue;
    if (typeof rawCount !== 'number' || !Number.isFinite(rawCount) || rawCount <= 0) continue;
    log[key] = Math.floor(rawCount);
  }
  return log;
}

function persistPracticeLog(log: PracticeLog): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(log));
  } catch {
    // 存储不可用时不阻塞播放或录音流程，热力图最多缺失这一次记录。
  }
}

/** 合并两份记录，同一天取较大值，保证重复扫描目录不会把次数越加越多。 */
export function mergePracticeLogs(base: PracticeLog, incoming: PracticeLog): PracticeLog {
  const merged: Record<string, number> = { ...base };
  for (const [dateKey, count] of Object.entries(incoming)) {
    if (count > (merged[dateKey] ?? 0)) merged[dateKey] = count;
  }
  return merged;
}

/** 读取升级前的每日练习记录（只读历史，新练习不再写入这里）。 */
export function loadLegacyPracticeLog(): PracticeLog {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return {};
    return sanitizePracticeLog(JSON.parse(raw));
  } catch {
    return {};
  }
}

/** 叠加两份每日记录：旧历史 + 新会话按天统计，同一天相加。 */
export function addPracticeLogs(base: PracticeLog, incoming: PracticeLog): PracticeLog {
  const merged: Record<string, number> = { ...base };
  for (const [dateKey, count] of Object.entries(incoming)) {
    merged[dateKey] = (merged[dateKey] ?? 0) + count;
  }
  return merged;
}

/** 读取本地每日练习记录：升级前历史 + 共享会话。 */
export function loadPracticeLog(): PracticeLog {
  return addPracticeLogs(loadLegacyPracticeLog(), practiceSessionDays());
}

/** 清除每日练习记录与共享会话（供“放弃存储”等重置操作使用）。 */
export function clearPracticeLog(): void {
  try {
    localStorage.removeItem(STORAGE_KEY);
  } catch {
    // 忽略
  }
  clearPracticeSessions();
}

/** 记录一次升级前的每日练习（保留给导入/兼容路径，新练习走共享会话）。 */
export function recordPracticeDay(timestamp = Date.now()): PracticeLog {
  const log = loadLegacyPracticeLog();
  const dateKey = toPracticeDateKey(new Date(timestamp));
  const next = { ...log, [dateKey]: (log[dateKey] ?? 0) + 1 };
  persistPracticeLog(next);
  void syncPracticeLogToFileSystem(next);
  return next;
}

/** 把导入的每日记录合并进本地，供备份恢复使用。 */
export function mergePracticeLogIntoStorage(value: unknown): PracticeLog {
  const incoming = sanitizePracticeLog(value);
  if (Object.keys(incoming).length === 0) return loadLegacyPracticeLog();
  const merged = mergePracticeLogs(loadLegacyPracticeLog(), incoming);
  persistPracticeLog(merged);
  void syncPracticeLogToFileSystem(merged);
  return merged;
}

// ============================================================
// 本地目录镜像
// ============================================================

let practiceSyncQueue: Promise<void> = Promise.resolve();

/** 把每日记录序列化为与目录镜像一致的 JSON，下载与镜像共用同一格式。 */
export function serializePracticeLogFile(log: PracticeLog): string {
  return JSON.stringify({
    format: PRACTICE_LOG_FILE_FORMAT,
    version: PRACTICE_LOG_FILE_VERSION,
    days: log,
  }, null, 2) + '\n';
}

/** 下载文件名带时间戳，避免连续下载互相覆盖。 */
export function createPracticeLogDownloadFileName(date = new Date()): string {
  const pad = (value: number) => String(value).padStart(2, '0');
  const stamp = [
    date.getFullYear(),
    pad(date.getMonth() + 1),
    pad(date.getDate()),
  ].join('') + '-' + [
    pad(date.getHours()),
    pad(date.getMinutes()),
    pad(date.getSeconds()),
  ].join('');
  return `hh-jianpu-practice-log-${stamp}.json`;
}

function parsePracticeLogFile(text: string): PracticeLog {
  try {
    const parsed: unknown = JSON.parse(text);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    const record = parsed as Record<string, unknown>;
    if (record.format !== PRACTICE_LOG_FILE_FORMAT || record.version !== PRACTICE_LOG_FILE_VERSION) return {};
    return sanitizePracticeLog(record.days);
  } catch {
    return {};
  }
}

async function readPracticeLogFromDirectory(handle: FileSystemDirectoryHandle): Promise<PracticeLog> {
  try {
    const fileHandle = await handle.getFileHandle(PRACTICE_LOG_FILE_NAME);
    return parsePracticeLogFile(await (await fileHandle.getFile()).text());
  } catch {
    return {};
  }
}

async function writePracticeLogToDirectory(
  handle: FileSystemDirectoryHandle,
  log: PracticeLog
): Promise<void> {
  const fileHandle = await handle.getFileHandle(PRACTICE_LOG_FILE_NAME, { create: true });
  const content = serializePracticeLogFile(log);
  if (await (await fileHandle.getFile()).text() !== content) {
    const writable = await fileHandle.createWritable();
    await writable.write(content);
    await writable.close();
  }
}

/** 把升级前的每日记录写入选中的目录；未选择目录或权限暂失时静默跳过。 */
export async function syncPracticeLogToFileSystem(log = loadLegacyPracticeLog()): Promise<void> {
  practiceSyncQueue = practiceSyncQueue.then(async () => {
    const handle = await getActiveDirectoryHandle();
    if (!handle) return;
    await writePracticeLogToDirectory(handle, log);
  }).catch(() => undefined);
  await practiceSyncQueue;
}

/**
 * 读取目录中的记录并与本地合并，再把合并结果写回两侧。
 * 挂载页面、切换目录、导入备份后调用，保证旧数据也能补写到目录。
 */
export async function scanPracticeLogFromFileSystem(): Promise<PracticeLog> {
  const handle = await getActiveDirectoryHandle().catch(() => null);
  if (!handle) {
    await scanPracticeSessionsFromFileSystem();
    return loadPracticeLog();
  }
  const fileLog = await readPracticeLogFromDirectory(handle);
  // 旧文件只承载升级前的历史，仍然取较大值合并并写回，供旧客户端读取。
  const mergedLegacy = mergePracticeLogs(loadLegacyPracticeLog(), fileLog);
  persistPracticeLog(mergedLegacy);
  await scanPracticeSessionsFromFileSystem();
  practiceSyncQueue = practiceSyncQueue.then(async () => {
    await writePracticeLogToDirectory(handle, mergedLegacy);
  }).catch(() => undefined);
  await practiceSyncQueue;
  return loadPracticeLog();
}

/** 切换存储目录后，把本地记录迁移到新目录，同时吸收目录里已有的记录。 */
export async function migratePracticeLogToFileSystem(): Promise<void> {
  await scanPracticeLogFromFileSystem();
  await syncPracticeSessionsToFileSystem();
}

/**
 * 根据当天次数换算 1–4 级色阶。
 * 次数差距大时按相对比例分档，次数很少时直接按次数，避免“只练了一次也最深”。
 */
export function practiceLevelForCount(count: number, maxCount: number): number {
  if (!Number.isFinite(count) || count <= 0) return 0;
  if (!Number.isFinite(maxCount) || maxCount <= 0) return 0;
  if (maxCount <= HEATMAP_LEVEL_MAX) {
    return Math.min(HEATMAP_LEVEL_MAX, Math.round(count));
  }
  const level = Math.ceil((count / maxCount) * HEATMAP_LEVEL_MAX);
  return Math.min(HEATMAP_LEVEL_MAX, Math.max(1, level));
}

/** 生成以 `endDate` 所在周为最后一列、共 53 周的热力图数据。 */
export function buildPracticeHeatmap(log: PracticeLog, endDate = new Date()): PracticeHeatmapData {
  const today = startOfDay(endDate);
  const todayTime = today.getTime();
  const todayKey = toPracticeDateKey(today);
  const lastWeekMonday = startOfWeekMonday(today);
  const firstMonday = addDays(lastWeekMonday, -(HEATMAP_WEEK_COUNT - 1) * 7);

  const rawWeeks: Array<{
    readonly days: Array<Omit<PracticeHeatmapDay, 'level'>>;
    readonly monthLabel: string | null;
  }> = [];

  let totalCount = 0;
  let activeDays = 0;
  let maxCount = 0;
  let previousMonth: number | null = null;

  for (let weekIndex = 0; weekIndex < HEATMAP_WEEK_COUNT; weekIndex += 1) {
    const weekMonday = addDays(firstMonday, weekIndex * 7);
    const monthLabel = previousMonth === null || weekMonday.getMonth() !== previousMonth
      ? `${weekMonday.getMonth() + 1}月`
      : null;
    previousMonth = weekMonday.getMonth();

    const days: Array<Omit<PracticeHeatmapDay, 'level'>> = [];
    for (let dayIndex = 0; dayIndex < 7; dayIndex += 1) {
      const date = addDays(weekMonday, dayIndex);
      const dateKey = toPracticeDateKey(date);
      const isFuture = date.getTime() > todayTime;
      const count = isFuture ? 0 : log[dateKey] ?? 0;
      if (!isFuture) {
        totalCount += count;
        if (count > 0) activeDays += 1;
        if (count > maxCount) maxCount = count;
      }
      days.push({
        dateKey,
        date,
        count,
        isToday: dateKey === todayKey,
        isFuture,
      });
    }

    rawWeeks.push({ days, monthLabel });
  }

  const weeks: PracticeHeatmapWeek[] = rawWeeks.map((week) => ({
    monthLabel: week.monthLabel,
    days: week.days.map((day) => ({
      ...day,
      level: practiceLevelForCount(day.count, maxCount),
    })),
  }));

  // 今天还没练时，连续天数从昨天往前数，不把“今天还没开始”算作中断。
  let streakCursor = (log[todayKey] ?? 0) > 0 ? today : addDays(today, -1);
  let currentStreak = 0;
  while ((log[toPracticeDateKey(streakCursor)] ?? 0) > 0) {
    currentStreak += 1;
    streakCursor = addDays(streakCursor, -1);
  }

  return { weeks, totalCount, activeDays, currentStreak, maxCount };
}
