/**
 * 共享练习会话。
 *
 * 累计次数和热力图改为“事件式”记录：每次练习追加一条会话，
 * 同步时按会话 ID 取并集，因此重复同步不会重复计数，两个环境各练各的也会累计。
 *
 * localStorage 是浏览器副本；选择目录后镜像到
 * `hh-jianpu-practice-sessions.json`，读写一律“读—合并—写”。
 */

import { getActiveDirectoryHandle, getStorageLocation } from './storageLocation';
import { PRACTICE_SESSIONS_FILE_NAME, isSafeStorageSegment } from './storageLayout';
import { toPracticeDateKey } from './practiceDate';
import { collectScoreIds, resolveScoreAlias } from './scoreAliases';
import { rememberPracticeAccount } from './practiceAccount';
import { notifyPracticeRecordsChanged } from './practiceRecordsEvents';

const STORAGE_KEY = 'hh-jianpu-practice-sessions';
const ARCHIVE_STORAGE_KEY = 'hh-jianpu-practice-sessions-v2';
const FILE_FORMAT = 'hh-jianpu-practice-sessions';
const FILE_VERSION = 2;
/** 最近的会话保留可读字段名，更早的会话用紧凑归档保存同一组 ID。 */
const RECENT_SESSION_LIMIT = 20_000;
/** 单次练习会话可记录的最长时长（秒），避免异常时钟数据把统计放大。 */
export const MAX_PRACTICE_SESSION_DURATION_SEC = 24 * 60 * 60;
const COMMUNITY_SCORE_ID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export interface PracticeSession {
  readonly id: string;
  readonly scoreId: string;
  readonly at: number;
  /** 本次练习来自哪一首社区曲谱（UUID）；本地副本或曲库练习缺省。 */
  readonly communityScoreId?: string;
  /** 本次练习的录音评分 0–100；没有录音或已删除分数时缺省。 */
  readonly total?: number;
  /** 产生该评分的录音 ID；旧会话可以缺少。 */
  readonly clipId?: string;
  /** 分数被手动删除的时间；存在时不再保留 total，合并时以清除为准。 */
  readonly scoreClearedAt?: number;
  /** 本次练习实际播放时长（秒）；旧会话或升级前数据缺省。 */
  readonly durationSec?: number;
  /** 会话创建时固定的本地练习日期；旧会话缺省时按发生时间的本地日期推断。 */
  readonly practiceDate?: string;
}

export interface PracticeBaseline {
  /** 升级前已经累计的次数（不含会话）。 */
  readonly count: number;
  readonly lastPracticedAt: number;
  readonly seededAt: number;
}

export interface PracticeSessionsSnapshot {
  readonly sessions: readonly PracticeSession[];
  readonly baselines: Readonly<Record<string, PracticeBaseline>>;
  /** 已删除曲谱的 ID → 删除时间，读取与合并时都过滤。 */
  readonly deleted: Readonly<Record<string, number>>;
}

export interface DerivedPractice {
  readonly practiceCount: number;
  readonly lastPracticedAt: number;
}

interface PracticeSeed {
  readonly id: string;
  readonly practiceCount?: number;
  readonly lastPracticedAt?: number;
}

const EMPTY_SNAPSHOT: PracticeSessionsSnapshot = { sessions: [], baselines: {}, deleted: {} };

let cache: PracticeSessionsSnapshot | null = null;
let cacheRaw: string | null = null;
let syncQueue: Promise<void> = Promise.resolve();
interface PracticeDirectoryError {
  readonly message: string;
  readonly permissionDenied: boolean;
}
let directoryError: PracticeDirectoryError | null = null;
const directoryErrorListeners = new Set<() => void>();

export function getPracticeDirectoryError(): PracticeDirectoryError | null {
  return directoryError;
}

export function subscribePracticeDirectoryError(listener: () => void): () => void {
  directoryErrorListeners.add(listener);
  return () => directoryErrorListeners.delete(listener);
}

function setPracticeDirectoryError(error: PracticeDirectoryError | null): void {
  if (directoryError?.message === error?.message && directoryError?.permissionDenied === error?.permissionDenied) return;
  directoryError = error;
  directoryErrorListeners.forEach(listener => listener());
}

