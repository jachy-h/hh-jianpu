/**
 * 我的谱子 - 存储服务
 *
 * 主存储：localStorage（同步，始终可用）
 * 副存储：本地文件系统（通过 File System Access API，用户选择目录后启用）
 *
 * 策略：所有读写优先走 localStorage 保证速度与兼容性；
 *       若用户已选择本地目录，每次写入后异步同步一份 JSON 文件到该目录。
 */

import {
  isBackupScore, normalizeScoreFile, normalizeStoredScore, parseScoreJsonc, scoreActivityAt,
  type MyScore,
} from './scoreFiles';
import { createTimedScoreId } from '@hh-jianpu/score-library';
import { isLegacyLocalScoreId, legacyLocalScoreIdCandidate } from './legacyScoreId';
import { scoreSourceHash } from '../scoreHash';
import { normalizeScoreCommunityLink, type ScoreCommunityLink, type CommunityScoreParentLink } from '../communityScoreLink';
import {
  getActiveDirectoryHandle,
  getSavedDirectoryHandle,
  getStorageLocation,
  requestDirectoryPermission,
} from '../storageLocation';
import {
  loadLegacyPracticeLog,
  mergePracticeLogIntoStorage,
  scanPracticeLogFromFileSystem,
} from '../practiceLog';
import { SCORES_DIRECTORY_NAME, isSafeStorageSegment } from '../storageLayout';
import {
  mergeManifests,
  readManifest,
  writeManifest,
  type ManifestDeletion,
  type StorageManifest,
} from '../storageManifest';
import {
  clearScoreAliases,
  collectScoreIds,
  loadScoreAliases,
  markScoreAliasesHydrated,
  mergeScoreAliases,
  removeScoreAlias,
  resolveScoreAlias,
} from '../scoreAliases';
import { clusterScores, normalizeScoreSource, scoreIdentityKey } from '../scoreIdentity';
import {
  clearPracticeDeletion,
  consolidatePracticeBaselines,
  deletePracticeForScore,
  ensurePracticeBaseline,
  getDerivedPractice,
  getPracticeDirectoryError,
  mergePracticeSessionsIntoStorage,
  recordPracticeSessionWithId,
  reconcilePracticeCounts,
  scanPracticeSessionsFromFileSystem,
  serializePracticeSessionsSnapshot,
  subscribePracticeDirectoryError,
} from '../practiceSessions';
import { deleteRecordingsForScore } from '../recordings';
import { notifyLocalScoresChanged } from '../scoreEvents';

export { normalizeScoreSource } from '../scoreIdentity';
export { scoreActivityAt, serializeScoreFile, type MyScore } from './scoreFiles';

const STORAGE_KEY = 'hh-jianpu-my-scores';
/** 编辑器草稿持久化键，与 store/useStore.ts 保持一致；迁移旧 ID 时同步草稿指针。 */
const DRAFT_STATE_KEY = 'hh-jianpu-state';
/** 本环境见过/同步过的曲谱 ID；没有扫描过的目录文件不会被误删。 */
const KNOWN_IDS_KEY = 'hh-jianpu-known-score-ids';
/** 等待写入共享清单的删除墓碑。 */
const DELETIONS_KEY = 'hh-jianpu-score-deletions';

// 稳定 ID 的可逆文件名编码；备份导入仅接受字母、数字、下划线与短横线。
function safeFileName(id: string): string {
  return `${encodeURIComponent(id).replace(/\./g, '%2E')}.jsonc`;
}

function loadStoredIdList(key: string): Set<string> {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return new Set();
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return new Set();
    return new Set(parsed.filter((id): id is string => typeof id === 'string' && isSafeStorageSegment(id)));
  } catch {
    return new Set();
  }
}

function saveStoredIdList(key: string, ids: ReadonlySet<string>): void {
  try {
    localStorage.setItem(key, JSON.stringify([...ids].sort()));
  } catch {
    // 记录失败只会影响下一次同步是否清理旧文件，不影响曲谱本身。
  }
}

export function loadKnownScoreIds(): Set<string> {
  return loadStoredIdList(KNOWN_IDS_KEY);
}

function saveKnownScoreIds(ids: ReadonlySet<string>): void {
  saveStoredIdList(KNOWN_IDS_KEY, ids);
}

/** 迁移草稿中绑定的旧曲谱 ID，避免刷新后又按旧 ID 写回。 */
function migrateDraftScoreId(mapping: ReadonlyMap<string, string>): void {
  try {
    const raw = localStorage.getItem(DRAFT_STATE_KEY);
    if (!raw) return;
    const value: unknown = JSON.parse(raw);
    if (typeof value !== 'object' || value === null || Array.isArray(value)) return;
    const record = value as Record<string, unknown>;
    if (typeof record.currentScoreId !== 'string') return;
    const nextId = mapping.get(record.currentScoreId);
    if (!nextId) return;
    localStorage.setItem(DRAFT_STATE_KEY, JSON.stringify({ ...record, currentScoreId: nextId }));
  } catch {
    // 草稿不可写时保留原值，后续保存会重新写入新 ID。
  }
}

/**
 * 把仍使用旧版 `score-<十进制毫秒>-<随机串>` 的本地曲谱 ID 一次性迁移为 `m_` 短 ID。
 *
 * 旧 ID 写入共享别名后，旧链接、旧录音和旧练习记录仍可归组到同一首曲谱。
 */
function migrateLegacyScoreLibrary(scores: readonly MyScore[]): MyScore[] {
  if (!scores.some(score => isLegacyLocalScoreId(score.id))) return [...scores];
  const aliases = loadScoreAliases();
  const known = loadKnownScoreIds();
  const usedIds = new Set<string>([
    ...scores.map(score => score.id),
    ...Object.keys(aliases),
    ...Object.values(aliases),
    ...known,
  ]);
  const migration = new Map<string, string>();
  const next = scores.map(score => {
    if (!isLegacyLocalScoreId(score.id) || migration.has(score.id)) return score;
    const nextId = legacyLocalScoreIdCandidate(score.id, usedIds);
    if (!nextId) return score;
    usedIds.add(nextId);
    migration.set(score.id, nextId);
    return { ...score, id: nextId };
  });
  if (migration.size === 0) return [...scores];
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    notifyLocalScoresChanged();
  } catch {
    return [...scores];
  }

  const nextAliases: Record<string, string> = { ...aliases };
  const migrationAliases: Record<string, string> = {};
  for (const [oldId, newId] of migration) {
    nextAliases[oldId] = newId;
    migrationAliases[oldId] = newId;
  }
  mergeScoreAliases(nextAliases);
  consolidatePracticeBaselines(migrationAliases);

  if ([...migration.keys()].some(id => known.has(id))) {
    const nextKnown = new Set(known);
    for (const [oldId, newId] of migration) {
      nextKnown.delete(oldId);
      nextKnown.add(newId);
    }
    saveKnownScoreIds(nextKnown);
  }

  const pending = loadPendingDeletions();
  let pendingChanged = false;
  for (const [oldId, newId] of migration) {
    const deletion = pending[oldId];
    if (!deletion) continue;
    delete pending[oldId];
    pending[newId] = { ...deletion, id: newId };
    pendingChanged = true;
  }
  if (pendingChanged) savePendingDeletions(pending);
  migrateDraftScoreId(migration);
  void syncToFileSystem();
  return next;
}

