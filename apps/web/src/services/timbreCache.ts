import manifestJson from './timbre-manifest.json';

export interface TimbreManifestSample {
  readonly url: string;
  readonly bytes: number;
  readonly sha256: string;
  readonly loopStart?: number;
  readonly loopEnd?: number;
}

export interface TimbreManifestInstrument {
  readonly baseUrl: string;
  readonly samples: Readonly<Record<string, TimbreManifestSample>>;
}

export interface TimbreManifest {
  readonly version: string;
  readonly instruments: Readonly<Record<string, TimbreManifestInstrument>>;
}

export const TIMBRE_MANIFEST = manifestJson as TimbreManifest;

export interface CachedSampleRecord {
  readonly key: string;
  readonly version: string;
  readonly instrumentId: string;
  readonly url: string;
  readonly bytes: ArrayBuffer;
  readonly size: number;
  readonly sha256: string;
}

export interface CachedInstrumentRecord {
  readonly id: string;
  readonly version: string;
  readonly lastUsedAt: number;
  readonly storedAt: number;
  readonly bytes: number;
}

export interface TimbreCacheStateRecord {
  readonly key: 'state';
  readonly activeVersion: string;
  readonly versionChangedAt: number;
  readonly lastSweepAt: number;
}

/** 缓存存储接口；默认实现使用 IndexedDB，测试可注入内存实现。 */
export interface TimbreCacheStorage {
  getSample(key: string): Promise<CachedSampleRecord | undefined>;
  putSample(record: CachedSampleRecord): Promise<void>;
  listSampleKeys(): Promise<string[]>;
  deleteSamples(keys: readonly string[]): Promise<void>;
  getInstrument(id: string): Promise<CachedInstrumentRecord | undefined>;
  putInstrument(record: CachedInstrumentRecord): Promise<void>;
  deleteInstrument(id: string): Promise<void>;
  listInstruments(): Promise<CachedInstrumentRecord[]>;
  getState(): Promise<TimbreCacheStateRecord | undefined>;
  putState(record: TimbreCacheStateRecord): Promise<void>;
}

export interface TimbreCacheOptions {
  readonly manifest: TimbreManifest;
  /** Vite 的 BASE_URL，例如 `/` 或 `/hh-jianpu/`。 */
  readonly baseUrl: string;
  readonly storage?: TimbreCacheStorage;
  readonly now?: () => number;
  readonly isOnline?: () => boolean;
  readonly fetchImpl?: typeof fetch;
  readonly digest?: (bytes: ArrayBuffer) => Promise<string>;
  readonly persist?: () => Promise<boolean> | void;
}

export interface TimbreCache {
  readSample(instrumentId: string, url: string): Promise<ArrayBuffer>;
  markUsed(instrumentId: string): Promise<void>;
  sweep(currentInstrumentId: string | null): Promise<void>;
}

export const CACHE_TTL_MS = 30 * 24 * 60 * 60 * 1000;
export const OLD_VERSION_GRACE_MS = 7 * 24 * 60 * 60 * 1000;
export const MAX_CACHE_BYTES = 20 * 1024 * 1024;
export const TOUCH_INTERVAL_MS = 60 * 60 * 1000;
export const SWEEP_INTERVAL_MS = 24 * 60 * 60 * 1000;

const DB_NAME = 'hh-jianpu-timbres';
const DB_VERSION = 1;
const SAMPLE_STORE = 'samples';
const INSTRUMENT_STORE = 'instruments';
const STATE_STORE = 'state';
const STATE_KEY = 'state';

function createSampleKey(version: string, instrumentId: string, url: string): string {
  return `${version}|${instrumentId}|${url}`;
}

function parseSampleKey(key: string): { version: string; instrumentId: string; url: string } | null {
  const first = key.indexOf('|');
  const second = key.indexOf('|', first + 1);
  if (first <= 0 || second <= first + 1) return null;
  return { version: key.slice(0, first), instrumentId: key.slice(first + 1, second), url: key.slice(second + 1) };
}

function requestResult<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('IndexedDB 请求失败'));
  });
}

function transactionDone(transaction: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    transaction.oncomplete = () => resolve();
    transaction.onerror = () => reject(transaction.error ?? new Error('IndexedDB 事务失败'));
    transaction.onabort = () => reject(transaction.error ?? new Error('IndexedDB 事务中止'));
  });
}