function sanitizeSession(value: unknown): PracticeSession | null {
  if (typeof value !== 'object' || value === null) return null;
  const record = value as {
    id?: unknown;
    scoreId?: unknown;
    at?: unknown;
    communityScoreId?: unknown;
    total?: unknown;
    clipId?: unknown;
    scoreClearedAt?: unknown;
    durationSec?: unknown;
    practiceDate?: unknown;
  };
  if (typeof record.id !== 'string' || !isSafeStorageSegment(record.id)) return null;
  if (typeof record.scoreId !== 'string' || !isSafeStorageSegment(record.scoreId)) return null;
  if (typeof record.at !== 'number' || !Number.isFinite(record.at) || record.at <= 0) return null;
  const communityScoreId = sanitizeCommunityScoreId(record.communityScoreId);
  const clipId = typeof record.clipId === 'string' && isSafeStorageSegment(record.clipId)
    ? record.clipId : undefined;
  const scoreClearedAt = typeof record.scoreClearedAt === 'number'
    && Number.isFinite(record.scoreClearedAt) && record.scoreClearedAt > 0
    ? record.scoreClearedAt : undefined;
  const total = scoreClearedAt !== undefined ? undefined : sanitizeScore(record.total);
  const durationSec = sanitizeDuration(record.durationSec);
  const practiceDate = sanitizePracticeDate(record.practiceDate);
  return {
    id: record.id,
    scoreId: record.scoreId,
    at: record.at,
    ...(communityScoreId !== undefined ? { communityScoreId } : {}),
    ...(total !== undefined ? { total } : {}),
    ...(clipId !== undefined ? { clipId } : {}),
    ...(scoreClearedAt !== undefined ? { scoreClearedAt } : {}),
    ...(durationSec !== undefined ? { durationSec } : {}),
    ...(practiceDate !== undefined ? { practiceDate } : {}),
  };
}

/** 固定本地练习日期只接受真实存在的 YYYY-MM-DD。 */
export function sanitizePracticeDate(value: unknown): string | undefined {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return undefined;
  const [year, month, day] = value.split('-').map(Number);
  const date = new Date(year, month - 1, day);
  if (date.getFullYear() !== year || date.getMonth() !== month - 1 || date.getDate() !== day) return undefined;
  return value;
}

/** 取会话固定的本地练习日期；旧会话按发生时间的本地日期补齐。 */
export function practiceSessionDateKey(session: Pick<PracticeSession, 'at' | 'practiceDate'>): string {
  return sanitizePracticeDate(session.practiceDate) ?? toPracticeDateKey(new Date(session.at));
}

/** 社区曲谱 UUID 只接受标准 36 位格式，非法来源不写入会话。 */
export function sanitizeCommunityScoreId(value: unknown): string | undefined {
  return typeof value === 'string' && COMMUNITY_SCORE_ID_PATTERN.test(value)
    ? value.toLowerCase()
    : undefined;
}

/** 评分只接受 0–100 的有限数字，取整后写入。 */
function sanitizeScore(value: unknown): number | undefined {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0 || value > 100) return undefined;
  return Math.round(value);
}

/** 练习时长只接受正数且在单次上限内，取整到秒。 */
function sanitizeDuration(value: unknown): number | undefined {
  if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0
      || value > MAX_PRACTICE_SESSION_DURATION_SEC) return undefined;
  const rounded = Math.round(value);
  return rounded > 0 ? rounded : undefined;
}

function sanitizeBaseline(value: unknown): PracticeBaseline | null {
  if (typeof value !== 'object' || value === null) return null;
  const record = value as { count?: unknown; lastPracticedAt?: unknown; seededAt?: unknown };
  if (typeof record.count !== 'number' || !Number.isFinite(record.count) || record.count < 0) return null;
  const lastPracticedAt = typeof record.lastPracticedAt === 'number' && Number.isFinite(record.lastPracticedAt)
    ? Math.max(0, record.lastPracticedAt) : 0;
  const seededAt = typeof record.seededAt === 'number' && Number.isFinite(record.seededAt)
    ? record.seededAt : lastPracticedAt;
  return { count: Math.floor(record.count), lastPracticedAt, seededAt };
}

function sanitizeDeleted(value: unknown): Record<string, number> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return {};
  const deleted: Record<string, number> = {};
  for (const [id, at] of Object.entries(value as Record<string, unknown>)) {
    if (!isSafeStorageSegment(id)) continue;
    if (typeof at !== 'number' || !Number.isFinite(at) || at <= 0) continue;
    deleted[id] = at;
  }
  return deleted;
}

function isDeletedScore(id: string, deleted: Readonly<Record<string, number>>): boolean {
  if (deleted[id] !== undefined) return true;
  const canonical = resolveScoreAlias(id);
  return canonical !== id && deleted[canonical] !== undefined;
}

