/**
 * 曲谱合并别名：被合并掉的旧 ID → canonical ID。
 *
 * 别名由目录清单共享，同时镜像到 localStorage，保证浏览器模式、
 * 目录未授权或暂时不可读时仍能把录音、练习记录归到同一首。
 */

import { getActiveDirectoryHandle } from './storageLocation';
import { readManifest } from './storageManifest';
import { isSafeStorageSegment } from './storageLayout';

const STORAGE_KEY = 'hh-jianpu-score-aliases';
/** 防止损坏数据形成环。 */
const MAX_ALIAS_DEPTH = 16;

let cache: Record<string, string> | null = null;
let hydrated = false;

function sanitizeAliases(value: unknown): Record<string, string> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return {};
  const aliases: Record<string, string> = {};
  for (const [oldId, canonicalId] of Object.entries(value as Record<string, unknown>)) {
    if (!isSafeStorageSegment(oldId) || typeof canonicalId !== 'string') continue;
    if (!isSafeStorageSegment(canonicalId) || oldId === canonicalId) continue;
    aliases[oldId] = canonicalId;
  }
  return aliases;
}

export function loadScoreAliases(): Record<string, string> {
  if (cache) return cache;
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    cache = raw ? sanitizeAliases(JSON.parse(raw)) : {};
  } catch {
    cache = {};
  }
  return cache;
}

export function saveScoreAliases(aliases: Record<string, string>): Record<string, string> {
  const clean = sanitizeAliases(aliases);
  cache = clean;
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(clean));
  } catch {
    // 存储不可用时只保留内存副本。
  }
  return clean;
}

export function mergeScoreAliases(entries: Readonly<Record<string, string>>): Record<string, string> {
  return saveScoreAliases({ ...loadScoreAliases(), ...sanitizeAliases(entries) });
}

export function clearScoreAliases(): void {
  cache = {};
  try {
    localStorage.removeItem(STORAGE_KEY);
  } catch {
    // 忽略
  }
}

/** 重新导入同一 ID 时解除它作为旧 ID 或 canonical 的别名关系。 */
export function removeScoreAlias(id: string): void {
  const aliases = loadScoreAliases();
  if (aliases[id] === undefined && !Object.values(aliases).includes(id)) return;
  const next: Record<string, string> = {};
  for (const [oldId, canonicalId] of Object.entries(aliases)) {
    if (oldId === id || canonicalId === id) continue;
    next[oldId] = canonicalId;
  }
  saveScoreAliases(next);
}

/** 沿别名链解析到 canonical；遇到环时停在已访问的最后一个 ID。 */
export function resolveScoreAlias(
  id: string,
  aliases: Readonly<Record<string, string>> = loadScoreAliases(),
): string {
  let current = id;
  const visited = new Set<string>([current]);
  for (let depth = 0; depth < MAX_ALIAS_DEPTH; depth += 1) {
    const next = aliases[current];
    if (!next || visited.has(next)) break;
    visited.add(next);
    current = next;
  }
  return current;
}

/** 返回 canonical 以及所有解析到它的旧 ID。 */
export function collectScoreIds(
  id: string,
  aliases: Readonly<Record<string, string>> = loadScoreAliases(),
): string[] {
  const canonical = resolveScoreAlias(id, aliases);
  const ids = new Set<string>([canonical]);
  for (const oldId of Object.keys(aliases)) {
    if (resolveScoreAlias(oldId, aliases) === canonical) ids.add(oldId);
  }
  return [...ids];
}

/** 标记别名已从目录清单同步，避免重复读盘。 */
export function markScoreAliasesHydrated(): void {
  hydrated = true;
}

/**
 * 确保别名已从当前目录的清单读取并入本地。
 * 没有目录、没有权限或清单损坏时保留 localStorage 镜像。
 */
export async function ensureScoreAliases(): Promise<Record<string, string>> {
  if (!hydrated) {
    hydrated = true;
    const handle = await getActiveDirectoryHandle().catch(() => null);
    if (handle) {
      const manifest = await readManifest(handle);
      if (Object.keys(manifest.mergedInto).length > 0) mergeScoreAliases(manifest.mergedInto);
    }
  }
  return loadScoreAliases();
}
