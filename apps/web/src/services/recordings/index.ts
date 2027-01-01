/**
 * 录音片段持久化。
 *
 * 存储策略与曲谱同步：
 * - IndexedDB 是浏览器内的主副本，保证页面刷新、目录权限暂失时仍可试听；
 * - 选择了本地目录时，额外镜像到 path_a/录音/<scoreId>/，与「曲谱」目录并列；
 * - 浏览器不支持 File System Access API 时只使用 IndexedDB。
 *
 * 共享目录里同一首谱可能因历史原因存在多个 scoreId。对外统一使用 canonical
 * scoreId 归组，`storageScoreId` 保留原始目录 ID，用于删除时定位文件。
 * 单条录音删除写入共享墓碑，避免另一环境的浏览器缓存把已删录音复活。
 */

import {
  getActiveDirectoryHandle,
  getSavedDirectoryHandle,
  getStorageLocation,
  isFileSystemAccessSupported,
  requestDirectoryPermission,
} from '../storageLocation';
import {
  DELETED_RECORDINGS_FILE_NAME,
  isSafeStorageSegment,
  RECORDINGS_DIRECTORY_NAME,
  RECORDING_METADATA_FORMAT,
} from '../storageLayout';
import { collectScoreIds, ensureScoreAliases, resolveScoreAlias } from '../scoreAliases';
import { isRecordingCompleteness } from '../recordingScore';
import { KEY_SEMITONE_OFFSET, type KeyName } from '@hh-jianpu/core';
import type { PitchSample } from '@hh-jianpu/score-view';
import { notifyPracticeRecordsChanged } from '../practiceRecordsEvents';

const DB_NAME = 'hh-jianpu-recordings';
const DB_VERSION = 1;
const STORE_NAME = 'recordings';
const SCORE_INDEX = 'scoreId';
const TOMBSTONE_FORMAT = 'hh-jianpu-deleted-recordings';
const TOMBSTONE_VERSION = 1;

export type RecordingStorageMode = 'browser' | 'directory';

export class RecordingStorageError extends Error {
  readonly code: 'unsupported' | 'needs-directory' | 'permission' | 'write-failed';

  constructor(code: RecordingStorageError['code'], message: string) {
    super(message);
    this.name = 'RecordingStorageError';
    this.code = code;
  }
}

export interface StoredRecording {
  readonly id: string;
  /** 归组用的 canonical 曲谱 ID。 */
  readonly scoreId: string;
  /** 实际存放目录/浏览器索引使用的原始曲谱 ID。 */
  readonly storageScoreId: string;
  readonly mimeType: string;
  readonly durationSec: number;
  readonly createdAt: number;
  readonly blob: Blob;
  /** 录制时检测的音高轨迹；旧录音没有此字段。 */
  readonly pitchTrack: readonly PitchSample[];
  /** 录制时实际使用的调号；旧录音没有此字段。 */
  readonly scoreKey?: KeyName;
  readonly completeness?: number;
  readonly performanceCoverage?: number;
}

export interface SaveRecordingInput {
  readonly id: string;
  readonly scoreId: string;
  readonly mimeType: string;
  readonly durationSec: number;
  readonly createdAt: number;
  readonly blob: Blob;
  readonly pitchTrack?: readonly PitchSample[];
  readonly scoreKey?: KeyName;
  readonly completeness?: number;
  readonly performanceCoverage?: number;
}

export interface SaveRecordingResult {
  readonly recording: StoredRecording;
  /** 浏览器副本成功、目录镜像失败时的提示。 */
  readonly warning: string | null;
}

interface RecordingMetadata {
  readonly format: typeof RECORDING_METADATA_FORMAT;
  readonly version: 1;
  readonly id: string;
  readonly scoreId: string;
  readonly mimeType: string;
  readonly durationSec: number;
  readonly createdAt: number;
  readonly fileName: string;
  readonly pitchTrack?: readonly PitchSample[];
  readonly scoreKey?: KeyName;
  readonly completeness?: number;
  readonly performanceCoverage?: number;
}

function isKeyName(value: unknown): value is KeyName {
  return typeof value === 'string' && value in KEY_SEMITONE_OFFSET;
}