function loadPendingDeletions(): Record<string, ManifestDeletion> {
  try {
    const raw = localStorage.getItem(DELETIONS_KEY);
    if (!raw) return {};
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) return {};
    const deletions: Record<string, ManifestDeletion> = {};
    for (const [id, value] of Object.entries(parsed as Record<string, unknown>)) {
      if (!isSafeStorageSegment(id) || typeof value !== 'object' || value === null) continue;
      const record = value as { at?: unknown; recordings?: unknown };
      if (typeof record.at !== 'number' || !Number.isFinite(record.at)) continue;
      deletions[id] = { id, at: record.at, recordings: record.recordings === 'deleted' ? 'deleted' : 'kept' };
    }
    return deletions;
  } catch {
    return {};
  }
}

function savePendingDeletions(deletions: Readonly<Record<string, ManifestDeletion>>, required = false): void {
  try {
    if (Object.keys(deletions).length === 0) localStorage.removeItem(DELETIONS_KEY);
    else localStorage.setItem(DELETIONS_KEY, JSON.stringify(deletions));
  } catch (error) {
    if (required) throw error;
  }
}

/** 行内动作按钮的文字；提示文案与按钮共用，避免两处不一致。 */
export const REAUTHORIZE_LABEL = '重新授权';
/** 目录未授权时的统一提示；界面把“重新授权”渲染成可直接点击的按钮。 */
const DIRECTORY_PERMISSION_HINT = `所选本地文件夹需要授权，请点${REAUTHORIZE_LABEL}，或到「我的谱子 → 更改存储位置」重新选择该文件夹`;
let filesystemSyncQueue: Promise<void> = Promise.resolve();
let lastFilesystemSyncError: string | null = null;
export type FilesystemSyncStatus = 'idle' | 'saving' | 'saved' | 'error';
export interface FilesystemSyncState {
  readonly status: FilesystemSyncStatus;
  readonly error: string | null;
  readonly lastSavedAt: number | null;
  /** 失败原因是浏览器未授权所选目录；需要用户点击后重新请求权限。 */
  readonly permissionDenied: boolean;
}
let filesystemSyncState: FilesystemSyncState = { status: 'idle', error: null, lastSavedAt: null, permissionDenied: false };

/** 静默权限检查失败时抛出，供调用方区分“未授权”和其他写入错误。 */
class DirectoryPermissionError extends Error {
  constructor() {
    super(DIRECTORY_PERMISSION_HINT);
    this.name = 'DirectoryPermissionError';
  }
}
const filesystemSyncListeners = new Set<(state: FilesystemSyncState) => void>();

function setFilesystemSyncState(state: FilesystemSyncState): void {
  filesystemSyncState = state;
  filesystemSyncListeners.forEach(listener => listener(getFilesystemSyncState()));
}

export function getFilesystemSyncState(): FilesystemSyncState {
  const practiceError = getPracticeDirectoryError();
  if (practiceError && filesystemSyncState.status !== 'error') {
    return {
      ...filesystemSyncState,
      status: 'error',
      error: practiceError.permissionDenied ? DIRECTORY_PERMISSION_HINT : practiceError.message,
      permissionDenied: practiceError.permissionDenied,
    };
  }
  return filesystemSyncState;
}

export function subscribeFilesystemSync(listener: (state: FilesystemSyncState) => void): () => void {
  filesystemSyncListeners.add(listener);
  const unsubscribePractice = subscribePracticeDirectoryError(() => listener(getFilesystemSyncState()));
  return () => {
    filesystemSyncListeners.delete(listener);
    unsubscribePractice();
  };
}

/** 页面内用户点击时调用：静默检查失败后，向浏览器请求已保存目录的权限。 */
async function requestSavedDirectoryPermission(): Promise<boolean> {
  if (await getActiveDirectoryHandle()) return true;
  const saved = await getSavedDirectoryHandle();
  return saved ? requestDirectoryPermission(saved) : false;
}

export async function retryFilesystemSync(): Promise<void> {
  // 按钮点击仍在用户手势内，静默检查失败时可以补一次授权请求。
  await requestSavedDirectoryPermission();
  await scanScoresFromFileSystem();
  await scanPracticeSessionsFromFileSystem();
}

/**
 * 由用户手势触发：重新请求已保存目录的读写权限，成功后立即重试备份。
 * 浏览器要求授权必须来自用户操作，因此后台同步只做静默检查。
 */
export async function reauthorizeFilesystemSync(): Promise<boolean> {
  if (!await requestSavedDirectoryPermission()) {
    lastFilesystemSyncError = DIRECTORY_PERMISSION_HINT;
    setFilesystemSyncState({
      ...filesystemSyncState,
      status: 'error',
      error: lastFilesystemSyncError,
      permissionDenied: true,
    });
    return false;
  }
  await scanScoresFromFileSystem();
  await scanPracticeSessionsFromFileSystem();
  return getFilesystemSyncState().status === 'saved';
}

export function getFilesystemSyncError(): string | null {
  return getFilesystemSyncState().error;
}

// ============================================================
// 数据结构
// ============================================================

export interface FilesystemScanResult {
  readonly scores: MyScore[];
  /** 同一曲谱 ID 在浏览器与目录中的内容不同时，保留下来的副本数量。 */
  readonly conflictCopies: number;
}

// ============================================================
// 工具函数
// ============================================================

function generateId(existingIds?: ReadonlySet<string>): string {
  for (let attempt = 0; attempt < 10; attempt += 1) {
    const id = createTimedScoreId('m');
    if (!existingIds?.has(id)) return id;
  }
  throw new Error('无法生成唯一的曲谱 ID，请重试。');
}

/**
 * 查找与给定源码逐字一致的另一首曲谱。
 *
 * @param source - 待比较的谱文
 * @param excludeId - 需要排除的曲谱 ID（通常是当前正在编辑的曲谱）
 * @returns 第一首完全相同的曲谱；没有则返回 null
 */
