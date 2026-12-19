/**
 * 所选目录下的共享清单。
 *
 * 清单是跨环境共享的元数据：曲谱 ID 集合、删除墓碑与合并别名。
 * 读写一律按“读—合并—写”，避免两个环境各用自己的本地集合整体覆盖。
 */

import { MANIFEST_FILE_NAME, isSafeStorageSegment } from './storageLayout';

/** 删除曲谱时对录音的处理方式。 */
export type ManifestRecordings = 'deleted' | 'kept';

export interface ManifestDeletion {
  readonly id: string;
  readonly at: number;
  readonly recordings: ManifestRecordings;
}

export interface StorageManifest {
  readonly version: 2;
  readonly scoreIds: readonly string[];
  /** 旧版本只认这个字段，继续同步写入。 */
  readonly deletedIds: readonly string[];
  readonly deleted: readonly ManifestDeletion[];
  /** 被合并掉的 ID → 保留的 canonical ID。 */
  readonly mergedInto: Readonly<Record<string, string>>;
}

export const EMPTY_MANIFEST: StorageManifest = {
  version: 2,
  scoreIds: [],
  deletedIds: [],
  deleted: [],
  mergedInto: {},
};

function isScoreId(value: unknown): value is string {
  return typeof value === 'string' && isSafeStorageSegment(value);
}

function parseStringList(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  const ids = new Set<string>();
  for (const item of value) if (isScoreId(item)) ids.add(item);
  return [...ids];
}

function parseDeletions(value: unknown): ManifestDeletion[] {
  if (!Array.isArray(value)) return [];
  const byId = new Map<string, ManifestDeletion>();
  for (const item of value) {
    if (typeof item !== 'object' || item === null) continue;
    const record = item as { id?: unknown; at?: unknown; recordings?: unknown };
    if (!isScoreId(record.id) || typeof record.at !== 'number' || !Number.isFinite(record.at)) continue;
    const recordings: ManifestRecordings = record.recordings === 'deleted' ? 'deleted' : 'kept';
    const deletion = { id: record.id, at: record.at, recordings };
    const previous = byId.get(deletion.id);
    if (!previous || deletion.at > previous.at) byId.set(deletion.id, deletion);
  }
  return [...byId.values()].sort((a, b) => b.at - a.at);
}

function parseAliases(value: unknown): Record<string, string> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return {};
  const aliases: Record<string, string> = {};
  for (const [oldId, canonicalId] of Object.entries(value as Record<string, unknown>)) {
    if (!isScoreId(oldId) || !isScoreId(canonicalId) || oldId === canonicalId) continue;
    aliases[oldId] = canonicalId;
  }
  return aliases;
}

/** 解析清单；旧格式（v1）按缺失字段补齐。 */
export function parseManifest(text: string): StorageManifest {
  try {
    const parsed: unknown = JSON.parse(text);
    if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) return EMPTY_MANIFEST;
    const record = parsed as Record<string, unknown>;
    const deleted = parseDeletions(record.deleted);
    const deletedIds = new Set(parseStringList(record.deletedIds));
    for (const deletion of deleted) deletedIds.add(deletion.id);
    return {
      version: 2,
      scoreIds: parseStringList(record.scoreIds),
      deletedIds: [...deletedIds],
      deleted,
      mergedInto: parseAliases(record.mergedInto),
    };
  } catch {
    return EMPTY_MANIFEST;
  }
}

export async function readManifest(handle: FileSystemDirectoryHandle, strict = false): Promise<StorageManifest> {
  try {
    const file = await (await handle.getFileHandle(MANIFEST_FILE_NAME)).getFile();
    const text = await file.text();
    if (strict) {
      const value: unknown = JSON.parse(text);
      if (!value || typeof value !== 'object' || !('version' in value)
        || (value.version !== 1 && value.version !== 2)
        || !('scoreIds' in value) || !Array.isArray(value.scoreIds)
        || !value.scoreIds.every(isScoreId)) {
        throw new Error('曲谱目录清单格式不完整');
      }
    }
    return parseManifest(text);
  } catch (error) {
    if (!strict || (error instanceof DOMException && error.name === 'NotFoundError')) return EMPTY_MANIFEST;
    throw new Error('无法读取曲谱目录清单，原文件已保留，请恢复清单后重试。');
  }
}

function pickDeletion(base: ManifestDeletion | undefined, incoming: ManifestDeletion): ManifestDeletion {
  if (!base) return incoming;
  if (incoming.at > base.at) return incoming;
  if (incoming.at < base.at) return base;
  // 同一删除事件被两端写回时，删除录音的一方为准。
  return incoming.recordings === 'deleted' ? incoming : base;
}

/** 取并集合并多份清单；ID、墓碑、别名都不会因为另一份没有而丢失。 */
export function mergeManifests(...manifests: readonly StorageManifest[]): StorageManifest {
  const scoreIds = new Set<string>();
  const deletedIds = new Set<string>();
  const deleted = new Map<string, ManifestDeletion>();
  const mergedInto: Record<string, string> = {};

  for (const manifest of manifests) {
    for (const id of manifest.scoreIds) scoreIds.add(id);
    for (const id of manifest.deletedIds) deletedIds.add(id);
    for (const deletion of manifest.deleted) {
      deleted.set(deletion.id, pickDeletion(deleted.get(deletion.id), deletion));
      deletedIds.add(deletion.id);
    }
    for (const [oldId, canonicalId] of Object.entries(manifest.mergedInto)) {
      if (!isScoreId(oldId) || !isScoreId(canonicalId) || oldId === canonicalId) continue;
      const previous = mergedInto[oldId];
      // 两端对同一 ID 给出不同 canonical 时取字典序较小者，保证结果确定。
      if (!previous || canonicalId < previous) mergedInto[oldId] = canonicalId;
    }
  }

  for (const id of deleted.keys()) scoreIds.delete(id);
  return {
    version: 2,
    scoreIds: [...scoreIds].sort(),
    deletedIds: [...deletedIds].sort(),
    deleted: [...deleted.values()].sort((a, b) => b.at - a.at),
    mergedInto,
  };
}

export function serializeManifest(manifest: StorageManifest): string {
  return JSON.stringify({
    version: 2,
    scoreIds: manifest.scoreIds,
    deletedIds: manifest.deletedIds,
    deleted: manifest.deleted,
    mergedInto: manifest.mergedInto,
  }, null, 2);
}

export async function writeManifest(
  handle: FileSystemDirectoryHandle,
  manifest: StorageManifest,
): Promise<void> {
  const fileHandle = await handle.getFileHandle(MANIFEST_FILE_NAME, { create: true });
  const content = serializeManifest(manifest);
  if (await (await fileHandle.getFile()).text() === content) return;
  const writable = await fileHandle.createWritable();
  await writable.write(content);
  await writable.close();
}