function normalizePitchTrack(value: unknown): PitchSample[] {
  if (!Array.isArray(value) || value.length > 20000) return [];
  const samples: PitchSample[] = [];
  for (const item of value) {
    if (!item || typeof item !== 'object') continue;
    const sample = item as { t?: unknown; m?: unknown; b?: unknown; n?: unknown };
    if (typeof sample.t !== 'number' || !Number.isFinite(sample.t) || sample.t < 0) continue;
    if (typeof sample.m !== 'number' || !Number.isFinite(sample.m) || sample.m < 0 || sample.m > 127) continue;
    if (typeof sample.b !== 'number' || !Number.isFinite(sample.b)) continue;
    const noteIndex = typeof sample.n === 'number' && Number.isInteger(sample.n) && sample.n >= 0
      ? sample.n : undefined;
    samples.push({ t: sample.t, m: sample.m, b: sample.b, ...(noteIndex !== undefined ? { n: noteIndex } : {}) });
  }
  return samples;
}

/** 根据 MIME 选择音频文件扩展名，方便在文件管理器中直接识别。 */
export function recordingFileExtension(mimeType: string): string {
  const type = mimeType.toLowerCase();
  if (type.includes('mp4') || type.includes('m4a')) return 'm4a';
  if (type.includes('ogg')) return 'ogg';
  if (type.includes('wav')) return 'wav';
  return 'webm';
}

function isRecordingMetadata(value: unknown): value is RecordingMetadata {
  if (typeof value !== 'object' || value === null) return false;
  const meta = value as Record<string, unknown>;
  return meta.format === RECORDING_METADATA_FORMAT
    && meta.version === 1
    && typeof meta.id === 'string' && isSafeStorageSegment(meta.id)
    && typeof meta.scoreId === 'string' && isSafeStorageSegment(meta.scoreId)
    && typeof meta.mimeType === 'string'
    && typeof meta.durationSec === 'number' && Number.isFinite(meta.durationSec)
    && typeof meta.createdAt === 'number' && Number.isFinite(meta.createdAt)
    && typeof meta.fileName === 'string' && /^[A-Za-z0-9_.-]+$/.test(meta.fileName)
    && (meta.pitchTrack === undefined || Array.isArray(meta.pitchTrack));
}

interface RecordingRecord {
  readonly id: string;
  readonly scoreId: string;
  readonly mimeType: string;
  readonly durationSec: number;
  readonly createdAt: number;
  readonly blob: Blob;
  readonly pitchTrack?: unknown;
  readonly scoreKey?: unknown;
  readonly completeness?: unknown;
  readonly performanceCoverage?: unknown;
}

function isRecordingRecord(value: unknown): value is RecordingRecord {
  if (typeof value !== 'object' || value === null) return false;
  const record = value as Record<string, unknown>;
  return typeof record.id === 'string'
    && typeof record.scoreId === 'string'
    && typeof record.mimeType === 'string'
    && typeof record.durationSec === 'number'
    && typeof record.createdAt === 'number'
    && record.blob instanceof Blob
    && (record.pitchTrack === undefined || Array.isArray(record.pitchTrack));
}

function toStoredRecording(record: RecordingRecord): StoredRecording {
  return {
    id: record.id,
    scoreId: record.scoreId,
    storageScoreId: record.scoreId,
    mimeType: record.mimeType,
    durationSec: record.durationSec,
    createdAt: record.createdAt,
    blob: record.blob,
    pitchTrack: normalizePitchTrack(record.pitchTrack),
    ...(isKeyName(record.scoreKey) ? { scoreKey: record.scoreKey } : {}),
    ...(isRecordingCompleteness(record.completeness) ? { completeness: record.completeness } : {}),
    ...(isRecordingCompleteness(record.performanceCoverage) ? { performanceCoverage: record.performanceCoverage } : {}),
  };
}

// ============================================================
// 单条录音删除墓碑（共享目录）
// ============================================================

let tombstoneWrites: Promise<void> = Promise.resolve();

async function readRecordingTombstones(): Promise<Map<string, number>> {
  const handle = await getActiveDirectoryHandle().catch(() => null);
  return handle ? readDirectoryTombstones(handle).catch(() => new Map()) : new Map();
}