export function findIdenticalScore(source: string, excludeId: string | null): MyScore | null {
  const normalized = normalizeScoreSource(source);
  return loadMyScores().find((score) => (
    score.id !== excludeId && normalizeScoreSource(score.source) === normalized
  )) ?? null;
}

/** 按完整源码 SHA-256 查找本地曲谱；多首同源码时取活动时间最近的一首。 */
export function findMyScoreBySourceHash(sourceHash: string): MyScore | null {
  if (!/^[0-9a-f]{64}$/.test(sourceHash)) return null;
  return loadMyScores().find((score) => scoreSourceHash(score.source) === sourceHash) ?? null;
}

/** 按绑定的社区曲谱 ID 查找本地曲谱；优先返回订阅/发布者副本。 */
export function findMyScoreByCommunityId(communityScoreId: string): MyScore | null {
  const matches = loadMyScores().filter(score => score.community?.scoreId === communityScoreId);
  return matches.find(score => score.community?.role !== 'fork')
    ?? matches[0]
    ?? null;
}

/** 查找与社区源码一致且尚未关联任何社区曲谱的本地谱。 */
export function findUnlinkedMyScoreBySourceHash(sourceHash: string): MyScore | null {
  if (!/^[0-9a-f]{64}$/.test(sourceHash)) return null;
  return loadMyScores().find(score => !score.community && scoreSourceHash(score.source) === sourceHash) ?? null;
}

export function serializeMyScoresBackup(scores: MyScore[] = loadMyScores()): string {
  return '// 哈哈简谱曲谱备份，可通过“导入曲谱”恢复。\n'
    + JSON.stringify({
      format: 'hh-jianpu-backup',
      version: 1,
      exportedAt: Date.now(),
      scores,
      // 升级前的每日记录与新会话分开保存，导入时分别合并，避免重复计数。
      practiceLog: loadLegacyPracticeLog(),
      practiceSessions: serializePracticeSessionsSnapshot(),
    }, null, 2) + '\n';
}

/** 导入 JSON/JSONC 单首曲谱或版本化备份；同 ID 的不同内容另存副本。 */
export function importScoreFile(text: string): { imported: number; skipped: number } {
  const parsed = parseScoreJsonc(text);
  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
    throw new Error('曲谱文件必须是 JSON/JSONC 对象');
  }
  const record = parsed as Record<string, unknown>;
  let incoming: unknown[];
  if ('format' in record || 'version' in record || 'scores' in record) {
    if (record.format !== 'hh-jianpu-backup' || record.version !== 1 || !Array.isArray(record.scores)) {
      throw new Error('不支持此备份格式或版本');
    }
    incoming = record.scores;
  } else {
    incoming = [normalizeScoreFile(record, generateId)];
  }

  const existing = readWritableScoreLibrary();
  const byId = new Map(existing.map((score) => [score.id, score]));
  const importedIds: string[] = [];
  const aliases = { ...loadScoreAliases() };
  const pendingMigrationAliases: Record<string, string> = {};
  const usedIds = new Set([
    ...byId.keys(),
    ...Object.keys(aliases),
    ...Object.values(aliases),
    ...loadKnownScoreIds(),
  ]);
  let imported = 0;
  let skipped = 0;
  for (const rawItem of incoming) {
    if (!isBackupScore(rawItem)) {
      skipped++;
      continue;
    }
    let item: MyScore = normalizeStoredScore(rawItem);
    if (isLegacyLocalScoreId(item.id)) {
      const resolved = resolveScoreAlias(item.id, aliases);
      if (resolved !== item.id) {
        item = { ...item, id: resolved };
      } else {
        const nextId = legacyLocalScoreIdCandidate(item.id, usedIds);
        if (nextId) {
          usedIds.add(nextId);
          aliases[item.id] = nextId;
          pendingMigrationAliases[item.id] = nextId;
          item = { ...item, id: nextId };
        }
      }
    }
    const current = byId.get(item.id);
    if (!current) {
      byId.set(item.id, item);
      importedIds.push(item.id);
      imported++;
    } else if (current.source === item.source && current.title === item.title) {
      if (!current.community && item.community) {
        byId.set(current.id, { ...current, community: item.community });
      }
      skipped++;
    } else {
      const { community: _importedCommunity, ...itemBase } = item;
      const duplicate: MyScore = {
        ...itemBase,
        id: generateId(new Set(byId.keys())),
        title: `${item.title}（导入副本）`,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      };
      byId.set(duplicate.id, duplicate);
      importedIds.push(duplicate.id);
      imported++;
    }
  }
  // 会话先于曲谱恢复，基线才能正确扣除已计入的会话数。
  if (record.practiceSessions !== undefined) {
    mergePracticeSessionsIntoStorage(record.practiceSessions);
  }
  // 旧版备份没有 practiceLog 字段，保持兼容。
  if (record.practiceLog !== undefined) {
    mergePracticeLogIntoStorage(record.practiceLog);
  }
  if (imported > 0) {
    const scores = Array.from(byId.values()).sort((a, b) => b.updatedAt - a.updatedAt);
    persistMyScores(scores);
  }
  for (const id of importedIds) {
    // 重新导入同一 ID 时，旧合并别名与删除记录都失效。
    removeScoreAlias(id);
    clearPracticeDeletion(id);
    const restored = byId.get(id);
    if (restored) ensurePracticeBaseline(restored);
  }
  if (Object.keys(pendingMigrationAliases).length > 0) {
    const retained = Object.fromEntries(
      Object.entries(pendingMigrationAliases).filter(([, newId]) => byId.has(newId)),
    );
    mergeScoreAliases({ ...loadScoreAliases(), ...retained });
  }
  return { imported, skipped };
}


// ============================================================
// CRUD 操作
// ============================================================

/** 写入与目录对账必须先确认谱库完整，避免覆盖可恢复的本地数据。 */
function readWritableScoreLibrary(): MyScore[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw === null) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed) || !parsed.every(isBackupScore)) throw new Error();
    return migrateLegacyScoreLibrary(
      parsed.map(normalizeStoredScore).sort((a, b) => scoreActivityAt(b) - scoreActivityAt(a)),
    );
  } catch {
    throw new Error('无法完整读取浏览器中的曲谱库，原始数据已保留，请先恢复谱库再重试。');
  }
}

