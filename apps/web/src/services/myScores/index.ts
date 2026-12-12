/**
 * 我的谱子 - 存储服务
 *
 * 主存储：localStorage（同步，始终可用）
 * 副存储：本地文件系统（通过 File System Access API，用户选择目录后启用）
 *
 * 策略：所有读写优先走 localStorage 保证速度与兼容性；
 *       若用户已选择本地目录，每次写入后异步同步一份 JSON 文件到该目录。
 */

import { parse as parseJsonc, printParseErrorCode } from 'jsonc-parser';
import type { ParseError } from 'jsonc-parser';
import {
  getActiveDirectoryHandle,
  getSavedDirectoryHandle,
  getStorageLocation,
  requestDirectoryPermission,
} from '../storageLocation';
import { loadPracticeLog, mergePracticeLogIntoStorage, recordPracticeDay } from '../practiceLog';
import { MANIFEST_FILE_NAME, SCORES_DIRECTORY_NAME } from '../storageLayout';

const STORAGE_KEY = 'hh-jianpu-my-scores';

// 稳定 ID 的可逆文件名编码；备份导入仅接受字母、数字、下划线与短横线。
function safeFileName(id: string): string {
  return `${encodeURIComponent(id).replace(/\./g, '%2E')}.jsonc`;
}

const MANIFEST_FILE = MANIFEST_FILE_NAME;
/** 行内动作按钮的文字；提示文案与按钮共用，避免两处不一致。 */
export const REAUTHORIZE_LABEL = '重新授权';
/** 目录未授权时的统一提示；界面把“重新授权”渲染成可直接点击的按钮。 */
const DIRECTORY_PERMISSION_HINT = `所选目录需要授权，请点${REAUTHORIZE_LABEL}，或到「我的谱子 → 更改存储位置」重新选择该目录`;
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
  filesystemSyncListeners.forEach((listener) => listener(state));
}

export function getFilesystemSyncState(): FilesystemSyncState {
  return filesystemSyncState;
}

export function subscribeFilesystemSync(listener: (state: FilesystemSyncState) => void): () => void {
  filesystemSyncListeners.add(listener);
  return () => filesystemSyncListeners.delete(listener);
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
  await syncToFileSystem(loadMyScores());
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
  await syncToFileSystem(loadMyScores());
  return filesystemSyncState.status === 'saved';
}

export function getFilesystemSyncError(): string | null {
  return lastFilesystemSyncError;
}

// ============================================================
// 数据结构
// ============================================================

export interface MyScore {
  readonly id: string;
  title: string;
  source: string;
  createdAt: number;
  updatedAt: number;
  /** 最近一次练习时间；与 updatedAt 分开，练习不改变“更新于”。 */
  lastPracticedAt?: number;
  /** 累计练习遍数（播放或录音，一次播放会话计一遍）。 */
  practiceCount?: number;
}

/** 列表排序和“最新时间”展示都取编辑与练习中较晚的那个。 */
export function scoreActivityAt(score: MyScore): number {
  const practicedAt = typeof score.lastPracticedAt === 'number' && Number.isFinite(score.lastPracticedAt)
    ? score.lastPracticedAt : 0;
  return Math.max(score.updatedAt, practicedAt);
}

function normalizeStoredScore(score: MyScore): MyScore {
  const lastPracticedAt = typeof score.lastPracticedAt === 'number'
    && Number.isFinite(score.lastPracticedAt) && score.lastPracticedAt > 0 ? score.lastPracticedAt : undefined;
  const practiceCount = typeof score.practiceCount === 'number'
    && Number.isFinite(score.practiceCount) && score.practiceCount > 0 ? Math.floor(score.practiceCount) : undefined;
  return {
    id: score.id,
    title: score.title,
    source: score.source,
    createdAt: score.createdAt,
    updatedAt: score.updatedAt,
    ...(lastPracticedAt !== undefined ? { lastPracticedAt } : {}),
    ...(practiceCount !== undefined ? { practiceCount } : {}),
  };
}

export interface FilesystemScanResult {
  readonly scores: MyScore[];
  /** 同一曲谱 ID 在浏览器与目录中的内容不同时，保留下来的副本数量。 */
  readonly conflictCopies: number;
}

// ============================================================
// 工具函数
// ============================================================

