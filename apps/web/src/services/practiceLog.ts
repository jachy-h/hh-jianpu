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
  PRACTICE_CALENDAR_WEEK_COUNT,
  buildPracticeCalendarWeeks,
  type PracticeCalendarDayBase,
  type PracticeCalendarWeek,
} from './practiceCalendar';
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
export const HEATMAP_WEEK_COUNT = PRACTICE_CALENDAR_WEEK_COUNT;
/** 热力图色阶数量：0 为未练习，1–4 为练习强度。 */
export const HEATMAP_LEVEL_MAX = 4;

export type PracticeLog = Readonly<Record<string, number>>;
/** 每日练习时长（秒），与 `PracticeLog` 一样按本地日期为键。 */
export type PracticeDurationLog = Readonly<Record<string, number>>;

export interface PracticeHeatmapDay extends PracticeCalendarDayBase {
  readonly count: number;
  /** 当天累计练习时长（秒）；旧记录或未记录时为 0。 */
  readonly durationSec: number;
  readonly level: number;
}

export type PracticeHeatmapWeek = PracticeCalendarWeek<PracticeHeatmapDay>;

export interface PracticeHeatmapData {
  readonly weeks: readonly PracticeHeatmapWeek[];
  readonly totalCount: number;
  readonly activeDays: number;
  /** 截至今天（今天尚未练习时从昨天）连续练习的天数。 */
  readonly currentStreak: number;
  readonly maxCount: number;
}

const DATE_KEY_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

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
export function buildPracticeHeatmap(
  log: PracticeLog,
  endDate = new Date(),
  durations: PracticeDurationLog = {},
): PracticeHeatmapData {
  const today = new Date(endDate.getFullYear(), endDate.getMonth(), endDate.getDate());
  const todayKey = toPracticeDateKey(today);
  const baseWeeks = buildPracticeCalendarWeeks(today);

  let totalCount = 0;
  let activeDays = 0;
  let maxCount = 0;

  const countedWeeks = baseWeeks.map((week) => ({
    monthLabel: week.monthLabel,
    days: week.days.map((day): Omit<PracticeHeatmapDay, 'level'> => {
      const count = day.isFuture ? 0 : log[day.dateKey] ?? 0;
      const rawDuration = durations[day.dateKey];
      const durationSec = day.isFuture || typeof rawDuration !== 'number'
        || !Number.isFinite(rawDuration) || rawDuration <= 0
        ? 0
        : Math.round(rawDuration);
      if (!day.isFuture) {
        totalCount += count;
        if (count > 0) activeDays += 1;
        if (count > maxCount) maxCount = count;
      }
      return {
        dateKey: day.dateKey,
        date: day.date,
        count,
        durationSec,
        isToday: day.isToday,
        isFuture: day.isFuture,
      };
    }),
  }));

  const weeks: PracticeHeatmapWeek[] = countedWeeks.map((week) => ({
    monthLabel: week.monthLabel,
    days: week.days.map((day) => ({
      ...day,
      level: practiceLevelForCount(day.count, maxCount),
    })),
  }));

  // 今天还没练时，连续天数从昨天往前数，不把“今天还没开始”算作中断。
  const previousDay = new Date(today.getFullYear(), today.getMonth(), today.getDate() - 1);
  let streakCursor = (log[todayKey] ?? 0) > 0 ? today : previousDay;
  let currentStreak = 0;
  while ((log[toPracticeDateKey(streakCursor)] ?? 0) > 0) {
    currentStreak += 1;
    streakCursor = new Date(streakCursor.getFullYear(), streakCursor.getMonth(), streakCursor.getDate() - 1);
  }

  return { weeks, totalCount, activeDays, currentStreak, maxCount };
}