/** 加载所有已保存曲谱（最新在前） */
export function loadMyScores(): MyScore[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    const parsed: unknown = raw === null ? [] : JSON.parse(raw);
    return Array.isArray(parsed)
      ? migrateLegacyScoreLibrary(
        parsed.filter(isBackupScore).map(normalizeStoredScore).sort((a, b) => scoreActivityAt(b) - scoreActivityAt(a)),
      )
      : [];
  } catch {
    return [];
  }
}

function persistMyScores(scores: MyScore[]): void {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(scores));
  notifyLocalScoresChanged();
  // 异步同步到文件系统（fire-and-forget）
  void syncToFileSystem();
}

/** 严格读取可写谱库；数据损坏时抛出错误，供云同步中止而不是误判为空库。 */
export function readScoreLibraryStrict(): MyScore[] {
  return readWritableScoreLibrary();
}

export interface RemoteCloudScoreChanges {
  readonly upserts: readonly MyScore[];
  readonly deletions: readonly string[];
}

/**
 * 批量应用云端曲谱变更与远端删除。
 *
 * 保留本机派生的练习与打开记录；远端删除同步写入本地文件夹墓碑，
 * 仅移除曲谱并保留录音文件。
 */
export function applyRemoteCloudScores(changes: RemoteCloudScoreChanges): void {
  if (changes.upserts.length === 0 && changes.deletions.length === 0) return;
  const library = readWritableScoreLibrary();
  const byId = new Map(library.map(score => [score.id, score]));
  const pendingDeletions = loadPendingDeletions();
  const nextDeletions = { ...pendingDeletions };
  const at = Date.now();
  let deletionsChanged = false;
  for (const id of changes.deletions) {
    if (!byId.has(id)) continue;
    byId.delete(id);
    deletePracticeForScore(id);
    nextDeletions[id] = { id, at, recordings: 'kept' };
    deletionsChanged = true;
  }
  for (const raw of changes.upserts) {
    const incoming = normalizeStoredScore(raw);
    const existing = byId.get(incoming.id);
    const merged: MyScore = existing
      ? normalizeStoredScore({
        ...incoming,
        ...(existing.lastOpenedAt !== undefined ? { lastOpenedAt: existing.lastOpenedAt } : {}),
        ...(existing.lastPracticedAt !== undefined ? { lastPracticedAt: existing.lastPracticedAt } : {}),
        ...(existing.practiceCount !== undefined ? { practiceCount: existing.practiceCount } : {}),
      })
      : incoming;
    byId.set(merged.id, merged);
    if (nextDeletions[merged.id]) {
      delete nextDeletions[merged.id];
      deletionsChanged = true;
    }
  }
  if (deletionsChanged) savePendingDeletions(nextDeletions);
  persistMyScores(Array.from(byId.values()).sort((a, b) => scoreActivityAt(b) - scoreActivityAt(a)));
}

// ============================================================
// 文件系统同步
// ============================================================

async function getScoresDirectory(
  handle: FileSystemDirectoryHandle,
  create: boolean
): Promise<FileSystemDirectoryHandle | null> {
  try {
    return await handle.getDirectoryHandle(SCORES_DIRECTORY_NAME, { create });
  } catch {
    return null;
  }
}

/**
 * 读取目录（旧根目录或「曲谱」目录）中的所有 .jsonc 曲谱文件。
 * 只按墓碑与合并别名排除，不再要求 ID 必须已在本环境清单里，
 * 避免另一环境写入的曲谱被隐藏。
 */
async function readScoreEntries(
  directory: FileSystemDirectoryHandle,
  deletedIds: ReadonlySet<string>,
  aliasIds: ReadonlySet<string>,
): Promise<MyScore[]> {
  const result: MyScore[] = [];
  // FileSystemDirectoryHandle 是 AsyncIterable<[string, FileSystemHandle]>
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  for await (const [, entry] of directory as any) {
    const fileEntry = entry as FileSystemHandle;
    if (fileEntry.kind !== 'file' || !fileEntry.name.endsWith('.jsonc')) continue;
    try {
      const file = await (fileEntry as FileSystemFileHandle).getFile();
      const score = parseScoreJsonc(await file.text());
      if (!isBackupScore(score) || deletedIds.has(score.id) || aliasIds.has(score.id)) continue;
      result.push(normalizeStoredScore(score));
    } catch {
      // 跳过格式错误的文件
    }
  }
  return result;
}

/** 旧版目录把曲谱放在根目录；新内容写入「曲谱」后清理同 ID 的旧副本。 */
async function removeLegacyRootCopy(
  handle: FileSystemDirectoryHandle,
  fileName: string,
  id: string
): Promise<void> {
  try {
    const file = await (await handle.getFileHandle(fileName)).getFile();
    const parsed = parseScoreJsonc(await file.text());
    if (typeof parsed === 'object' && parsed !== null && (parsed as { id?: unknown }).id === id) {
      await handle.removeEntry(fileName);
    }
  } catch {
    // 没有旧副本时忽略
  }
}

/**
 * 按稳定 ID 串行备份曲谱，只重写内容变化的文件，并维护共享清单。
 *
 * 清单按“读—合并—写”处理：只执行清单或本地待同步记录中的明确删除，
 * 另一个环境写入、但本环境还没扫描到的曲谱文件不会被删。
 */