async function readDirectoryTombstones(handle: FileSystemDirectoryHandle): Promise<Map<string, number>> {
  try {
    const file = await (await handle.getFileHandle(DELETED_RECORDINGS_FILE_NAME)).getFile();
    const parsed: unknown = JSON.parse(await file.text());
    if (typeof parsed !== 'object' || parsed === null) throw new Error('无法读取录音删除记录，请检查所选目录。');
    const record = parsed as { format?: unknown; version?: unknown; clips?: unknown };
    if (record.format !== TOMBSTONE_FORMAT || record.version !== TOMBSTONE_VERSION) throw new Error('无法读取录音删除记录，请检查所选目录。');
    if (typeof record.clips !== 'object' || record.clips === null || Array.isArray(record.clips)) throw new Error('无法读取录音删除记录，请检查所选目录。');
    const tombstones = new Map<string, number>();
    for (const [id, at] of Object.entries(record.clips as Record<string, unknown>)) {
      if (!isSafeStorageSegment(id) || typeof at !== 'number' || !Number.isFinite(at)) continue;
      tombstones.set(id, at);
    }
    return tombstones;
  } catch (error) {
    if (error instanceof DOMException && error.name === 'NotFoundError') return new Map();
    throw error;
  }
}

async function recordRecordingDeletions(clipIds: readonly string[], handle: FileSystemDirectoryHandle): Promise<void> {
  if (clipIds.length === 0) return;
  const write = tombstoneWrites.then(async () => {
    const tombstones = await readDirectoryTombstones(handle);
    const at = Date.now();
    for (const id of clipIds) if (isSafeStorageSegment(id)) tombstones.set(id, at);
    const fileHandle = await handle.getFileHandle(DELETED_RECORDINGS_FILE_NAME, { create: true });
    const writable = await fileHandle.createWritable();
    await writable.write(JSON.stringify({
      format: TOMBSTONE_FORMAT,
      version: TOMBSTONE_VERSION,
      clips: Object.fromEntries(tombstones),
    }, null, 2));
    await writable.close();
  });
  tombstoneWrites = write.catch(() => undefined);
  await write;
}

// ============================================================
// IndexedDB 主副本
// ============================================================

function openRecordingDB(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new RecordingStorageError('unsupported', '当前环境不支持浏览器录音存储'));
      return;
    }
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        const store = db.createObjectStore(STORE_NAME, { keyPath: 'id' });
        store.createIndex(SCORE_INDEX, 'scoreId', { unique: false });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('录音数据库打开失败'));
  });
}

async function readBrowserRecordings(scoreId: string): Promise<StoredRecording[]> {
  let db: IDBDatabase;
  try {
    db = await openRecordingDB();
  } catch {
    return [];
  }
  try {
    return await new Promise<StoredRecording[]>((resolve, reject) => {
      const request = db.transaction(STORE_NAME, 'readonly')
        .objectStore(STORE_NAME).index(SCORE_INDEX).getAll(scoreId);
      request.onsuccess = () => resolve((request.result as unknown[]).filter(isRecordingRecord).map(toStoredRecording));
      request.onerror = () => reject(request.error ?? new Error('读取录音失败'));
    });
  } catch {
    return [];
  } finally {
    db.close();
  }
}

async function listBrowserRecordingIds(scoreId: string): Promise<string[]> {
  let db: IDBDatabase;
  try {
    db = await openRecordingDB();
  } catch {
    return [];
  }
  try {
    return await new Promise<string[]>((resolve, reject) => {
      const request = db.transaction(STORE_NAME, 'readonly')
        .objectStore(STORE_NAME).index(SCORE_INDEX).getAllKeys(scoreId);
      request.onsuccess = () => resolve(request.result.filter((key): key is string => typeof key === 'string'));
      request.onerror = () => reject(request.error ?? new Error('读取录音失败'));
    });
  } catch {
    return [];
  } finally {
    db.close();
  }
}