function sanitizeSnapshot(value: unknown): PracticeSessionsSnapshot {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return EMPTY_SNAPSHOT;
  const record = value as { sessions?: unknown; archivedSessions?: unknown; baselines?: unknown; deleted?: unknown };
  const deleted = sanitizeDeleted(record.deleted);
  const byId = new Map<string, PracticeSession>();
  const addSession = (item: unknown) => {
    const session = sanitizeSession(item);
    if (session && !isDeletedScore(session.scoreId, deleted)) {
      byId.set(session.id, mergeSession(byId.get(session.id), session));
    }
  };
  if (Array.isArray(record.sessions)) record.sessions.forEach(addSession);
  if (Array.isArray(record.archivedSessions)) {
    for (const entry of record.archivedSessions) {
      if (!Array.isArray(entry) || entry.length < 3) continue;
      const [id, scoreId, at, durationSec, communityScoreId, total, clipId, scoreClearedAt, practiceDate] = entry as unknown[];
      addSession({ id, scoreId, at, durationSec, communityScoreId, total, clipId, scoreClearedAt, practiceDate });
    }
  }
  const baselines: Record<string, PracticeBaseline> = {};
  if (typeof record.baselines === 'object' && record.baselines !== null && !Array.isArray(record.baselines)) {
    for (const [id, value] of Object.entries(record.baselines as Record<string, unknown>)) {
      if (!isSafeStorageSegment(id) || isDeletedScore(id, deleted)) continue;
      const baseline = sanitizeBaseline(value);
      if (baseline) baselines[id] = baseline;
    }
  }
  return { sessions: [...byId.values()].sort(compareSessions), baselines, deleted };
}

function compareSessions(a: PracticeSession, b: PracticeSession): number {
  if (a.at !== b.at) return a.at - b.at;
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}

function snapshotForStorage(snapshot: PracticeSessionsSnapshot) {
  const cutoff = Math.max(0, snapshot.sessions.length - RECENT_SESSION_LIMIT);
  if (cutoff === 0) return snapshot;
  const archivedSessions = snapshot.sessions.slice(0, cutoff).map(session => {
    const values = [session.id, session.scoreId, session.at, session.durationSec,
      session.communityScoreId, session.total, session.clipId, session.scoreClearedAt, session.practiceDate];
    while (values.length > 3 && values[values.length - 1] === undefined) values.pop();
    return values;
  });
  return { ...snapshot, sessions: snapshot.sessions.slice(cutoff), archivedSessions };
}

export function loadPracticeSessions(): PracticeSessionsSnapshot {
  let raw: string | null = null;
  try {
    raw = localStorage.getItem(ARCHIVE_STORAGE_KEY) ?? localStorage.getItem(STORAGE_KEY);
  } catch {
    raw = null;
  }
  // 内存缓存与 localStorage 同步失效（例如另一处清空了存储）。
  if (cache && raw === cacheRaw) return cache;
  try {
    cache = raw ? sanitizeSnapshot(JSON.parse(raw)) : EMPTY_SNAPSHOT;
  } catch {
    cache = EMPTY_SNAPSHOT;
  }
  cacheRaw = raw;
  return cache;
}

function persistPracticeSessions(snapshot: PracticeSessionsSnapshot): PracticeSessionsSnapshot {
  cache = snapshot;
  try {
    const raw = JSON.stringify(snapshotForStorage(snapshot));
    const key = snapshot.sessions.length > RECENT_SESSION_LIMIT || localStorage.getItem(ARCHIVE_STORAGE_KEY) !== null
      ? ARCHIVE_STORAGE_KEY
      : STORAGE_KEY;
    if (raw !== cacheRaw || localStorage.getItem(key) === null) localStorage.setItem(key, raw);
    cacheRaw = raw;
  } catch {
    // 存储不可用时不阻塞播放或录音，次数最多缺失这一次。
  }
  notifyPracticeRecordsChanged();
  return snapshot;
}

function pickBaseline(base: PracticeBaseline | undefined, incoming: PracticeBaseline): PracticeBaseline {
  if (!base) return incoming;
  return {
    count: Math.max(base.count, incoming.count),
    lastPracticedAt: Math.max(base.lastPracticedAt, incoming.lastPracticedAt),
    seededAt: Math.min(base.seededAt, incoming.seededAt),
  };
}

/** 同一会话合并：已删除分数的清除标记优先于分数，其余情况保留已有评分。 */
function mergeSession(existing: PracticeSession | undefined, incoming: PracticeSession): PracticeSession {
  if (!existing) return incoming;
  const clearedAt = Math.max(existing.scoreClearedAt ?? 0, incoming.scoreClearedAt ?? 0);
  const clipId = existing.clipId ?? incoming.clipId;
  const communityScoreId = existing.communityScoreId ?? incoming.communityScoreId;
  const durationSec = Math.max(existing.durationSec ?? 0, incoming.durationSec ?? 0);
  const practiceDate = existing.practiceDate ?? incoming.practiceDate;
  const duration = durationSec > 0 ? { durationSec } : {};
  if (clearedAt > 0) {
    return {
      id: existing.id,
      scoreId: existing.scoreId,
      at: existing.at,
      ...duration,
      ...(communityScoreId !== undefined ? { communityScoreId } : {}),
      ...(clipId !== undefined ? { clipId } : {}),
      ...(practiceDate !== undefined ? { practiceDate } : {}),
      scoreClearedAt: clearedAt,
    };
  }
  const scored = existing.total !== undefined ? existing : incoming;
  return {
    id: existing.id,
    scoreId: existing.scoreId,
    at: existing.at,
    ...duration,
    ...(communityScoreId !== undefined ? { communityScoreId } : {}),
    ...(scored.total !== undefined ? { total: scored.total } : {}),
    ...(clipId !== undefined ? { clipId } : {}),
    ...(practiceDate !== undefined ? { practiceDate } : {}),
  };
}