async function syncToFileSystem(): Promise<void> {
  const queuedHandle = getActiveDirectoryHandle().then(handle => ({ handle }), error => ({ error }));
  filesystemSyncQueue = filesystemSyncQueue.then(async () => {
   try {
    const queued = await queuedHandle;
    if ('error' in queued) throw queued.error;
    const handle = queued.handle;
    const activeHandle = await getActiveDirectoryHandle();
    if (activeHandle !== handle && (!activeHandle || !handle || !await handle.isSameEntry?.(activeHandle))) return;
    setFilesystemSyncState({ ...filesystemSyncState, status: 'saving', error: null, permissionDenied: false });
    if (!handle) {
      const location = await getStorageLocation();
      if (location.type === 'fileSystem') throw new DirectoryPermissionError();
      lastFilesystemSyncError = null;
      setFilesystemSyncState({ status: 'idle', error: null, lastSavedAt: filesystemSyncState.lastSavedAt, permissionDenied: false });
      return;
    }

    const scores = readWritableScoreLibrary();
    const diskManifest = await readManifest(handle, true);
    const aliases = mergeScoreAliases(diskManifest.mergedInto);
    markScoreAliasesHydrated();

    const deletions = new Map<string, ManifestDeletion>(
      diskManifest.deleted.map(deletion => [deletion.id, deletion]),
    );
    const pending = loadPendingDeletions();
    const currentIds = new Set(scores.map(score => score.id));
    for (const deletion of Object.values(pending)) {
      if (currentIds.has(deletion.id)) continue;
      const previous = deletions.get(deletion.id);
      if (!previous || deletion.at >= previous.at) deletions.set(deletion.id, deletion);
    }

    // 同一 ID 被重新编辑或重新导入后，旧墓碑失效。
    for (const [id, deletion] of deletions) {
      if (!currentIds.has(id)) continue;
      const score = scores.find(item => item.id === id);
      if (score && scoreActivityAt(score) > deletion.at) {
        deletions.delete(id);
        delete pending[id];
      }
    }
    savePendingDeletions(pending);

    // 仍是本地当前曲谱、但已被另一环境墓碑删除的记录不再写回目录。
    const tombstonedIds = new Set([...deletions.keys()].filter(id => currentIds.has(id)));
    const activeScores = scores.filter(score => !tombstonedIds.has(score.id));
    const activeIds = new Set(activeScores.map(score => score.id));

    const scoresDirectory = await handle.getDirectoryHandle(SCORES_DIRECTORY_NAME, { create: true });
    for (const score of activeScores) {
      const fileName = safeFileName(score.id);
      const fileHandle = await scoresDirectory.getFileHandle(fileName, { create: true });
      const content = JSON.stringify(score, null, 2);
      const fullContent = `// 请在 http://hh-jianpu.jinyu.cool/ 中导入使用\n\n${content}`;

      if (await (await fileHandle.getFile()).text() !== fullContent) {
        const writable = await fileHandle.createWritable();
        await writable.write(fullContent);
        await writable.close();
      }
      await removeLegacyRootCopy(handle, fileName, score.id);
    }

    // 只执行明确记录的删除（deleteMyScore 写入的墓碑或另一环境已落盘的墓碑），
    // 不从“ID 不在 localStorage”推断删除，避免读取失败时清空目录。
    const known = loadKnownScoreIds();
    const deletedIds = new Set<string>([...diskManifest.deletedIds, ...deletions.keys()]);
    for (const id of activeIds) deletedIds.delete(id);
    const scoreIds = new Set<string>([...diskManifest.scoreIds, ...activeIds, ...known]);
    for (const id of deletedIds) scoreIds.delete(id);

    const manifest = mergeManifests(diskManifest, {
      version: 2,
      scoreIds: [...scoreIds],
      deletedIds: [...deletedIds],
      deleted: [...deletions.values()],
      mergedInto: aliases,
    });
    await writeManifest(handle, manifest);

    for (const deletion of deletions.values()) {
      if (activeIds.has(deletion.id)) continue;
      await scoresDirectory.removeEntry(safeFileName(deletion.id)).catch(() => undefined);
      // 旧版根目录副本也一并清理；失败时由清单墓碑兜底。
      await handle.removeEntry(safeFileName(deletion.id)).catch(() => undefined);
    }

    saveKnownScoreIds(new Set([...known, ...currentIds, ...manifest.scoreIds]));
    // 仅移除本次已处理的记录，保留写盘期间新增的删除。
    const remaining = loadPendingDeletions();
    for (const [id, deletion] of Object.entries(pending)) {
      if (remaining[id]?.at === deletion.at && remaining[id]?.recordings === deletion.recordings) {
        delete remaining[id];
      }
    }
    savePendingDeletions(remaining);
    lastFilesystemSyncError = null;
    setFilesystemSyncState({ status: 'saved', error: null, lastSavedAt: Date.now(), permissionDenied: false });
   } catch (error) {
    lastFilesystemSyncError = error instanceof Error ? error.message : '本地文件夹备份写入失败';
    setFilesystemSyncState({
      status: 'error',
      error: lastFilesystemSyncError,
      lastSavedAt: filesystemSyncState.lastSavedAt,
      permissionDenied: error instanceof DirectoryPermissionError,
    });
   }
  });
  await filesystemSyncQueue;
}

/**
 * 将当前 localStorage 中的曲谱迁移（导出）到文件系统目录
 * 通常在用户完成目录选择后调用
 */
export async function migrateScoresToFileSystem(): Promise<void> {
  await scanScoresFromFileSystem();
}

/** 创建新曲谱，返回新建条目 */
export function createMyScore(source: string, title: string): MyScore {
  const scores = readWritableScoreLibrary();
  const now = Date.now();
  const score: MyScore = {
    id: generateId(new Set(scores.map(item => item.id))),
    title: title || '未命名曲谱',
    source,
    createdAt: now,
    updatedAt: now,
  };
  scores.unshift(score);
  persistMyScores(scores);
  return score;
}

/** 把旧 ID（已合并）解析为当前 canonical ID。 */
export function resolveScoreId(id: string): string {
  return resolveScoreAlias(id);
}

/** 更新已有曲谱内容或标题，返回更新后条目；不存在则返回 null */
export function updateMyScore(
  id: string,
  updates: Partial<Pick<MyScore, 'source' | 'title'>>
): MyScore | null {
  const resolved = resolveScoreId(id);
  const scores = readWritableScoreLibrary();
  const index = scores.findIndex((s) => s.id === resolved || s.id === id);
  if (index === -1) return null;
  scores[index] = { ...scores[index], ...updates, updatedAt: Date.now() };
  persistMyScores(scores);
  return scores[index];
}

function mutateMyScore(id: string, mutate: (score: MyScore) => MyScore | null): MyScore | null {
  const resolved = resolveScoreId(id);
  const scores = readWritableScoreLibrary();
  const index = scores.findIndex(score => score.id === resolved || score.id === id);
  if (index === -1) return null;
  const next = mutate(scores[index]);
  if (!next) return null;
  scores[index] = next;
  persistMyScores(scores);
  return next;
}

/** 写入或移除本地曲谱的社区关联。 */
export function setScoreCommunityLink(id: string, link: ScoreCommunityLink | null): MyScore | null {
  const normalized = link ? normalizeScoreCommunityLink(link) ?? null : null;
  return mutateMyScore(id, (score) => {
    if (!normalized) {
      const { community: _removed, ...rest } = score;
      return { ...rest, updatedAt: Date.now() };
    }
    return { ...score, community: normalized };
  });
}

/**
 * 订阅副本自动更新：仅当仍为 subscriber 且本地源码未被改动时原子替换标题与谱文，
 * 保留本地曲谱 ID、创建时间、练习统计与关联父级信息。
 */