async function readAllBrowserRecordings(): Promise<StoredRecording[]> {
  let db: IDBDatabase;
  try {
    db = await openRecordingDB();
  } catch {
    return [];
  }
  try {
    return await new Promise<StoredRecording[]>((resolve, reject) => {
      const request = db.transaction(STORE_NAME, 'readonly').objectStore(STORE_NAME).getAll();
      request.onsuccess = () => resolve((request.result as unknown[]).filter(isRecordingRecord).map(toStoredRecording));
      request.onerror = () => reject(request.error ?? new Error('读取录音失败'));
    });
  } catch {
    return [];
  } finally {
    db.close();
  }
}

async function putBrowserRecording(recording: StoredRecording): Promise<void> {
  const db = await openRecordingDB();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).put(recording);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error('保存录音失败'));
      tx.onabort = () => reject(tx.error ?? new Error('保存录音失败'));
    });
  } finally {
    db.close();
  }
}

async function deleteBrowserRecording(id: string): Promise<void> {
  const db = await openRecordingDB();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).delete(id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error('删除录音失败'));
      tx.onabort = () => reject(tx.error ?? new Error('删除录音失败'));
    });
  } finally {
    db.close();
  }
}

async function deleteBrowserRecordingsForScore(scoreId: string): Promise<void> {
  const db = await openRecordingDB();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      const keys = store.index(SCORE_INDEX).getAllKeys(scoreId);
      keys.onsuccess = () => { for (const key of keys.result) store.delete(key); };
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error('删除录音失败'));
      tx.onabort = () => reject(tx.error ?? new Error('删除录音失败'));
    });
  } finally {
    db.close();
  }
}

async function clearBrowserRecordings(): Promise<void> {
  const db = await openRecordingDB();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).clear();
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error('清空录音失败'));
      tx.onabort = () => reject(tx.error ?? new Error('清空录音失败'));
    });
  } finally {
    db.close();
  }
}

// ============================================================
// 本地目录镜像：path_a/录音/<scoreId>/<clipId>.<ext>
// ============================================================

async function getRecordingsRoot(create: boolean): Promise<FileSystemDirectoryHandle | null> {
  const root = await getActiveDirectoryHandle();
  if (!root) return null;
  try {
    return await root.getDirectoryHandle(RECORDINGS_DIRECTORY_NAME, { create });
  } catch {
    return null;
  }
}

async function getScoreRecordingDirectory(
  root: FileSystemDirectoryHandle,
  scoreId: string,
  create: boolean,
): Promise<FileSystemDirectoryHandle | null> {
  if (!isSafeStorageSegment(scoreId)) return null;
  try {
    return await root.getDirectoryHandle(scoreId, { create });
  } catch {
    return null;
  }
}

async function writeRecordingToDirectory(recording: StoredRecording): Promise<void> {
  const root = await getRecordingsRoot(true);
  if (!root) throw new RecordingStorageError('permission', '所选目录不可用，请重新授权');
  // 目录名用原始存储 ID，避免把旧录音搬到新目录后另一环境找不到。
  const scoreDirectory = await getScoreRecordingDirectory(root, recording.storageScoreId, true);
  if (!scoreDirectory) throw new RecordingStorageError('permission', '无法创建录音目录');

  const fileName = `${recording.id}.${recordingFileExtension(recording.mimeType)}`;
  const audioHandle = await scoreDirectory.getFileHandle(fileName, { create: true });
  const audioWritable = await audioHandle.createWritable();
  await audioWritable.write(recording.blob);
  await audioWritable.close();

  const metadata: RecordingMetadata = {
    format: RECORDING_METADATA_FORMAT,
    version: 1,
    id: recording.id,
    scoreId: recording.storageScoreId,
    mimeType: recording.mimeType,
    durationSec: recording.durationSec,
    createdAt: recording.createdAt,
    fileName,
    ...(recording.pitchTrack.length ? { pitchTrack: recording.pitchTrack } : {}),
    ...(recording.scoreKey ? { scoreKey: recording.scoreKey } : {}),
    ...(recording.completeness !== undefined ? { completeness: recording.completeness } : {}),
    ...(recording.performanceCoverage !== undefined ? { performanceCoverage: recording.performanceCoverage } : {}),
  };
  const metaHandle = await scoreDirectory.getFileHandle(`${recording.id}.json`, { create: true });
  const metaWritable = await metaHandle.createWritable();
  await metaWritable.write(JSON.stringify(metadata, null, 2));
  await metaWritable.close();
}