let databasePromise: Promise<IDBDatabase | null> | null = null;

function openDatabase(): Promise<IDBDatabase | null> {
  if (databasePromise) return databasePromise;
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  databasePromise = new Promise(resolve => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const database = request.result;
      if (!database.objectStoreNames.contains(SAMPLE_STORE)) database.createObjectStore(SAMPLE_STORE, { keyPath: 'key' });
      if (!database.objectStoreNames.contains(INSTRUMENT_STORE)) database.createObjectStore(INSTRUMENT_STORE, { keyPath: 'id' });
      if (!database.objectStoreNames.contains(STATE_STORE)) database.createObjectStore(STATE_STORE, { keyPath: 'key' });
    };
    request.onsuccess = () => {
      const database = request.result;
      database.onversionchange = () => database.close();
      resolve(database);
    };
    request.onerror = () => resolve(null);
    request.onblocked = () => resolve(null);
  });
  return databasePromise;
}

async function withStore<T>(
  storeName: string,
  mode: IDBTransactionMode,
  operation: (store: IDBObjectStore) => IDBRequest<T>,
): Promise<T> {
  const database = await openDatabase();
  if (!database) throw new Error('IndexedDB 不可用');
  const transaction = database.transaction(storeName, mode);
  const result = await requestResult(operation(transaction.objectStore(storeName)));
  await transactionDone(transaction);
  return result;
}

/** 默认 IndexedDB 存储。所有失败由上层当作缓存不可用处理。 */
export function createIndexedDbStorage(): TimbreCacheStorage {
  return {
    getSample: key => withStore(SAMPLE_STORE, 'readonly', store => store.get(key)),
    async putSample(record) {
      const database = await openDatabase();
      if (!database) throw new Error('IndexedDB 不可用');
      const transaction = database.transaction(SAMPLE_STORE, 'readwrite');
      transaction.objectStore(SAMPLE_STORE).put(record);
      await transactionDone(transaction);
    },
    listSampleKeys: () => withStore(SAMPLE_STORE, 'readonly', store => store.getAllKeys() as IDBRequest<string[]>),
    async deleteSamples(keys) {
      if (!keys.length) return;
      const database = await openDatabase();
      if (!database) throw new Error('IndexedDB 不可用');
      const transaction = database.transaction(SAMPLE_STORE, 'readwrite');
      const store = transaction.objectStore(SAMPLE_STORE);
      for (const key of keys) store.delete(key);
      await transactionDone(transaction);
    },
    getInstrument: id => withStore(INSTRUMENT_STORE, 'readonly', store => store.get(id)),
    putInstrument: record => withStore(INSTRUMENT_STORE, 'readwrite', store => store.put(record)).then(() => undefined),
    async deleteInstrument(id) {
      const database = await openDatabase();
      if (!database) throw new Error('IndexedDB 不可用');
      const transaction = database.transaction(INSTRUMENT_STORE, 'readwrite');
      transaction.objectStore(INSTRUMENT_STORE).delete(id);
      await transactionDone(transaction);
    },
    listInstruments: () => withStore(INSTRUMENT_STORE, 'readonly', store => store.getAll() as IDBRequest<CachedInstrumentRecord[]>),
    getState: () => withStore(STATE_STORE, 'readonly', store => store.get(STATE_KEY)),
    putState: record => withStore(STATE_STORE, 'readwrite', store => store.put(record)).then(() => undefined),
  };
}

function emptyState(version: string, now: number): TimbreCacheStateRecord {
  return { key: STATE_KEY, activeVersion: version, versionChangedAt: now, lastSweepAt: 0 };
}

function browserOnline(): boolean {
  return typeof navigator === 'undefined' || navigator.onLine !== false;
}

async function defaultDigest(bytes: ArrayBuffer): Promise<string> {
  if (typeof crypto === 'undefined' || !crypto.subtle) return '';
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest), value => value.toString(16).padStart(2, '0')).join('');
}

async function defaultPersist(): Promise<boolean> {
  if (typeof navigator === 'undefined' || !navigator.storage?.persist) return false;
  return navigator.storage.persist();
}