export function applyCommunityUpdate(
  id: string,
  update: {
    readonly title: string;
    readonly source: string;
    readonly version: number;
    readonly sourceHash: string;
    readonly shortId?: string;
    readonly tags?: readonly string[];
    readonly parent?: CommunityScoreParentLink;
  },
): MyScore | null {
  return mutateMyScore(id, (score) => {
    const link = score.community;
    if (!link || link.role !== 'subscriber') return null;
    if (scoreSourceHash(score.source) !== link.sourceHash) return null;
    const nextLink = normalizeScoreCommunityLink({
      ...link,
      ...(update.shortId ? { shortId: update.shortId } : {}),
      version: update.version,
      sourceHash: update.sourceHash,
      syncedTitle: update.title,
      ...(update.tags ? { syncedTags: update.tags } : {}),
      ...(update.parent ? { parent: update.parent } : {}),
    });
    if (!nextLink) return null;
    return {
      ...score,
      title: update.title,
      source: update.source,
      updatedAt: Date.now(),
      community: nextLink,
    };
  });
}

/** 确认修改订阅副本：原地转为 fork，不再自动跟随社区更新，保留来源信息。 */
export function forkCommunityScore(id: string): MyScore | null {
  return mutateMyScore(id, (score) => {
    const link = score.community;
    if (!link || link.role !== 'subscriber') return null;
    return { ...score, community: { ...link, role: 'fork' } };
  });
}

/**
 * 保存实验室预览中的曲谱修改：浏览器谱库已有同 ID 时直接更新；
 * 仅来自目录预览、尚未缓存到浏览器时按原 ID 补写，再走既有文件夹同步。
 */
export function savePreviewScore(
  score: MyScore,
  updates: Partial<Pick<MyScore, 'source' | 'title'>>
): MyScore {
  const resolved = resolveScoreId(score.id);
  const scores = readWritableScoreLibrary();
  const index = scores.findIndex((item) => item.id === resolved || item.id === score.id);
  const base = index === -1 ? normalizeStoredScore(score) : scores[index];
  const saved: MyScore = { ...base, ...updates, updatedAt: Date.now() };
  if (index === -1) scores.unshift(saved);
  else scores[index] = saved;
  persistMyScores(scores);
  return saved;
}

/** 记录一次打开；只更新 lastOpenedAt，不改变曲谱“更新于”。 */
export function markScoreOpened(id: string, openedAt = Date.now()): MyScore | null {
  const resolved = resolveScoreId(id);
  const scores = readWritableScoreLibrary();
  const index = scores.findIndex((score) => score.id === resolved || score.id === id);
  if (index === -1) return null;
  const current = scores[index];
  const lastOpenedAt = Math.max(current.lastOpenedAt ?? 0, openedAt);
  if (current.lastOpenedAt === lastOpenedAt) return current;
  scores[index] = { ...current, lastOpenedAt };
  persistMyScores(scores);
  return scores[index];
}

export interface RecordedScorePractice {
  readonly score: MyScore;
  readonly sessionId: string;
}

/** 记录一次练习并返回新会话 ID，供后续补写实际练习时长。 */
export function recordScorePracticeSession(
  id: string,
  practicedAt = Date.now(),
  communityScoreId?: string,
): RecordedScorePractice | null {
  const resolved = resolveScoreId(id);
  const scores = readWritableScoreLibrary();
  const index = scores.findIndex((score) => score.id === resolved || score.id === id);
  if (index === -1) return null;
  const current = scores[index];
  clearPracticeDeletion(current.id);
  ensurePracticeBaseline(current);
  const recorded = recordPracticeSessionWithId(current.id, practicedAt, communityScoreId);
  const derived = getDerivedPractice(current.id);
  scores[index] = {
    ...current,
    practiceCount: derived.practiceCount,
    lastPracticedAt: Math.max(derived.lastPracticedAt, practicedAt),
  };
  persistMyScores(scores);
  return { score: scores[index], sessionId: recorded.sessionId };
}

/** 记录一次练习；只更新练习信息，不改变曲谱“更新于”。 */
export function recordScorePractice(id: string, practicedAt = Date.now()): MyScore | null {
  return recordScorePracticeSession(id, practicedAt)?.score ?? null;
}

/**
 * 删除曲谱：写入共享删除墓碑，并清除它的练习会话。
 * 录音由调用方按 `deleteRecordings` 决定是否删除。
 */
export function deleteMyScore(id: string, options?: { readonly deleteRecordings?: boolean }): void {
  const library = readWritableScoreLibrary();
  const canonical = resolveScoreId(id);
  const ids = collectScoreIds(canonical);
  const previousDeletions = loadPendingDeletions();
  const deletions = { ...previousDeletions };
  const at = Date.now();
  const recordings = options?.deleteRecordings === false ? 'kept' : 'deleted';
  for (const target of ids) deletions[target] = { id: target, at, recordings };
  savePendingDeletions(deletions, true);

  try {
    persistMyScores(library.filter(score => !ids.includes(score.id)));
  } catch (error) {
    savePendingDeletions(previousDeletions);
    throw error;
  }
  deletePracticeForScore(canonical);
}

/** 根据 ID 查找曲谱；旧 ID 会解析到合并后的 canonical。 */
export function findMyScore(id: string): MyScore | null {
  const resolved = resolveScoreId(id);
  const scores = loadMyScores();
  return scores.find((s) => s.id === resolved) ?? scores.find((s) => s.id === id) ?? null;
}

async function readManagedDirectoryScores(handle: FileSystemDirectoryHandle): Promise<MyScore[]> {
  const manifest = await readManifest(handle);
  const aliases = mergeScoreAliases(manifest.mergedInto);
  markScoreAliasesHydrated();
  const deletedIds = new Set(manifest.deletedIds);
  const aliasIds = new Set(Object.keys(aliases));

  // 兼容旧版根目录曲谱，同时读取新版「曲谱」目录；同 ID 以最近编辑/练习时间较新者为准。
  const scoresDirectory = await getScoresDirectory(handle, false);
  const candidates = [
    ...await readScoreEntries(handle, deletedIds, aliasIds),
    ...(scoresDirectory ? await readScoreEntries(scoresDirectory, deletedIds, aliasIds) : []),
  ];
  const scannedById = new Map<string, MyScore>();
  for (const candidate of candidates) {
    const previous = scannedById.get(candidate.id);
    if (!previous) {
      scannedById.set(candidate.id, candidate);
    } else if (candidate.source === previous.source && candidate.title === previous.title) {
      scannedById.set(candidate.id, mergeSameScore(previous, candidate));
    } else if (scoreActivityAt(candidate) > scoreActivityAt(previous)) {
      scannedById.set(candidate.id, candidate);
    }
  }
  return [...scannedById.values()];
}