async function readDirectoryRecordings(scoreId: string): Promise<StoredRecording[]> {
  const root = await getRecordingsRoot(false);
  if (!root) return [];
  const scoreDirectory = await getScoreRecordingDirectory(root, scoreId, false);
  if (!scoreDirectory) return [];

  const recordings: StoredRecording[] = [];
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  for await (const [, entry] of scoreDirectory as any) {
    const handle = entry as FileSystemHandle;
    if (handle.kind !== 'file' || !handle.name.endsWith('.json')) continue;
    try {
      const metaFile = await (handle as FileSystemFileHandle).getFile();
      const metadata: unknown = JSON.parse(await metaFile.text());
      if (!isRecordingMetadata(metadata) || metadata.scoreId !== scoreId) continue;
      const audioFile = await (await scoreDirectory.getFileHandle(metadata.fileName)).getFile();
      recordings.push({
        id: metadata.id,
        scoreId: metadata.scoreId,
        storageScoreId: metadata.scoreId,
        mimeType: metadata.mimeType,
        durationSec: metadata.durationSec,
        createdAt: metadata.createdAt,
        blob: audioFile.slice(0, audioFile.size, metadata.mimeType),
        pitchTrack: normalizePitchTrack(metadata.pitchTrack),
        ...(isKeyName(metadata.scoreKey) ? { scoreKey: metadata.scoreKey } : {}),
        ...(isRecordingCompleteness(metadata.completeness) ? { completeness: metadata.completeness } : {}),
        ...(isRecordingCompleteness(metadata.performanceCoverage) ? { performanceCoverage: metadata.performanceCoverage } : {}),
      });
    } catch {
      // 跳过损坏或不完整的录音
    }
  }
  return recordings;
}

async function listDirectoryRecordingIds(scoreId: string): Promise<string[]> {
  const root = await getRecordingsRoot(false);
  if (!root) return [];
  const scoreDirectory = await getScoreRecordingDirectory(root, scoreId, false);
  if (!scoreDirectory) return [];

  const ids: string[] = [];
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  for await (const [, entry] of scoreDirectory as any) {
    const handle = entry as FileSystemHandle;
    if (handle.kind !== 'file' || !handle.name.endsWith('.json')) continue;
    try {
      const metaFile = await (handle as FileSystemFileHandle).getFile();
      const metadata: unknown = JSON.parse(await metaFile.text());
      if (isRecordingMetadata(metadata) && metadata.scoreId === scoreId) ids.push(metadata.id);
    } catch {
      // 跳过损坏或不完整的录音
    }
  }
  return ids;
}

async function deleteDirectoryRecording(scoreId: string, clipId: string, handle: FileSystemDirectoryHandle): Promise<void> {
  const root = await handle.getDirectoryHandle(RECORDINGS_DIRECTORY_NAME);
  if (!root) return;
  const scoreDirectory = await getScoreRecordingDirectory(root, scoreId, false);
  if (!scoreDirectory) return;

  let audioFileName: string | null = null;
  try {
    const metaFile = await (await scoreDirectory.getFileHandle(`${clipId}.json`)).getFile();
    const metadata: unknown = JSON.parse(await metaFile.text());
    if (isRecordingMetadata(metadata) && metadata.id === clipId) audioFileName = metadata.fileName;
  } catch {
    // 元数据缺失时按常见扩展名尝试删除
  }
  if (audioFileName) await scoreDirectory.removeEntry(audioFileName).catch(() => undefined);
  else {
    for (const ext of ['webm', 'm4a', 'ogg', 'wav']) {
      await scoreDirectory.removeEntry(`${clipId}.${ext}`).catch(() => undefined);
    }
  }
  await scoreDirectory.removeEntry(`${clipId}.json`).catch(() => undefined);
}

// ============================================================
// 公共 API
// ============================================================

/** 录音前确认存储位置；支持目录的浏览器必须先选择或授权目录。 */
export async function ensureRecordingStorage(): Promise<RecordingStorageMode> {
  if (!isFileSystemAccessSupported()) return 'browser';
  const active = await getActiveDirectoryHandle();
  if (active) return 'directory';
  const saved = await getSavedDirectoryHandle();
  if (saved && await requestDirectoryPermission(saved)) return 'directory';
  throw new RecordingStorageError('needs-directory', '请先选择录音保存位置');
}