/** 会话按 ID 取并集，基线取较大值，删除记录取并集后过滤。 */
export function mergePracticeSessions(
  base: PracticeSessionsSnapshot,
  incoming: PracticeSessionsSnapshot,
): PracticeSessionsSnapshot {
  const deleted: Record<string, number> = { ...base.deleted };
  for (const [id, at] of Object.entries(incoming.deleted)) {
    deleted[id] = Math.max(deleted[id] ?? 0, at);
  }

  const sessions = new Map<string, PracticeSession>();
  for (const session of [...base.sessions, ...incoming.sessions]) {
    if (isDeletedScore(session.scoreId, deleted)) continue;
    sessions.set(session.id, mergeSession(sessions.get(session.id), session));
  }

  const baselines: Record<string, PracticeBaseline> = {};
  for (const source of [base.baselines, incoming.baselines]) {
    for (const [id, baseline] of Object.entries(source)) {
      if (isDeletedScore(id, deleted)) continue;
      baselines[id] = pickBaseline(baselines[id], baseline);
    }
  }

  return {
    sessions: [...sessions.values()].sort(compareSessions),
    baselines,
    deleted,
  };
}

// ============================================================
// 目录镜像
// ============================================================

function serializeSnapshot(snapshot: PracticeSessionsSnapshot): string {
  return JSON.stringify({
    format: FILE_FORMAT,
    version: snapshot.sessions.length > RECENT_SESSION_LIMIT ? FILE_VERSION : 1,
    ...snapshotForStorage(snapshot),
  }, null, 2) + '\n';
}

function parseSnapshotFile(text: string): PracticeSessionsSnapshot | null {
  try {
    const parsed: unknown = JSON.parse(text);
    if (typeof parsed !== 'object' || parsed === null) return null;
    const record = parsed as { format?: unknown; version?: unknown };
    if (record.format !== FILE_FORMAT || (record.version !== 1 && record.version !== FILE_VERSION)) return null;
    return sanitizeSnapshot(parsed);
  } catch {
    return null;
  }
}

async function readSnapshotFromDirectory(handle: FileSystemDirectoryHandle): Promise<PracticeSessionsSnapshot> {
  let text: string;
  try {
    const file = await (await handle.getFileHandle(PRACTICE_SESSIONS_FILE_NAME)).getFile();
    text = await file.text();
  } catch (error) {
    if (error instanceof DOMException && error.name === 'NotFoundError') return EMPTY_SNAPSHOT;
    throw error;
  }
  const parsed = parseSnapshotFile(text);
  // 文件存在但读不懂时保留原文件，避免把历史会话覆盖成空。
  if (!parsed) throw new Error('练习会话文件无法解析，已保留原文件。');
  return parsed;
}

async function checkMissingDirectoryPermission(): Promise<void> {
  if ((await getStorageLocation()).type === 'fileSystem') {
    throw new DOMException('练习记录备份需要重新授权', 'NotAllowedError');
  }
}

async function isCurrentDirectory(handle: FileSystemDirectoryHandle): Promise<boolean> {
  const current = await getActiveDirectoryHandle();
  if (!current) {
    await checkMissingDirectoryPermission();
    return false;
  }
  return handle === current || await handle.isSameEntry?.(current) === true;
}

async function writeSnapshotToDirectory(
  handle: FileSystemDirectoryHandle,
  snapshot: PracticeSessionsSnapshot,
): Promise<boolean> {
  const fileHandle = await handle.getFileHandle(PRACTICE_SESSIONS_FILE_NAME, { create: true });
  const content = serializeSnapshot(snapshot);
  const unchanged = await (await fileHandle.getFile()).text() === content;
  if (!await isCurrentDirectory(handle)) return false;
  if (unchanged) return true;
  const writable = await fileHandle.createWritable();
  let committed = false;
  try {
    await writable.write(content);
    if (!await isCurrentDirectory(handle)) return false;
    await writable.close();
    committed = true;
    return true;
  } finally {
    if (!committed) await writable.abort?.().catch(() => undefined);
  }
}