/** 内容一致的同一首曲谱合并时，保留较新的活动信息与最大的最近打开时间。 */
function mergeSameScore(base: MyScore, incoming: MyScore): MyScore {
  const chosen = scoreActivityAt(incoming) > scoreActivityAt(base) ? incoming : base;
  const lastOpenedAt = Math.max(base.lastOpenedAt ?? 0, incoming.lastOpenedAt ?? 0);
  const community = chosen.community ?? base.community ?? incoming.community;
  return {
    ...chosen,
    ...(lastOpenedAt > 0 ? { lastOpenedAt } : {}),
    ...(community ? { community } : {}),
  };
}

/** 给实验预览读取已有曲谱，不改本地缓存、目录内容或存储设置。 */
export async function loadMyScoresForPreview(): Promise<{ scores: MyScore[]; directoryError: string | null }> {
  try {
    if ((await getStorageLocation()).type !== 'fileSystem') return { scores: loadMyScores(), directoryError: null };
    const handle = await getActiveDirectoryHandle();
    if (!handle) throw new DirectoryPermissionError();

    const entries = await readManagedDirectoryScores(handle);
    const byId = new Map(loadMyScores().map(score => [score.id, score]));
    for (const entry of entries) {
      const local = byId.get(entry.id);
      if (!local) {
        byId.set(entry.id, entry);
      } else if (entry.source === local.source && entry.title === local.title) {
        byId.set(entry.id, mergeSameScore(local, entry));
      } else if (entry.updatedAt > local.updatedAt) {
        byId.set(entry.id, entry);
      }
    }
    return { scores: [...byId.values()].sort((a, b) => scoreActivityAt(b) - scoreActivityAt(a)), directoryError: null };
  } catch (error) {
    const directoryError = error instanceof DirectoryPermissionError
      ? '本地曲谱目录暂不可读，请在「我的谱子」检查存储授权。'
      : '无法读取本地曲谱目录，仍可使用缓存或内置曲库。';
    return { scores: loadMyScores(), directoryError };
  }
}

type PracticeSeed = Partial<Pick<MyScore, 'practiceCount' | 'lastPracticedAt'>>;

/** 归并前按“曲名 + 谱文”收集各副本的练习次数，首次迁移取较大值。 */
function collectPracticeSeeds(scores: readonly MyScore[]): Map<string, PracticeSeed> {
  const seeds = new Map<string, PracticeSeed>();
  for (const score of scores) {
    const key = scoreIdentityKey(score);
    const previous = seeds.get(key);
    seeds.set(key, {
      practiceCount: Math.max(previous?.practiceCount ?? 0, score.practiceCount ?? 0),
      lastPracticedAt: Math.max(previous?.lastPracticedAt ?? 0, score.lastPracticedAt ?? 0),
    });
  }
  return seeds;
}

/** 用共享练习会话刷新累计次数与最近练习时间。 */
function applyPracticeCounts(scores: readonly MyScore[], seeds: ReadonlyMap<string, PracticeSeed>): MyScore[] {
  const counts = reconcilePracticeCounts(scores.map(score => {
    const seed = seeds.get(scoreIdentityKey(score));
    return {
      id: score.id,
      practiceCount: Math.max(score.practiceCount ?? 0, seed?.practiceCount ?? 0),
      lastPracticedAt: Math.max(score.lastPracticedAt ?? 0, seed?.lastPracticedAt ?? 0),
    };
  }));
  return scores.map(score => {
    const derived = counts.get(score.id);
    return {
      ...score,
      ...(derived?.practiceCount ? { practiceCount: derived.practiceCount } : {}),
      ...(derived?.lastPracticedAt ? { lastPracticedAt: derived.lastPracticedAt } : {}),
    };
  });
}

/** 应用另一环境写入的删除墓碑：删除本地曲谱，按墓碑处理录音与练习记录。 */
function applyManifestDeletions(
  scores: readonly MyScore[],
  manifest: StorageManifest,
): MyScore[] {
  let remaining = [...scores];
  for (const deletion of manifest.deleted) {
    const ids = new Set(collectScoreIds(deletion.id));
    const victims = remaining.filter(score => ids.has(score.id) && scoreActivityAt(score) <= deletion.at);
    if (victims.length === 0) continue;
    for (const victim of victims) {
      deletePracticeForScore(victim.id);
      if (deletion.recordings === 'deleted') void deleteRecordingsForScore(victim.id).catch(() => undefined);
    }
    remaining = remaining.filter(score => !victims.includes(score));
  }
  return remaining;
}

/** 同 ID 合并：内容不同时保留较新版本，另一份另存冲突副本。 */
function mergeScannedScores(
  existing: readonly MyScore[],
  scanned: readonly MyScore[],
): { scores: MyScore[]; conflictCopies: number } {
  const mergeMap = new Map<string, MyScore>(existing.map(score => [score.id, score]));
  let conflictCopies = 0;
  for (const s of scanned) {
    const ex = mergeMap.get(s.id);
    if (!ex) {
      mergeMap.set(s.id, s);
    } else if (ex.source !== s.source || ex.title !== s.title) {
      // 两端内容冲突时保留较新的版本为原 ID，并把另一份作为独立曲谱保存，避免静默丢稿。
      const stale = s.updatedAt > ex.updatedAt ? ex : s;
      const current = s.updatedAt > ex.updatedAt ? s : ex;
      if ([...mergeMap.values()].some((copy) => copy.id !== s.id && copy.source === stale.source && (copy.title === stale.title || copy.title === `${stale.title}（冲突副本）`))) {
        mergeMap.set(s.id, current);
        continue;
      }
      const now = Date.now();
      const { community: _staleCommunity, ...staleBase } = stale;
      const conflictCopy: MyScore = {
        ...staleBase,
        id: generateId(new Set(mergeMap.keys())),
        title: `${stale.title}（冲突副本）`,
        createdAt: now,
        updatedAt: now,
      };
      mergeMap.set(s.id, current);
      mergeMap.set(conflictCopy.id, conflictCopy);
      conflictCopies++;
    } else {
      mergeMap.set(s.id, mergeSameScore(ex, s));
    }
  }
  return { scores: [...mergeMap.values()], conflictCopies };
}

/** 同名同谱文合并后，把被合并副本上的社区关联迁移到保留的 canonical 曲谱。 */
function restoreCommunityLinks(
  kept: readonly MyScore[],
  original: readonly MyScore[],
  aliases: Readonly<Record<string, string>>,
): MyScore[] {
  const linksByCanonical = new Map<string, ScoreCommunityLink>();
  for (const score of original) {
    if (!score.community) continue;
    const canonical = aliases[score.id] ?? score.id;
    const existing = linksByCanonical.get(canonical);
    if (!existing || score.community.version > existing.version) {
      linksByCanonical.set(canonical, score.community);
    }
  }
  return kept.map((score) => {
    if (score.community) return score;
    const community = linksByCanonical.get(score.id);
    return community ? { ...score, community } : score;
  });
}

