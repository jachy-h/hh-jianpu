import { describe, expect, it, vi } from 'vitest';
import {
  CACHE_TTL_MS,
  MAX_CACHE_BYTES,
  OLD_VERSION_GRACE_MS,
  SWEEP_INTERVAL_MS,
  createTimbreCache,
  type CachedInstrumentRecord,
  type CachedSampleRecord,
  type TimbreCacheStateRecord,
  type TimbreCacheStorage,
  type TimbreManifest,
} from '../services/timbreCache';

class MemoryStorage implements TimbreCacheStorage {
  readonly samples = new Map<string, CachedSampleRecord>();
  readonly instruments = new Map<string, CachedInstrumentRecord>();
  state: TimbreCacheStateRecord | undefined;
  failSampleWrites = false;

  async getSample(key: string) { return this.samples.get(key); }
  async putSample(record: CachedSampleRecord) {
    if (this.failSampleWrites) throw new Error('quota exceeded');
    this.samples.set(record.key, record);
  }
  async listSampleKeys() { return [...this.samples.keys()]; }
  async deleteSamples(keys: readonly string[]) { for (const key of keys) this.samples.delete(key); }
  async getInstrument(id: string) { return this.instruments.get(id); }
  async putInstrument(record: CachedInstrumentRecord) { this.instruments.set(record.id, record); }
  async deleteInstrument(id: string) { this.instruments.delete(id); }
  async listInstruments() { return [...this.instruments.values()]; }
  async getState() { return this.state; }
  async putState(record: TimbreCacheStateRecord) { this.state = record; }
}

const NOW = 1_000_000_000;
const sample = (url: string) => ({ url, bytes: 3, sha256: 'hash' });

const manifest = (version: string): TimbreManifest => ({
  version,
  instruments: {
    piano: { baseUrl: 'audio/', samples: { A0: sample('A0.mp3'), A1: sample('A1.mp3') } },
    violin: { baseUrl: 'audio/', samples: { A0: sample('violin/A0.mp3') } },
  },
});

const body = () => new Uint8Array([1, 2, 3]).buffer;
const fetchImpl = vi.fn(async () => new Response(body()));

function createCache(
  storage: MemoryStorage,
  options: {
    manifest?: TimbreManifest;
    now?: number;
    online?: boolean;
    fetch?: typeof fetch;
    digest?: (bytes: ArrayBuffer) => Promise<string>;
  } = {},
) {
  return createTimbreCache({
    manifest: options.manifest ?? manifest('v1'),
    baseUrl: '/',
    storage,
    now: () => options.now ?? NOW,
    isOnline: () => options.online ?? true,
    fetchImpl: options.fetch ?? (fetchImpl as unknown as typeof fetch),
    digest: options.digest ?? (async () => 'hash'),
    persist: async () => true,
  });
}

function seedInstrument(
  storage: MemoryStorage,
  id: string,
  version: string,
  lastUsedAt: number,
  bytes: number,
) {
  storage.instruments.set(id, { id, version, lastUsedAt, storedAt: lastUsedAt, bytes });
  storage.samples.set(`${version}|${id}|A0.mp3`, {
    key: `${version}|${id}|A0.mp3`,
    version,
    instrumentId: id,
    url: 'A0.mp3',
    bytes: body(),
    size: bytes,
    sha256: 'hash',
  });
}