function queuePracticeDirectorySync(): Promise<void> {
  // 排队时绑定目录，避免切换目录后把旧任务写到新位置。
  const requested = getActiveDirectoryHandle().then(handle => ({ handle }), (error: unknown) => ({ error }));
  syncQueue = syncQueue.then(async () => {
    const result = await requested;
    if ('error' in result) throw result.error;
    const { handle } = result;
    if (!handle) {
      await checkMissingDirectoryPermission();
      setPracticeDirectoryError(null);
      return;
    }
    if (!await isCurrentDirectory(handle)) return;
    for (;;) {
      const disk = await readSnapshotFromDirectory(handle);
      if (!await isCurrentDirectory(handle)) return;
      const merged = mergePracticeSessions(loadPracticeSessions(), disk);
      persistPracticeSessions(merged);
      if (!await writeSnapshotToDirectory(handle, merged)) return;
      // 写盘期间的本地变化需要再次合并。每次重读目录以保留其他环境已提交的记录。
      if (loadPracticeSessions() === merged) break;
    }
    setPracticeDirectoryError(null);
  }).catch((error: unknown) => {
    setPracticeDirectoryError({
      message: error instanceof Error ? error.message : '练习记录备份失败，请重试。',
      permissionDenied: error instanceof DOMException && error.name === 'NotAllowedError',
    });
  });
  return syncQueue;
}

/** 与目录里的会话合并后写回。目录失败时保留浏览器副本。 */
export function syncPracticeSessionsToFileSystem(): Promise<void> {
  return queuePracticeDirectorySync();
}

/** 读取目录会话并合入本地，再把合并结果写回目录。 */
export async function scanPracticeSessionsFromFileSystem(): Promise<PracticeSessionsSnapshot> {
  await queuePracticeDirectorySync();
  return loadPracticeSessions();
}

/** 把本地会话合并进已有数据（备份恢复），并异步镜像到目录。 */
export function mergePracticeSessionsIntoStorage(value: unknown): PracticeSessionsSnapshot {
  const incoming = sanitizeSnapshot(value);
  const merged = mergePracticeSessions(loadPracticeSessions(), incoming);
  persistPracticeSessions(merged);
  void syncPracticeSessionsToFileSystem();
  return merged;
}

/** 备份用的纯数据快照；删除记录不进入备份。 */
export function serializePracticeSessionsSnapshot(): { sessions: PracticeSession[]; baselines: Record<string, PracticeBaseline> } {
  const snapshot = loadPracticeSessions();
  return { sessions: [...snapshot.sessions], baselines: { ...snapshot.baselines } };
}

function sessionId(at: number): string {
  const random = Math.random().toString(36).slice(2, 10);
  return `${Math.floor(at).toString(36)}-${random}`;
}

export interface RecordedPracticeSession {
  readonly snapshot: PracticeSessionsSnapshot;
  readonly sessionId: string;
}

/** 把本地曲谱已有但缺少社区来源的练习会话补记为匹配到的社区曲谱。 */
export function attachCommunityScoreToPracticeSessions(scoreId: string, communityScoreId: string): boolean {
  const validCommunityScoreId = sanitizeCommunityScoreId(communityScoreId);
  if (validCommunityScoreId === undefined) return false;
  const ids = new Set(collectScoreIds(scoreId));
  const snapshot = loadPracticeSessions();
  let changed = false;
  const sessions = snapshot.sessions.map(session => {
    if (!ids.has(session.scoreId) || session.communityScoreId !== undefined) return session;
    changed = true;
    return { ...session, communityScoreId: validCommunityScoreId };
  });
  if (!changed) return false;
  persistPracticeSessions({ ...snapshot, sessions });
  void syncPracticeSessionsToFileSystem();
  return true;
}

export interface PracticeSessionEntryInput {
  readonly id: string;
  readonly scoreId: string;
  readonly at: number;
  readonly durationSec?: number;
  readonly communityScoreId?: string;
  readonly practiceDate?: string;
}

/**
 * 按显式会话 ID 记录一次练习会话，供 M 站练习历史迁移与跨端去重使用。
 * 已存在同一 ID 的会话时保持原样，重复调用不会重复计数。
 */
