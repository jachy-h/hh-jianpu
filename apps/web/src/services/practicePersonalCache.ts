/**
 * 个人练习云端副本缓存。
 *
 * 使用按账号隔离的 IndexedDB 对象仓库保存分页拉回的会话与旧版每日次数；
 * 不支持 IndexedDB 的环境退回按账号分隔的 localStorage 副本。
 * 读取失败视为没有缓存，从修订号 0 重新恢复；写入失败必须抛错，
 * 调用方只有在写入成功后才推进游标，避免误报已同步。
 */

const DB_NAME = 'hh-jianpu-practice-personal';
const DB_VERSION = 1;
const STORE_NAME = 'accounts';
const LOCAL_PREFIX = 'hh-jianpu-practice-personal-cache:';

export interface PersonalPracticeCachedEvent {
  readonly id: string;
  readonly date: string;
  readonly practicedAt: string;
  readonly durationSec: number | null;
  readonly revision: number;
}

export interface PersonalPracticeCachedLegacyDay {
  readonly date: string;
  readonly practiceCount: number;
  readonly durationSec: number | null;
  readonly revision: number;
}

export interface PersonalPracticeCache {
  readonly accountId: string;
  readonly cursor: number;
  readonly events: readonly PersonalPracticeCachedEvent[];
  readonly legacyDays: readonly PersonalPracticeCachedLegacyDay[];
  readonly syncedAt: number | null;
}

export function createEmptyPersonalPracticeCache(accountId: string): PersonalPracticeCache {
  return { accountId, cursor: 0, events: [], legacyDays: [], syncedAt: null };
}

let databasePromise: Promise<IDBDatabase> | null = null;

function openDatabase(): Promise<IDBDatabase> {
  if (typeof indexedDB === 'undefined') {
    return Promise.reject(new Error('IndexedDB unavailable'));
  }
  databasePromise ??= new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      if (!request.result.objectStoreNames.contains(STORE_NAME)) {
        request.result.createObjectStore(STORE_NAME);
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('IndexedDB open failed'));
  }).catch((error: unknown) => {
    databasePromise = null;
    throw error;
  });
  return databasePromise;
}

function hasIndexedDb(): boolean {
  return typeof indexedDB !== 'undefined';
}

function sanitizeCachedEvent(value: unknown): PersonalPracticeCachedEvent | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const record = value as Record<string, unknown>;
  if (typeof record.id !== 'string' || typeof record.date !== 'string'
      || typeof record.practicedAt !== 'string' || typeof record.revision !== 'number'
      || !Number.isFinite(record.revision)) return null;
  const duration = record.durationSec === null
    ? null
    : typeof record.durationSec === 'number' && Number.isFinite(record.durationSec)
      ? record.durationSec : null;
  return {
    id: record.id,
    date: record.date,
    practicedAt: record.practicedAt,
    durationSec: duration,
    revision: Math.trunc(record.revision),
  };
}

function sanitizeCachedLegacyDay(value: unknown): PersonalPracticeCachedLegacyDay | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const record = value as Record<string, unknown>;
  if (typeof record.date !== 'string' || typeof record.practiceCount !== 'number'
      || !Number.isFinite(record.practiceCount) || typeof record.revision !== 'number'
      || !Number.isFinite(record.revision)) return null;
  const duration = record.durationSec === null
    ? null
    : typeof record.durationSec === 'number' && Number.isFinite(record.durationSec)
      ? record.durationSec : null;
  return {
    date: record.date,
    practiceCount: Math.floor(record.practiceCount),
    durationSec: duration,
    revision: Math.trunc(record.revision),
  };
}

function sanitizeCache(accountId: string, value: unknown): PersonalPracticeCache | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const record = value as Record<string, unknown>;
  if (record.accountId !== accountId) return null;
  const cursor = typeof record.cursor === 'number' && Number.isFinite(record.cursor) && record.cursor >= 0
    ? Math.trunc(record.cursor) : 0;
  const events: PersonalPracticeCachedEvent[] = [];
  if (Array.isArray(record.events)) {
    for (const item of record.events) {
      const event = sanitizeCachedEvent(item);
      if (event) events.push(event);
    }
  }
  const legacyDays: PersonalPracticeCachedLegacyDay[] = [];
  if (Array.isArray(record.legacyDays)) {
    for (const item of record.legacyDays) {
      const day = sanitizeCachedLegacyDay(item);
      if (day) legacyDays.push(day);
    }
  }
  const syncedAt = typeof record.syncedAt === 'number' && Number.isFinite(record.syncedAt)
    ? record.syncedAt : null;
  return { accountId, cursor, events, legacyDays, syncedAt };
}

function readLocalStorageCache(accountId: string): PersonalPracticeCache | null {
  try {
    const raw = localStorage.getItem(LOCAL_PREFIX + accountId);
    if (!raw) return null;
    return sanitizeCache(accountId, JSON.parse(raw));
  } catch {
    return null;
  }
}

async function readIndexedDbCache(accountId: string): Promise<PersonalPracticeCache | null> {
  try {
    const database = await openDatabase();
    return await new Promise<PersonalPracticeCache | null>((resolve) => {
      const transaction = database.transaction(STORE_NAME, 'readonly');
      const request = transaction.objectStore(STORE_NAME).get(accountId);
      request.onsuccess = () => resolve(sanitizeCache(accountId, request.result));
      request.onerror = () => resolve(null);
      transaction.onerror = () => resolve(null);
      transaction.onabort = () => resolve(null);
    });
  } catch {
    return null;
  }
}

/** 读取指定账号的云端副本；缓存缺失或损坏时返回 null。 */
export async function loadPersonalPracticeCache(accountId: string): Promise<PersonalPracticeCache | null> {
  if (!accountId) return null;
  if (!hasIndexedDb()) return readLocalStorageCache(accountId);
  const cached = await readIndexedDbCache(accountId);
  if (cached) return cached;
  // 在 IndexedDB 可用前写入的兼容副本仍可读取。
  return readLocalStorageCache(accountId);
}

/** 写入指定账号的云端副本；失败时抛错，调用方不得推进游标。 */
export async function savePersonalPracticeCache(cache: PersonalPracticeCache): Promise<void> {
  if (!cache.accountId) throw new Error('缺少账号缓存标识');
  if (!hasIndexedDb()) {
    try {
      localStorage.setItem(LOCAL_PREFIX + cache.accountId, JSON.stringify(cache));
    } catch {
      throw new Error('练习记录缓存写入失败');
    }
    return;
  }
  let database: IDBDatabase;
  try {
    database = await openDatabase();
  } catch {
    // IndexedDB 打开失败时退回本地副本，但写入仍必须成功才算已保存。
    try {
      localStorage.setItem(LOCAL_PREFIX + cache.accountId, JSON.stringify(cache));
    } catch {
      throw new Error('练习记录缓存写入失败');
    }
    return;
  }
  await new Promise<void>((resolve, reject) => {
    const transaction = database.transaction(STORE_NAME, 'readwrite');
    transaction.objectStore(STORE_NAME).put(cache, cache.accountId);
    transaction.oncomplete = () => resolve();
    transaction.onerror = () => reject(transaction.error ?? new Error('练习记录缓存写入失败'));
    transaction.onabort = () => reject(transaction.error ?? new Error('练习记录缓存写入失败'));
  });
}