function generateId(): string {
  return `score-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

/** 统一换行符，避免 Windows/Unix 换行差异把同一首谱判成不同。 */
export function normalizeScoreSource(source: string): string {
  return source.replace(/\r\n?/g, '\n');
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

export function serializeMyScoresBackup(scores: MyScore[] = loadMyScores()): string {
  return '// 哈哈简谱曲谱备份，可通过“导入曲谱”恢复。\n'
    + JSON.stringify({
      format: 'hh-jianpu-backup',
      version: 1,
      exportedAt: Date.now(),
      scores,
      practiceLog: loadPracticeLog(),
    }, null, 2) + '\n';
}

/** 下载单首曲谱，字段与公共曲谱库保持一致，时间戳用于往返恢复。 */
export function serializeScoreFile(score: MyScore): string {
  return '// 哈哈简谱曲谱，每个 source 字符串对应一行谱文。\n' + JSON.stringify({
    id: score.id,
    name: score.title,
    source: score.source.split('\n'),
    createdAt: score.createdAt,
    updatedAt: score.updatedAt,
    ...(score.lastPracticedAt !== undefined ? { lastPracticedAt: score.lastPracticedAt } : {}),
    ...(score.practiceCount !== undefined ? { practiceCount: score.practiceCount } : {}),
  }, null, 2) + '\n';
}

function parseScoreJsonc(text: string): unknown {
  const errors: ParseError[] = [];
  const value: unknown = parseJsonc(text, errors, { allowTrailingComma: true });
  if (errors.length) throw new Error(`曲谱 JSON/JSONC 格式错误：${printParseErrorCode(errors[0].error)}（位置 ${errors[0].offset}）`);
  return value;
}

function normalizeScoreFile(value: Record<string, unknown>): MyScore {
  const source = typeof value.source === 'string' ? value.source
    : Array.isArray(value.source) && value.source.every((line): line is string => typeof line === 'string')
      ? value.source.join('\n') : undefined;
  const title = value.name ?? value.title;
  if (source === undefined || typeof title !== 'string' || !title.trim()) {
    throw new Error('曲谱文件需要非空的 name（或 title），以及 source（谱文字符串或逐行数组）');
  }
  const lastPracticedAt = typeof value.lastPracticedAt === 'number' && Number.isFinite(value.lastPracticedAt) && value.lastPracticedAt > 0
    ? value.lastPracticedAt : undefined;
  const practiceCount = typeof value.practiceCount === 'number' && Number.isFinite(value.practiceCount) && value.practiceCount > 0
    ? Math.floor(value.practiceCount) : undefined;
  const score = {
    id: value.id ?? generateId(), title, source,
    createdAt: value.createdAt ?? Date.now(), updatedAt: value.updatedAt ?? Date.now(),
    ...(lastPracticedAt !== undefined ? { lastPracticedAt } : {}),
    ...(practiceCount !== undefined ? { practiceCount } : {}),
  };
  if (!isBackupScore(score)) throw new Error('曲谱 ID 或时间戳格式不正确');
  return score;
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
    incoming = [normalizeScoreFile(record)];
  }

  const existing = loadMyScores();
  const byId = new Map(existing.map((score) => [score.id, score]));
  let imported = 0;
  let skipped = 0;
  for (const item of incoming) {
    if (!isBackupScore(item)) {
      skipped++;
      continue;
    }
    const current = byId.get(item.id);
    if (!current) {
      byId.set(item.id, item);
      imported++;
    } else if (current.source === item.source && current.title === item.title) {
      skipped++;
    } else {
      const duplicate: MyScore = {
        ...item,
        id: generateId(),
        title: `${item.title}（导入副本）`,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      };
      byId.set(duplicate.id, duplicate);
      imported++;
    }
  }
  if (imported > 0) {
    persistMyScores(Array.from(byId.values()).sort((a, b) => b.updatedAt - a.updatedAt));
  }
  // 旧版备份没有 practiceLog 字段，保持兼容。
  if (record.practiceLog !== undefined) {
    mergePracticeLogIntoStorage(record.practiceLog);
  }
  return { imported, skipped };
}

function isBackupScore(value: unknown): value is MyScore {
  if (typeof value !== 'object' || value === null) return false;
  const score = value as Partial<MyScore>;
  return typeof score.id === 'string' && /^[A-Za-z0-9_-]+$/.test(score.id) &&
    typeof score.title === 'string' && typeof score.source === 'string' &&
    typeof score.createdAt === 'number' && Number.isFinite(score.createdAt) &&
    typeof score.updatedAt === 'number' && Number.isFinite(score.updatedAt);
}

// ============================================================
// CRUD 操作
// ============================================================

/** 加载所有已保存曲谱（最新在前） */
export function loadMyScores(): MyScore[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed)
      ? parsed.filter(isBackupScore).map(normalizeStoredScore).sort((a, b) => scoreActivityAt(b) - scoreActivityAt(a))
      : [];
  } catch {
    return [];
  }
}

function persistMyScores(scores: MyScore[]): void {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(scores));
  // 异步同步到文件系统（fire-and-forget）
  void syncToFileSystem(scores);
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

/** 读取目录（旧根目录或「曲谱」目录）中的所有 .jsonc 曲谱文件。 */
async function readScoreEntries(
  directory: FileSystemDirectoryHandle,
  managedIds: Set<string> | null,
  deletedIds: Set<string>
): Promise<MyScore[]> {
  const result: MyScore[] = [];
  // FileSystemDirectoryHandle 是 AsyncIterable<[string, FileSystemHandle]>
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  for await (const [, entry] of directory as any) {
    const fileEntry = entry as FileSystemHandle;
    if (fileEntry.kind !== 'file' || !fileEntry.name.endsWith('.jsonc')) continue;
    const managedId = fileEntry.name.match(/^(score-[\w-]+)\.jsonc$/)?.[1];
    if (managedId && managedIds && (!managedIds.has(managedId) || deletedIds.has(managedId))) continue;
    try {
      const file = await (fileEntry as FileSystemFileHandle).getFile();
      const score = parseScoreJsonc(await file.text());
      if (isBackupScore(score) && !deletedIds.has(score.id)) result.push(score);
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
 * 按稳定 ID 串行备份曲谱，只重写内容变化的文件，并维护删除墓碑。
 */
async function syncToFileSystem(scores: MyScore[]): Promise<void> {
  scores = scores.map((score) => ({ ...score }));
  filesystemSyncQueue = filesystemSyncQueue.then(async () => {
   setFilesystemSyncState({ ...filesystemSyncState, status: 'saving', error: null, permissionDenied: false });
   try {
    const handle = await getActiveDirectoryHandle();
    if (!handle) {
      const location = await getStorageLocation();
      if (location.type === 'fileSystem') throw new DirectoryPermissionError();
      lastFilesystemSyncError = null;
      setFilesystemSyncState({ status: 'idle', error: null, lastSavedAt: filesystemSyncState.lastSavedAt, permissionDenied: false });
      return;
    }
    let previousIds: string[] = [];
    let previousDeletedIds: string[] = [];
    try {
      const manifestFile = await (await handle.getFileHandle(MANIFEST_FILE)).getFile();
      const manifest = JSON.parse(await manifestFile.text()) as { scoreIds?: unknown; deletedIds?: unknown };
      if (Array.isArray(manifest.scoreIds)) {
        previousIds = manifest.scoreIds.filter((id): id is string => typeof id === 'string');
      }
      if (Array.isArray(manifest.deletedIds)) {
        previousDeletedIds = manifest.deletedIds.filter((id): id is string => typeof id === 'string');
      }
    } catch {
      // First sync or a legacy directory without a manifest.
    }

    const scoresDirectory = await handle.getDirectoryHandle(SCORES_DIRECTORY_NAME, { create: true });
    for (const score of scores) {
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
    const currentIds = new Set(scores.map((score) => score.id));
    const failedDeletes: string[] = [];
    for (const oldId of previousIds) {
      if (!currentIds.has(oldId)) {
        try {
          await scoresDirectory.removeEntry(safeFileName(oldId));
        } catch {
          failedDeletes.push(oldId);
        }
        // 旧版根目录副本也一并清理；失败时由清单墓碑兜底。
        await handle.removeEntry(safeFileName(oldId)).catch(() => undefined);
      }
    }
    const manifestHandle = await handle.getFileHandle(MANIFEST_FILE, { create: true });
    const manifestWritable = await manifestHandle.createWritable();
    const deletedIds = new Set([...previousDeletedIds, ...previousIds.filter((id) => !currentIds.has(id)), ...failedDeletes]);
    for (const id of currentIds) deletedIds.delete(id);
    await manifestWritable.write(JSON.stringify({ version: 1, scoreIds: [...currentIds], deletedIds: [...deletedIds] }, null, 2));
    await manifestWritable.close();
    lastFilesystemSyncError = null;
    setFilesystemSyncState({ status: 'saved', error: null, lastSavedAt: Date.now(), permissionDenied: false });
   } catch (error) {
    lastFilesystemSyncError = error instanceof Error ? error.message : '目录备份写入失败';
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
  const scores = loadMyScores();
  await syncToFileSystem(scores);
}

/** 创建新曲谱，返回新建条目 */
export function createMyScore(source: string, title: string): MyScore {
  const scores = loadMyScores();
  const now = Date.now();
  const score: MyScore = {
    id: generateId(),
    title: title || '未命名曲谱',
    source,
    createdAt: now,
    updatedAt: now,
  };
  scores.unshift(score);
  persistMyScores(scores);
  return score;
}

/** 更新已有曲谱内容或标题，返回更新后条目；不存在则返回 null */
export function updateMyScore(
  id: string,
  updates: Partial<Pick<MyScore, 'source' | 'title'>>
): MyScore | null {
  const scores = loadMyScores();
  const index = scores.findIndex((s) => s.id === id);
  if (index === -1) return null;
  scores[index] = { ...scores[index], ...updates, updatedAt: Date.now() };
  persistMyScores(scores);
  return scores[index];
}

/** 记录一次练习；只更新练习信息，不改变曲谱“更新于”。 */
export function recordScorePractice(id: string, practicedAt = Date.now()): MyScore | null {
  const scores = loadMyScores();
  const index = scores.findIndex((score) => score.id === id);
  if (index === -1) return null;
  const current = scores[index];
  scores[index] = {
    ...current,
    practiceCount: (current.practiceCount ?? 0) + 1,
    lastPracticedAt: practicedAt,
  };
  persistMyScores(scores);
  recordPracticeDay(practicedAt);
  return scores[index];
}

/** 删除曲谱 */
export function deleteMyScore(id: string): void {
  const scores = loadMyScores().filter((s) => s.id !== id);
  persistMyScores(scores);
}

/** 根据 ID 查找曲谱 */
export function findMyScore(id: string): MyScore | null {
  return loadMyScores().find((s) => s.id === id) ?? null;
}

async function readManagedDirectoryScores(handle: FileSystemDirectoryHandle): Promise<MyScore[]> {
  let managedIds: Set<string> | null = null;
  let deletedIds = new Set<string>();
  try {
    const manifestFile = await (await handle.getFileHandle(MANIFEST_FILE)).getFile();
    const manifest = JSON.parse(await manifestFile.text()) as { scoreIds?: unknown; deletedIds?: unknown };
    if (Array.isArray(manifest.scoreIds)) managedIds = new Set(manifest.scoreIds.filter((id): id is string => typeof id === 'string'));
    if (Array.isArray(manifest.deletedIds)) deletedIds = new Set(manifest.deletedIds.filter((id): id is string => typeof id === 'string'));
  } catch {
    // Legacy folders without a manifest remain importable.
  }

  // 兼容旧版根目录曲谱，同时读取新版「曲谱」目录；同 ID 以最近编辑/练习时间较新者为准。
  const scoresDirectory = await getScoresDirectory(handle, false);
  const candidates = [
    ...await readScoreEntries(handle, managedIds, deletedIds),
    ...(scoresDirectory ? await readScoreEntries(scoresDirectory, managedIds, deletedIds) : []),
  ];
  const scannedById = new Map<string, MyScore>();
  for (const candidate of candidates) {
    const previous = scannedById.get(candidate.id);
    if (!previous || scoreActivityAt(candidate) > scoreActivityAt(previous)) scannedById.set(candidate.id, candidate);
  }
  return [...scannedById.values()];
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
      if (!local || entry.updatedAt > local.updatedAt ||
        (entry.source === local.source && entry.title === local.title && scoreActivityAt(entry) > scoreActivityAt(local))) {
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

    const scanned = await readManagedDirectoryScores(handle);

    if (scanned.length === 0) return { scores: loadMyScores(), conflictCopies: 0 };

    // 合并规则：ID 相同时保留内容最近更新的版本，练习信息取较晚的一份。
    const existing = loadMyScores();
    const mergeMap = new Map<string, MyScore>(existing.map((s) => [s.id, s]));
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
        const conflictCopy: MyScore = {
          ...stale,
          id: generateId(),
          title: `${stale.title}（冲突副本）`,
          createdAt: now,
          updatedAt: now,
        };
        mergeMap.set(s.id, current);
        mergeMap.set(conflictCopy.id, conflictCopy);
        conflictCopies++;
      } else if (scoreActivityAt(s) > scoreActivityAt(ex)) {
        mergeMap.set(s.id, s);
      }
    }
    const merged = Array.from(mergeMap.values()).sort((a, b) => scoreActivityAt(b) - scoreActivityAt(a));

    localStorage.setItem(STORAGE_KEY, JSON.stringify(merged));
    // 扫描到旧标题命名文件时，保留原文件作为恢复副本，并补写稳定 ID 文件与 manifest。
    // 后续扫描会按 ID 合并，不会重复创建曲谱。
    await syncToFileSystem(merged);
    return { scores: merged, conflictCopies };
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

/** 清除所有已保存曲谱（不可恢复，供"放弃存储"功能使用） */
export function clearAllScores(): void {
  try {
    localStorage.removeItem(STORAGE_KEY);
  } catch {
    // 忽略
  }
}