export function recordPracticeSessionEntry(input: PracticeSessionEntryInput): boolean {
  if (!isSafeStorageSegment(input.id) || !isSafeStorageSegment(input.scoreId)) return false;
  if (!Number.isFinite(input.at) || input.at <= 0) return false;
  const snapshot = loadPracticeSessions();
  if (snapshot.sessions.some(session => session.id === input.id)) return false;
  const canonical = resolveScoreAlias(input.scoreId);
  const durationSec = sanitizeDuration(input.durationSec);
  const practiceDate = sanitizePracticeDate(input.practiceDate) ?? toPracticeDateKey(new Date(input.at));
  const communityScoreId = sanitizeCommunityScoreId(input.communityScoreId);
  const session: PracticeSession = {
    id: input.id,
    scoreId: canonical,
    at: input.at,
    practiceDate,
    ...(durationSec !== undefined ? { durationSec } : {}),
    ...(communityScoreId !== undefined ? { communityScoreId } : {}),
  };
  const sessions = [...snapshot.sessions, session];
  const previous = sessions[sessions.length - 2];
  if (previous && compareSessions(previous, session) > 0) sessions.sort(compareSessions);
  persistPracticeSessions({
    ...snapshot,
    sessions,
    deleted: Object.fromEntries(Object.entries(snapshot.deleted).filter(([entryId]) => entryId !== canonical)),
  });
  rememberPracticeAccount(input.id);
  void syncPracticeSessionsToFileSystem();
  return true;
}

/** 记录一次练习会话并返回会话 ID，供播放结束后补写实际练习时长。 */
export function recordPracticeSessionWithId(
  scoreId: string,
  at = Date.now(),
  communityScoreId?: string,
): RecordedPracticeSession {
  const canonical = resolveScoreAlias(scoreId);
  const validCommunityScoreId = sanitizeCommunityScoreId(communityScoreId);
  const snapshot = loadPracticeSessions();
  const id = sessionId(at);
  const session: PracticeSession = {
    id, scoreId: canonical, at,
    practiceDate: toPracticeDateKey(new Date(at)),
    ...(validCommunityScoreId !== undefined ? { communityScoreId: validCommunityScoreId } : {}),
  };
  const sessions = [...snapshot.sessions, session];
  const previous = snapshot.sessions[snapshot.sessions.length - 1];
  if (previous && compareSessions(previous, session) > 0) sessions.sort(compareSessions);
  const next = persistPracticeSessions({
    ...snapshot,
    sessions,
    deleted: Object.fromEntries(Object.entries(snapshot.deleted).filter(([entryId]) => entryId !== canonical)),
  });
  rememberPracticeAccount(id);
  void syncPracticeSessionsToFileSystem();
  return { snapshot: next, sessionId: id };
}

/** 记录一次练习会话，返回写入后的本地快照。 */
export function recordPracticeSession(
  scoreId: string,
  at = Date.now(),
  communityScoreId?: string,
): PracticeSessionsSnapshot {
  return recordPracticeSessionWithId(scoreId, at, communityScoreId).snapshot;
}

/**
 * 更新一次练习会话的实际播放时长（秒）。
 *
 * 同一会话暂停后恢复会传入累计总时长；只增不减，合并目录时取较大值。
 */
export function updatePracticeSessionDuration(sessionId: string, durationSec: number): PracticeSessionsSnapshot | null {
  if (!isSafeStorageSegment(sessionId)) return null;
  const safeDuration = sanitizeDuration(durationSec);
  if (safeDuration === undefined) return null;
  const snapshot = loadPracticeSessions();
  const target = snapshot.sessions.find(session => session.id === sessionId);
  if (!target) return null;
  if ((target.durationSec ?? 0) >= safeDuration) return snapshot;
  const next = persistPracticeSessions({
    ...snapshot,
    sessions: snapshot.sessions.map(session =>
      session.id === sessionId ? { ...session, durationSec: safeDuration } : session),
  });
  void syncPracticeSessionsToFileSystem();
  return next;
}

/** 录音结束到起播之间允许的最大间隔；超过则视为对不上这次练习。 */
const ATTACH_WINDOW_MS = 60 * 60 * 1000;

/**
 * 把一次录音评分补写到对应的练习会话上。
 *
 * 练习在起播时已经计过数，这里只补分数：
 * 找该曲谱 `at` 之前最近的一次会话（容差 60 分钟），已有分数则覆盖为最新一次录音的结果。
 */
export function attachPracticeScore(scoreId: string, total: number, at = Date.now(), clipId?: string): boolean {
  const score = sanitizeScore(total);
  if (score === undefined || !Number.isFinite(at) || at <= 0) return false;
  const canonical = resolveScoreAlias(scoreId);
  const snapshot = loadPracticeSessions();
  if (snapshot.deleted[canonical] !== undefined) return false;
  const validClipId = typeof clipId === 'string' && isSafeStorageSegment(clipId) ? clipId : undefined;

  let target: PracticeSession | null = null;
  for (const session of snapshot.sessions) {
    if (resolveScoreAlias(session.scoreId) !== canonical) continue;
    if (session.at > at || at - session.at > ATTACH_WINDOW_MS) continue;
    if (!target || session.at > target.at) target = session;
  }
  if (!target || target.scoreClearedAt !== undefined) return false;
  const targetId = target.id;

  persistPracticeSessions({
    ...snapshot,
    sessions: snapshot.sessions.map(session =>
      session.id === targetId
        ? {
          ...session,
          total: score,
          ...(validClipId !== undefined ? { clipId: validClipId } : {}),
        }
        : session),
  });
  void syncPracticeSessionsToFileSystem();
  return true;
}