/**
 * 读取某首曲谱的全部录音，目录中的文件会补写进浏览器副本。
 * 已合并的旧 ID 会一起读取，并归到请求的 canonical ID 下。
 */
export async function loadRecordingClips(scoreId: string): Promise<StoredRecording[]> {
  if (!isSafeStorageSegment(scoreId)) return [];
  const aliases = await ensureScoreAliases();
  const requested = resolveScoreAlias(scoreId, aliases);
  const ids = collectScoreIds(requested, aliases);
  const tombstones = await readRecordingTombstones();
  const byId = new Map<string, StoredRecording>();

  for (const id of ids) {
    for (const recording of await readBrowserRecordings(id)) {
      if (!tombstones.has(recording.id)) byId.set(recording.id, recording);
    }
    for (const recording of await readDirectoryRecordings(id).catch(() => [])) {
      if (tombstones.has(recording.id) || byId.has(recording.id)) continue;
      byId.set(recording.id, recording);
      // 等浏览器副本落盘后再返回，避免刚加载就删除时被后台写入复活。
      await putBrowserRecording(recording).catch(() => undefined);
    }
  }

  return [...byId.values()]
    .map(recording => ({ ...recording, scoreId: requested }))
    .sort((a, b) => b.createdAt - a.createdAt);
}

/** 只统计某首曲谱（含已合并旧 ID）的录音数量，不读取音频内容。 */
export async function countRecordingClips(scoreId: string): Promise<number> {
  if (!isSafeStorageSegment(scoreId)) return 0;
  const aliases = await ensureScoreAliases();
  const ids = collectScoreIds(resolveScoreAlias(scoreId, aliases), aliases);
  const tombstones = await readRecordingTombstones();
  const clipIds = new Set<string>();
  for (const id of ids) {
    for (const clipId of await listBrowserRecordingIds(id)) {
      if (!tombstones.has(clipId)) clipIds.add(clipId);
    }
    for (const clipId of await listDirectoryRecordingIds(id).catch(() => [])) {
      if (!tombstones.has(clipId)) clipIds.add(clipId);
    }
  }
  return clipIds.size;
}

/**
 * 读取全部录音，用于「我的练习」聚合入口。
 * 浏览器副本优先；已授权目录中尚未同步的录音会补写进浏览器副本。
 */
export async function loadAllRecordingClips(): Promise<StoredRecording[]> {
  const aliases = await ensureScoreAliases();
  const tombstones = await readRecordingTombstones();
  const byId = new Map<string, StoredRecording>();
  for (const recording of await readAllBrowserRecordings()) {
    if (!tombstones.has(recording.id)) byId.set(recording.id, recording);
  }

  const root = await getRecordingsRoot(false);
  if (root) {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    for await (const [name, entry] of root as any) {
      const handle = entry as FileSystemHandle;
      if (handle.kind !== 'directory' || !isSafeStorageSegment(name)) continue;
      for (const recording of await readDirectoryRecordings(name).catch(() => [])) {
        if (tombstones.has(recording.id) || byId.has(recording.id)) continue;
        byId.set(recording.id, recording);
        await putBrowserRecording(recording).catch(() => undefined);
      }
    }
  }

  return [...byId.values()]
    .map(recording => ({ ...recording, scoreId: resolveScoreAlias(recording.scoreId, aliases) }))
    .sort((a, b) => b.createdAt - a.createdAt);
}