describe('音色缓存', () => {
  it('写入压缩字节并在第二次读取时直接命中', async () => {
    const storage = new MemoryStorage();
    const fetch = vi.fn(async () => new Response(body()));
    const cache = createCache(storage, { fetch });
    const first = await cache.readSample('piano', 'A0.mp3');
    expect(new Uint8Array(first)).toEqual(new Uint8Array([1, 2, 3]));
    expect(fetch).toHaveBeenCalledOnce();
    expect(storage.samples.size).toBe(1);
    expect(storage.instruments.get('piano')).toMatchObject({ version: 'v1', bytes: 3 });

    const second = await cache.readSample('piano', 'A0.mp3');
    expect(new Uint8Array(second)).toEqual(new Uint8Array([1, 2, 3]));
    expect(fetch).toHaveBeenCalledOnce();
    await cache.markUsed('piano');
    expect(storage.instruments.get('piano')?.lastUsedAt).toBe(NOW);
  });

  it('版本变化后重新下载，并在新版本完整使用后删除该音色的旧版本', async () => {
    const storage = new MemoryStorage();
    const fetch = vi.fn(async () => new Response(body()));
    const first = createCache(storage, { fetch });
    await first.readSample('piano', 'A0.mp3');
    expect(storage.samples.size).toBe(1);

    const second = createCache(storage, { manifest: manifest('v2'), fetch });
    await second.readSample('piano', 'A0.mp3');
    expect(fetch).toHaveBeenCalledTimes(2);
    expect(storage.samples.size).toBe(2);
    await second.markUsed('piano');
    expect([...storage.samples.keys()]).toEqual(['v2|piano|A0.mp3']);
    expect(storage.instruments.get('piano')?.version).toBe('v2');
  });

  it('30 天未使用的非当前音色会被清理，当前音色保留', async () => {
    const storage = new MemoryStorage();
    seedInstrument(storage, 'piano', 'v1', NOW - CACHE_TTL_MS - 1, 3);
    storage.state = { key: 'state', activeVersion: 'v1', versionChangedAt: NOW, lastSweepAt: 0 };
    const cache = createCache(storage);

    await cache.sweep('violin');
    expect(storage.instruments.has('piano')).toBe(false);
    expect(storage.samples.size).toBe(0);

    seedInstrument(storage, 'piano', 'v1', NOW - CACHE_TTL_MS - 1, 3);
    storage.state = { key: 'state', activeVersion: 'v1', versionChangedAt: NOW, lastSweepAt: 0 };
    await createCache(storage).sweep('piano');
    expect(storage.instruments.has('piano')).toBe(true);
  });

  it('旧清单版本超过 7 天宽限后清理，宽限内保留', async () => {
    const storage = new MemoryStorage();
    seedInstrument(storage, 'piano', 'v1', NOW - 1000, 3);
    storage.state = {
      key: 'state',
      activeVersion: 'v2',
      versionChangedAt: NOW - OLD_VERSION_GRACE_MS - 1,
      lastSweepAt: 0,
    };
    await createCache(storage, { manifest: manifest('v2') }).sweep('violin');
    expect(storage.instruments.has('piano')).toBe(false);

    seedInstrument(storage, 'piano', 'v1', NOW - 1000, 3);
    storage.state = {
      key: 'state',
      activeVersion: 'v2',
      versionChangedAt: NOW - OLD_VERSION_GRACE_MS + 1000,
      lastSweepAt: 0,
    };
    await createCache(storage, { manifest: manifest('v2') }).sweep('violin');
    expect(storage.instruments.has('piano')).toBe(true);
  });

  it('超过 20 MB 时按最近使用时间淘汰，当前音色不参与', async () => {
    const storage = new MemoryStorage();
    const half = MAX_CACHE_BYTES / 2 - 1;
    seedInstrument(storage, 'oldest', 'v1', NOW - 3000, half);
    seedInstrument(storage, 'middle', 'v1', NOW - 2000, half);
    seedInstrument(storage, 'current', 'v1', NOW - 1000, half);
    storage.state = { key: 'state', activeVersion: 'v1', versionChangedAt: NOW, lastSweepAt: 0 };

    await createCache(storage).sweep('current');
    expect(storage.instruments.has('oldest')).toBe(false);
    expect(storage.instruments.has('middle')).toBe(true);
    expect(storage.instruments.has('current')).toBe(true);
  });

  it('离线时不清理，并且每天最多扫描一次', async () => {
    const storage = new MemoryStorage();
    seedInstrument(storage, 'piano', 'v1', NOW - CACHE_TTL_MS - 1, 3);
    storage.state = { key: 'state', activeVersion: 'v1', versionChangedAt: NOW, lastSweepAt: 0 };

    await createCache(storage, { online: false }).sweep('violin');
    expect(storage.instruments.has('piano')).toBe(true);

    storage.state = { key: 'state', activeVersion: 'v1', versionChangedAt: NOW, lastSweepAt: NOW - SWEEP_INTERVAL_MS + 1000 };
    await createCache(storage).sweep('violin');
    expect(storage.instruments.has('piano')).toBe(true);

    storage.state = { key: 'state', activeVersion: 'v1', versionChangedAt: NOW, lastSweepAt: NOW - SWEEP_INTERVAL_MS - 1 };
    await createCache(storage).sweep('violin');
    expect(storage.instruments.has('piano')).toBe(false);
  });

  it('配额写入失败时仍返回压缩字节，不阻断播放', async () => {
    const storage = new MemoryStorage();
    storage.failSampleWrites = true;
    const cache = createCache(storage);
    const bytes = await cache.readSample('piano', 'A0.mp3');
    expect(new Uint8Array(bytes)).toEqual(new Uint8Array([1, 2, 3]));
    expect(storage.samples.size).toBe(0);
  });

  it('哈希不匹配时用 cache reload 重取，匹配后再写入缓存', async () => {
    const storage = new MemoryStorage();
    let attempt = 0;
    const fetch = vi.fn(async (_url: URL | RequestInfo, _init?: RequestInit) => {
      attempt++;
      return new Response(new Uint8Array(attempt === 1 ? [9, 9, 9] : [1, 2, 3]));
    });
    const digest = vi.fn(async (bytes: ArrayBuffer) => new Uint8Array(bytes)[0] === 1 ? 'hash' : 'bad');
    const cache = createCache(storage, { fetch, digest });
    await cache.readSample('piano', 'A0.mp3');
    expect(fetch).toHaveBeenCalledTimes(2);
    expect(fetch.mock.calls[1][1]).toMatchObject({ cache: 'reload' });
    expect(storage.samples.size).toBe(1);
  });
});