/**
 * 删除一条录音对应的练习分数。
 *
 * 保留练习会话本身、练习次数与练习时间；优先按录音 ID 精确匹配，
 * 旧会话没有 clipId 时沿用补写分数的时间规则。
 */
export function clearPracticeScoreForRecording(scoreId: string, createdAt: number, clipId?: string): boolean {
  if (!Number.isFinite(createdAt) || createdAt <= 0) return false;
  const canonical = resolveScoreAlias(scoreId);
  const snapshot = loadPracticeSessions();
  if (snapshot.deleted[canonical] !== undefined) return false;
  const validClipId = typeof clipId === 'string' && isSafeStorageSegment(clipId) ? clipId : undefined;

  let target: PracticeSession | null = null;
  if (validClipId !== undefined) {
    target = snapshot.sessions.find(session =>
      session.clipId === validClipId && resolveScoreAlias(session.scoreId) === canonical) ?? null;
  }
  if (!target) {
    for (const session of snapshot.sessions) {
      if (resolveScoreAlias(session.scoreId) !== canonical) continue;
      // 已明确属于另一条录音的会话不参与旧数据兜底。
      if (validClipId !== undefined && session.clipId !== undefined && session.clipId !== validClipId) continue;
      if (session.at > createdAt || createdAt - session.at > ATTACH_WINDOW_MS) continue;
      if (session.total === undefined) continue;
      if (!target || session.at > target.at) target = session;
    }
  }
  if (!target || target.total === undefined) return false;
  const scoreClearedAt = Math.max(Date.now(), target.at);
  const cleared: PracticeSession = {
    id: target.id,
    scoreId: target.scoreId,
    at: target.at,
    ...(target.communityScoreId !== undefined ? { communityScoreId: target.communityScoreId } : {}),
    ...(target.clipId !== undefined ? { clipId: target.clipId } : {}),
    ...(target.practiceDate !== undefined ? { practiceDate: target.practiceDate } : {}),
    scoreClearedAt,
  };

  persistPracticeSessions({
    ...snapshot,
    sessions: snapshot.sessions.map(session => session.id === cleared.id ? cleared : session),
  });
  void syncPracticeSessionsToFileSystem();
  return true;
}

function countSessions(ids: ReadonlySet<string>): number {
  const snapshot = loadPracticeSessions();
  let count = 0;
  for (const session of snapshot.sessions) if (ids.has(session.scoreId)) count += 1;
  return count;
}

/**
 * 升级前的累计次数转成一次性基线。
 *
 * 曲谱记录里的次数可能已经包含共享会话（另一环境写回的展示快照），
 * 因此基线取“记录次数 − 当前会话数”，避免重复计数。
 */
export function ensurePracticeBaseline(score: {
  readonly id: string;
  readonly practiceCount?: number;
  readonly lastPracticedAt?: number;
}, seed?: { readonly practiceCount?: number; readonly lastPracticedAt?: number }): void {
  const ids = collectScoreIds(score.id);
  const canonical = resolveScoreAlias(score.id);
  const snapshot = loadPracticeSessions();
  if (snapshot.deleted[canonical] !== undefined) return;
  if (ids.some(id => snapshot.baselines[id])) return;

  const storedCount = Math.max(score.practiceCount ?? 0, seed?.practiceCount ?? 0);
  const storedLast = Math.max(score.lastPracticedAt ?? 0, seed?.lastPracticedAt ?? 0);
  const count = Math.max(0, storedCount - countSessions(new Set(ids)));
  persistPracticeSessions({
    ...snapshot,
    baselines: {
      ...snapshot.baselines,
      [canonical]: {
        count,
        lastPracticedAt: storedLast,
        seededAt: Date.now(),
      },
    },
  });
}