/** 保存录音：IndexedDB 主副本 + 已授权目录的镜像。 */
export async function saveRecordingClip(input: SaveRecordingInput): Promise<SaveRecordingResult> {
  const storageScoreId = resolveScoreAlias(input.scoreId);
  const recording: StoredRecording = {
    id: input.id,
    scoreId: storageScoreId,
    storageScoreId,
    mimeType: input.mimeType || 'audio/webm',
    durationSec: input.durationSec,
    createdAt: input.createdAt,
    blob: input.blob,
    pitchTrack: input.pitchTrack ?? [],
    ...(input.scoreKey ? { scoreKey: input.scoreKey } : {}),
    ...(isRecordingCompleteness(input.completeness) ? { completeness: input.completeness } : {}),
    ...(isRecordingCompleteness(input.performanceCoverage) ? { performanceCoverage: input.performanceCoverage } : {}),
  };

  let browserSaved = false;
  try {
    await putBrowserRecording(recording);
    browserSaved = true;
  } catch {
    // 浏览器副本失败时仍尝试目录，至少保住一份。
  }

  let warning: string | null = null;
  let directorySaved = false;
  const root = await getActiveDirectoryHandle();
  if (root) {
    try {
      await writeRecordingToDirectory(recording);
      directorySaved = true;
    } catch (error) {
      warning = browserSaved
        ? `录音已保存在浏览器，但写入所选目录失败：${error instanceof Error ? error.message : '未知错误'}`
        : null;
    }
  } else if (browserSaved && (await getStorageLocation()).type === 'fileSystem') {
    warning = '本地目录未授权，录音暂时只保存在浏览器中';
  }

  if (!browserSaved && !directorySaved) {
    throw new RecordingStorageError('write-failed', '录音保存失败，请检查浏览器存储空间或目录权限');
  }
  notifyPracticeRecordsChanged();
  return { recording, warning };
}

/** 删除单条录音；`storageScoreId` 用录音的原始目录 ID。 */
export async function deleteRecordingClip(storageScoreId: string, clipId: string): Promise<void> {
  const handle = await getActiveDirectoryHandle();
  if (!handle && (await getStorageLocation()).type === 'fileSystem') {
    throw new RecordingStorageError('permission', '录音删除尚未同步，请重新授权目录后重试。');
  }
  if (handle) {
    // 先持久化删除记录，文件清理失败时也不会重新导入这条录音。
    try {
      await recordRecordingDeletions([clipId], handle);
    } catch {
      throw new RecordingStorageError('write-failed', '无法写入录音删除记录，请检查目录权限后重试。');
    }
    await deleteDirectoryRecording(storageScoreId, clipId, handle).catch(() => undefined);
    await deleteBrowserRecording(clipId).catch(() => undefined);
  } else {
    await deleteBrowserRecording(clipId);
  }
  notifyPracticeRecordsChanged();
}

/** 删除一首曲谱（含已合并旧 ID）的全部录音。 */
export async function deleteRecordingsForScore(scoreId: string): Promise<void> {
  const aliases = await ensureScoreAliases();
  const ids = collectScoreIds(resolveScoreAlias(scoreId, aliases), aliases);
  const root = await getRecordingsRoot(false).catch(() => null);
  const clipIds = new Set<string>();
  for (const id of ids) {
    for (const clipId of await listBrowserRecordingIds(id)) clipIds.add(clipId);
    for (const clipId of await listDirectoryRecordingIds(id).catch(() => [])) clipIds.add(clipId);
    await deleteBrowserRecordingsForScore(id).catch(() => undefined);
    if (root) await root.removeEntry(id, { recursive: true }).catch(() => undefined);
  }
  const handle = await getActiveDirectoryHandle().catch(() => null);
  if (handle) await recordRecordingDeletions([...clipIds], handle).catch(() => undefined);
  notifyPracticeRecordsChanged();
}

/** 在所选目录下创建“录音”文件夹（选择存储位置后立即调用，便于用户确认布局）。 */
export async function prepareRecordingDirectory(): Promise<void> {
  await getRecordingsRoot(true).catch(() => null);
}

/** 将浏览器副本镜像到当前所选目录（首次选择目录或更换目录后调用）。 */
export async function migrateRecordingsToFileSystem(): Promise<void> {
  const root = await getActiveDirectoryHandle();
  if (!root) return;
  const tombstones = await readRecordingTombstones();
  for (const recording of await readAllBrowserRecordings()) {
    if (tombstones.has(recording.id)) continue;
    try {
      await writeRecordingToDirectory(recording);
    } catch {
      // 单条失败不阻塞其余录音
    }
  }
}

/** 清空浏览器中的全部录音（放弃存储时调用）。 */
export async function clearAllRecordings(): Promise<void> {
  await clearBrowserRecordings().catch(() => undefined);
  notifyPracticeRecordsChanged();
}