/**
 * 只在本地合并同名同谱文的曲谱（浏览器模式、导入后、启动对账使用）。
 * 没有目录可写时只改 localStorage。
 */
export function reconcileLocalScores(): MyScore[] {
  let scores: MyScore[];
  try {
    scores = readWritableScoreLibrary();
  } catch {
    return loadMyScores();
  }
  const cluster = clusterScores(scores, loadScoreAliases());
  if (cluster.removedIds.length > 0) {
    mergeScoreAliases(cluster.aliases);
    consolidatePracticeBaselines(cluster.aliases);
  }
  const seeds = collectPracticeSeeds(scores);
  const next = applyPracticeCounts(restoreCommunityLinks(cluster.kept, scores, cluster.aliases), seeds)
    .sort((a, b) => scoreActivityAt(b) - scoreActivityAt(a));
  if (cluster.removedIds.length > 0 || JSON.stringify(next) !== JSON.stringify(scores)) {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    notifyLocalScoresChanged();
    void syncToFileSystem();
  }
  return next;
}

let reconcilePromise: Promise<void> | null = null;
let startupReconciled = false;

async function runScoresReconcile(): Promise<void> {
  const location = await getStorageLocation().catch(() => ({ type: 'localStorage' as const }));
  if (location.type === 'fileSystem') {
    const handle = await getActiveDirectoryHandle().catch(() => null);
    if (handle) {
      await scanScoresFromFileSystem();
      return;
    }
  }
  reconcileLocalScores();
}

/**
 * 曲谱与别名对齐：有可用目录时扫描目录，否则只做本地合并。
 * 打开录音入口或启动对账时调用，保证不必先访问「我的谱子」。
 * 同一会话只跑一次，并发调用共享同一个 Promise。
 */
export function ensureScoresReconciled(): Promise<void> {
  if (!reconcilePromise) reconcilePromise = runScoresReconcile();
  return reconcilePromise;
}

/** 启动后的静默对账：应用另一环境的删除、合并重复曲谱、同步共享练习会话。 */
export async function reconcileStorageOnStartup(): Promise<void> {
  if (startupReconciled) return;
  startupReconciled = true;
  await ensureScoresReconciled();
  const location = await getStorageLocation().catch(() => null);
  if (location?.type !== 'fileSystem') return;
  const handle = await getActiveDirectoryHandle().catch(() => null);
  if (!handle) return;
  await scanPracticeLogFromFileSystem().catch(() => undefined);
}

/**
 * 从已选的文件系统目录扫描所有 .jsonc 文件，合并到 localStorage 并返回合并后的列表
 * 文件内容格式与 syncToFileSystem 写入的格式一致
 * 若目录不可用（无权限/未选择），退化为返回 localStorage 中的数据
 */
export async function scanScoresFromFileSystem(): Promise<FilesystemScanResult> {
  await filesystemSyncQueue;
  try {
    const handle = await getActiveDirectoryHandle();
    if (!handle) {
      if ((await getStorageLocation()).type === 'fileSystem') throw new DirectoryPermissionError();
      return { scores: loadMyScores(), conflictCopies: 0 };
    }

    const manifest = await readManifest(handle, true);
    const aliases = mergeScoreAliases(manifest.mergedInto);
    markScoreAliasesHydrated();

    const scanned = await readManagedDirectoryScores(handle);
    const activeHandle = await getActiveDirectoryHandle();
    if (!activeHandle || (activeHandle !== handle && !await handle.isSameEntry?.(activeHandle))) {
      throw new Error('存储目录已变更，请对当前目录重试。');
    }
    const localScores = readWritableScoreLibrary();
    const localIds = new Set(localScores.map(score => score.id));
    const pendingDeletions = loadPendingDeletions();
    const survivingDirectoryScores = scanned.filter(score => {
      const deletion = pendingDeletions[score.id];
      return !deletion || localIds.has(score.id) || scoreActivityAt(score) > deletion.at;
    });

    // 先应用另一环境的删除墓碑，再按 ID 合并，最后把同名同谱文收敛成一条。
    const surviving = applyManifestDeletions(localScores, manifest);
    const mergedResult = mergeScannedScores(surviving, survivingDirectoryScores);
    const cluster = clusterScores(mergedResult.scores, aliases);
    mergeScoreAliases(cluster.aliases);
    if (cluster.removedIds.length > 0) consolidatePracticeBaselines(cluster.aliases);
    const migratedKept = migrateLegacyScoreLibrary(cluster.kept);

    const seeds = collectPracticeSeeds(mergedResult.scores);
    const linkedKept = restoreCommunityLinks(migratedKept, mergedResult.scores, cluster.aliases);
    const merged = applyPracticeCounts(linkedKept, seeds)
      .sort((a, b) => scoreActivityAt(b) - scoreActivityAt(a));

    saveKnownScoreIds(new Set([
      ...loadKnownScoreIds(),
      ...merged.map(score => score.id),
      ...scanned.map(score => score.id),
    ]));
    localStorage.setItem(STORAGE_KEY, JSON.stringify(merged));
    notifyLocalScoresChanged();
    // 扫描到旧标题命名文件时，保留原文件作为恢复副本，并补写稳定 ID 文件与 manifest。
    // 后续扫描会按 ID 合并，不会重复创建曲谱。
    await syncToFileSystem();
    return { scores: merged, conflictCopies: mergedResult.conflictCopies };
  } catch (error) {
    lastFilesystemSyncError = error instanceof Error ? error.message : '目录恢复失败，请重试或下载备份';
    setFilesystemSyncState({
      ...filesystemSyncState,
      status: 'error',
      error: lastFilesystemSyncError,
      permissionDenied: error instanceof DirectoryPermissionError,
    });
    return { scores: loadMyScores(), conflictCopies: 0 };
  }
}

/** 清除所有已保存曲谱与同步元数据（不可恢复，供"放弃存储"功能使用） */
export function clearAllScores(): void {
  try {
    localStorage.removeItem(STORAGE_KEY);
    localStorage.removeItem(KNOWN_IDS_KEY);
    localStorage.removeItem(DELETIONS_KEY);
  } catch {
    // 忽略
  }
  clearScoreAliases();
  notifyLocalScoresChanged();
}