/** 对账时按规范曲谱 ID 聚合会话和旧基线，一次性写入缺少的基线。 */
export function reconcilePracticeCounts(scores: readonly PracticeSeed[]): ReadonlyMap<string, DerivedPractice> {
  const snapshot = loadPracticeSessions();
  const baselines = { ...snapshot.baselines };
  const baselineByScore = new Map<string, PracticeBaseline>();
  for (const [id, baseline] of Object.entries(baselines)) {
    const canonical = resolveScoreAlias(id);
    baselineByScore.set(canonical, pickBaseline(baselineByScore.get(canonical), baseline));
  }
  const sessionsByScore = new Map<string, DerivedPractice>();
  for (const session of snapshot.sessions) {
    const canonical = resolveScoreAlias(session.scoreId);
    const previous = sessionsByScore.get(canonical);
    sessionsByScore.set(canonical, {
      practiceCount: (previous?.practiceCount ?? 0) + 1,
      lastPracticedAt: Math.max(previous?.lastPracticedAt ?? 0, session.at),
    });
  }
  const results = new Map<string, DerivedPractice>();
  const now = Date.now();
  let changed = false;
  for (const score of scores) {
    const id = resolveScoreAlias(score.id);
    const count = sessionsByScore.get(id)?.practiceCount ?? 0;
    let baseline = baselineByScore.get(id);
    if (!baseline && snapshot.deleted[id] === undefined) {
      baseline = {
        count: Math.max(0, (score.practiceCount ?? 0) - count),
        lastPracticedAt: score.lastPracticedAt ?? 0,
        seededAt: now,
      };
      baselines[id] = baseline;
      baselineByScore.set(id, baseline);
      changed = true;
    }
    results.set(score.id, {
      practiceCount: count + (baseline?.count ?? 0),
      lastPracticedAt: Math.max(baseline?.lastPracticedAt ?? 0, sessionsByScore.get(id)?.lastPracticedAt ?? 0),
    });
  }
  if (changed) persistPracticeSessions({ ...snapshot, baselines });
  return results;
}

/** 合并后把旧 ID 的基线并入 canonical，避免同一份历史被重复读取。 */
export function consolidatePracticeBaselines(aliases: Readonly<Record<string, string>>): void {
  if (Object.keys(aliases).length === 0) return;
  const snapshot = loadPracticeSessions();
  const baselines = { ...snapshot.baselines };
  let changed = false;
  for (const [oldId, canonicalId] of Object.entries(aliases)) {
    const oldBaseline = baselines[oldId];
    if (!oldBaseline) continue;
    baselines[canonicalId] = pickBaseline(baselines[canonicalId], oldBaseline);
    delete baselines[oldId];
    changed = true;
  }
  if (changed) persistPracticeSessions({ ...snapshot, baselines });
}

/** 计算某首曲谱的累计次数与最近练习时间。 */
export function getDerivedPractice(
  scoreId: string,
  snapshot: PracticeSessionsSnapshot = loadPracticeSessions(),
): DerivedPractice {
  const ids = new Set(collectScoreIds(scoreId));
  let baselineCount = 0;
  let lastPracticedAt = 0;
  for (const id of ids) {
    const baseline = snapshot.baselines[id];
    if (!baseline) continue;
    baselineCount = Math.max(baselineCount, baseline.count);
    lastPracticedAt = Math.max(lastPracticedAt, baseline.lastPracticedAt);
  }
  let sessions = 0;
  for (const session of snapshot.sessions) {
    if (!ids.has(session.scoreId)) continue;
    sessions += 1;
    lastPracticedAt = Math.max(lastPracticedAt, session.at);
  }
  return { practiceCount: baselineCount + sessions, lastPracticedAt };
}

/** 删除曲谱时清除它和别名的会话与基线，并写共享删除记录。 */
export function deletePracticeForScore(scoreId: string): void {
  const ids = new Set(collectScoreIds(scoreId));
  const snapshot = loadPracticeSessions();
  const at = Date.now();
  const deleted = { ...snapshot.deleted };
  for (const id of ids) deleted[id] = at;
  const baselines = { ...snapshot.baselines };
  for (const id of ids) delete baselines[id];
  persistPracticeSessions({
    sessions: snapshot.sessions.filter(session => !ids.has(session.scoreId)),
    baselines,
    deleted,
  });
  void syncPracticeSessionsToFileSystem();
}

/** 重新导入或重新创建同名 ID 的曲谱时，解除练习删除记录。 */
export function clearPracticeDeletion(scoreId: string): void {
  const ids = collectScoreIds(scoreId);
  const snapshot = loadPracticeSessions();
  const deleted = { ...snapshot.deleted };
  let changed = false;
  for (const id of ids) {
    if (deleted[id] === undefined) continue;
    delete deleted[id];
    changed = true;
  }
  if (changed) persistPracticeSessions({ ...snapshot, deleted });
}

/** 每日练习次数：只统计新会话，旧每日记录由 practiceLog 另加。 */
export function practiceSessionDays(): Record<string, number> {
  const days: Record<string, number> = {};
  for (const session of loadPracticeSessions().sessions) {
    const key = practiceSessionDateKey(session);
    days[key] = (days[key] ?? 0) + 1;
  }
  return days;
}

/** 清除全部会话与基线（放弃存储时调用）。 */
export function clearPracticeSessions(): void {
  persistPracticeSessions(EMPTY_SNAPSHOT);
}