export function createTimbreCache(options: TimbreCacheOptions): TimbreCache {
  const { manifest, baseUrl } = options;
  const storage = options.storage ?? createIndexedDbStorage();
  const now = options.now ?? (() => Date.now());
  const isOnline = options.isOnline ?? browserOnline;
  const fetchImpl = options.fetchImpl ?? ((...args) => fetch(...args));
  const digest = options.digest ?? defaultDigest;
  const persist = options.persist ?? defaultPersist;
  let statePromise: Promise<TimbreCacheStateRecord> | null = null;
  let persistRequested = false;
  const activeReads = new Map<string, number>();

  async function safe<T>(promise: Promise<T>, fallback: T): Promise<T> {
    try { return await promise; } catch { return fallback; }
  }

  async function ensureState(): Promise<TimbreCacheStateRecord> {
    if (statePromise) return statePromise;
    statePromise = (async () => {
      const timestamp = now();
      const existing = await safe(storage.getState(), undefined);
      if (!existing) {
        const state = emptyState(manifest.version, timestamp);
        await safe(storage.putState(state), undefined);
        return state;
      }
      if (existing.activeVersion === manifest.version) return existing;
      const state = { ...existing, activeVersion: manifest.version, versionChangedAt: timestamp };
      await safe(storage.putState(state), undefined);
      return state;
    })();
    return statePromise;
  }

  function fullUrl(instrumentId: string, url: string): string {
    const instrument = manifest.instruments[instrumentId];
    if (!instrument) throw new Error(`未知音色：${instrumentId}`);
    return `${baseUrl}${instrument.baseUrl}${url}`;
  }

  async function matches(bytes: ArrayBuffer, sample: TimbreManifestSample): Promise<boolean> {
    if (bytes.byteLength !== sample.bytes) return false;
    const actual = await digest(bytes);
    return actual === '' || actual === sample.sha256;
  }

  async function fetchBytes(url: string, cache: RequestCache): Promise<ArrayBuffer> {
    const response = await fetchImpl(url, { cache });
    if (!response.ok) throw new Error(`音频加载失败：${response.status}`);
    return response.arrayBuffer();
  }

  async function requestPersistOnce(): Promise<void> {
    if (persistRequested) return;
    persistRequested = true;
    try { await persist(); } catch { /* 持久化是尽力而为。 */ }
  }

  function instrumentBytes(instrumentId: string, version: string, keys: readonly string[]): number {
    const instrument = manifest.instruments[instrumentId];
    if (!instrument) return 0;
    let total = 0;
    for (const key of keys) {
      const parsed = parseSampleKey(key);
      if (parsed?.instrumentId !== instrumentId || parsed.version !== version) continue;
      const sample = Object.values(instrument.samples).find(item => item.url === parsed.url);
      total += sample?.bytes ?? 0;
    }
    return total;
  }

  async function refreshInstrument(
    instrumentId: string,
    version: string,
    timestamp: number,
    touch: boolean,
  ): Promise<void> {
    const keys = await safe(storage.listSampleKeys(), []);
    const currentKeys = keys.filter(key => {
      const parsed = parseSampleKey(key);
      return parsed?.instrumentId === instrumentId && parsed.version === version;
    });
    if (!currentKeys.length) return;
    const existing = await safe(storage.getInstrument(instrumentId), undefined);
    const recentlyTouched = touch && existing?.version === version
      && timestamp - existing.lastUsedAt < TOUCH_INTERVAL_MS;
    if (!recentlyTouched) {
      const record: CachedInstrumentRecord = {
        id: instrumentId,
        version,
        lastUsedAt: touch ? timestamp : existing?.lastUsedAt ?? timestamp,
        storedAt: existing?.storedAt ?? timestamp,
        bytes: instrumentBytes(instrumentId, version, currentKeys),
      };
      await safe(storage.putInstrument(record), undefined);
    }
    if (!touch) return;
    const oldKeys = keys.filter(key => {
      const parsed = parseSampleKey(key);
      return parsed?.instrumentId === instrumentId && parsed.version !== version;
    });
    await safe(storage.deleteSamples(oldKeys), undefined);
  }

  async function readSample(instrumentId: string, url: string): Promise<ArrayBuffer> {
    const instrument = manifest.instruments[instrumentId];
    const sample = instrument && Object.values(instrument.samples).find(item => item.url === url);
    if (!sample) throw new Error(`未知音色采样：${instrumentId}/${url}`);
    activeReads.set(instrumentId, (activeReads.get(instrumentId) ?? 0) + 1);
    try {
      const state = await ensureState();
      const key = createSampleKey(state.activeVersion, instrumentId, sample.url);
      const cached = await safe(storage.getSample(key), undefined);
      if (cached) return cached.bytes;

      const first = await fetchBytes(fullUrl(instrumentId, sample.url), 'no-cache');
      let bytes = first;
      let cacheable = await matches(first, sample);
      if (!cacheable) {
        bytes = await fetchBytes(fullUrl(instrumentId, sample.url), 'reload');
        cacheable = await matches(bytes, sample);
      }
      if (cacheable) {
        const timestamp = now();
        const record: CachedSampleRecord = {
          key,
          version: state.activeVersion,
          instrumentId,
          url: sample.url,
          bytes,
          size: bytes.byteLength,
          sha256: sample.sha256,
        };
        await safe(storage.putSample(record), undefined);
        await refreshInstrument(instrumentId, state.activeVersion, timestamp, false);
        await requestPersistOnce();
      }
      return bytes;
    } finally {
      const remaining = (activeReads.get(instrumentId) ?? 1) - 1;
      if (remaining > 0) activeReads.set(instrumentId, remaining);
      else activeReads.delete(instrumentId);
    }
  }

  async function markUsed(instrumentId: string): Promise<void> {
    const state = await ensureState();
    await refreshInstrument(instrumentId, state.activeVersion, now(), true);
  }

  async function sweep(currentInstrumentId: string | null): Promise<void> {
    const state = await ensureState();
    const timestamp = now();
    if (timestamp - state.lastSweepAt < SWEEP_INTERVAL_MS) return;
    if (!isOnline()) return;

    const instruments = await safe(storage.listInstruments(), []);
    const keys = await safe(storage.listSampleKeys(), []);
    const deleted = new Set<string>();

    for (const instrument of instruments) {
      if (instrument.id === currentInstrumentId || activeReads.has(instrument.id)) continue;
      const expired = timestamp - instrument.lastUsedAt > CACHE_TTL_MS;
      const oldVersionExpired = instrument.version !== state.activeVersion
        && timestamp - state.versionChangedAt > OLD_VERSION_GRACE_MS;
      if (expired || oldVersionExpired) deleted.add(instrument.id);
    }

    const remaining = instruments.filter(instrument => !deleted.has(instrument.id));
    let total = remaining.reduce((sum, instrument) => sum + instrument.bytes, 0);
    if (total > MAX_CACHE_BYTES) {
      const candidates = remaining
        .filter(instrument => instrument.id !== currentInstrumentId)
        .sort((a, b) => a.lastUsedAt - b.lastUsedAt);
      for (const instrument of candidates) {
        if (total <= MAX_CACHE_BYTES) break;
        deleted.add(instrument.id);
        total -= instrument.bytes;
      }
    }

    const oldVersionExpired = timestamp - state.versionChangedAt > OLD_VERSION_GRACE_MS;
    const keysToDelete = keys.filter(key => {
      const parsed = parseSampleKey(key);
      if (!parsed) return false;
      if (deleted.has(parsed.instrumentId)) return true;
      return oldVersionExpired && parsed.version !== state.activeVersion
        && parsed.instrumentId !== currentInstrumentId && !activeReads.has(parsed.instrumentId);
    });
    await safe(storage.deleteSamples(keysToDelete), undefined);
    for (const id of deleted) await safe(storage.deleteInstrument(id), undefined);

    const next: TimbreCacheStateRecord = { ...state, lastSweepAt: timestamp };
    await safe(storage.putState(next), undefined);
    statePromise = Promise.resolve(next);
  }

  return { readSample, markUsed, sweep };
}

const baseUrl = import.meta.env?.BASE_URL ?? '/';

/** Web 应用共用的音色缓存。 */
export const timbreCache = createTimbreCache({ manifest: TIMBRE_MANIFEST, baseUrl });

export function readTimbreSample(instrumentId: string, url: string): Promise<ArrayBuffer> {
  return timbreCache.readSample(instrumentId, url);
}

export function markTimbreUsed(instrumentId: string): Promise<void> {
  return timbreCache.markUsed(instrumentId);
}

export function sweepTimbreCache(currentInstrumentId: string | null): Promise<void> {
  return timbreCache.sweep(currentInstrumentId);
}
