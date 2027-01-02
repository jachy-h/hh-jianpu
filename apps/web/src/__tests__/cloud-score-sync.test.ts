import { beforeEach, describe, expect, it, vi } from 'vitest';
import { TestStorage } from './test-storage';
import { sha256Hex } from '../services/scoreHash';
import type {
  CloudScoreChange, CloudScorePushResponse, CloudScoreSnapshot, CloudScoreTombstoneKind,
} from '../services/cloudScores';

const api = vi.hoisted(() => ({
  fetch: vi.fn(),
  push: vi.fn(),
}));

vi.mock('../services/storageLocation', () => ({
  getActiveDirectoryHandle: vi.fn(async () => null),
  getSavedDirectoryHandle: vi.fn(async () => null),
  requestDirectoryPermission: vi.fn(async () => false),
  getStorageLocation: vi.fn(async () => ({ type: 'localStorage' })),
}));

vi.mock('../services/communityScores', () => ({
  communityConfigured: true,
  getCommunityClient: vi.fn(async () => { throw new Error('unused'); }),
}));

vi.mock('../services/cloudScores', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../services/cloudScores')>();
  return {
    ...actual,
    fetchCloudScoreSnapshot: (...args: unknown[]) => api.fetch(...args),
    pushCloudScoreChanges: (...args: unknown[]) => api.push(...args),
  };
});

const ACCOUNT_A = '00000000-0000-4000-8000-0000000000a1';
const ACCOUNT_B = '00000000-0000-4000-8000-0000000000b1';
const BASE_TIME = 1_700_000_000_000;

interface FakeScore {
  readonly id: string;
  title: string;
  source: string;
  community: unknown;
  createdAt: number;
  updatedAt: number;
  revision: number;
}

class FakeBackend {
  limit = 50;
  defaultLimit = 50;
  readonly scores = new Map<string, FakeScore>();
  readonly tombstones = new Map<string, { kind: CloudScoreTombstoneKind; revision: number }>();

  rowJson(score: FakeScore, includeSource = true) {
    return {
      id: score.id,
      title: score.title,
      sourceHash: sha256Hex(score.source),
      source: includeSource ? score.source : null,
      community: score.community ?? null,
      createdAt: score.createdAt,
      updatedAt: score.updatedAt,
      revision: score.revision,
      serverUpdatedAt: null,
    };
  }

  snapshot(knownHashes: Record<string, string> = {}): CloudScoreSnapshot {
    const scores = [...this.scores.values()].map((score) => {
      const hash = sha256Hex(score.source);
      return this.rowJson(score, knownHashes[score.id] !== hash);
    });
    const tombstones = [...this.tombstones.entries()].map(([id, tombstone]) => ({
      id,
      kind: tombstone.kind,
      revision: tombstone.revision,
      createdAt: null,
    }));
    return {
      limit: this.limit,
      defaultLimit: this.defaultLimit,
      used: this.scores.size,
      overLimit: this.scores.size > this.limit,
      scores,
      tombstones,
    };
  }

  push(changes: CloudScoreChange[]): CloudScorePushResponse {
    const results: CloudScorePushResponse['results'][number][] = [];
    const ordered = [
      ...changes.filter(change => change.op !== 'upsert'),
      ...changes.filter(change => change.op === 'upsert'),
    ];
    for (const change of ordered) {
      if (change.op !== 'upsert') {
        const existing = this.scores.get(change.id);
        if (!existing) {
          results.push({
            id: change.id, op: change.op, status: 'unchanged', revision: null,
            serverUpdatedAt: null, row: null, tombstone: null, reason: null,
          });
          continue;
        }
        if (change.base_revision === 0 || change.base_revision !== existing.revision) {
          results.push({
            id: change.id, op: change.op, status: 'conflict', revision: null,
            serverUpdatedAt: null, row: this.rowJson(existing), tombstone: null, reason: null,
          });
          continue;
        }
        this.scores.delete(change.id);
        const kind: CloudScoreTombstoneKind = change.op === 'delete' ? 'deleted' : 'released';
        this.tombstones.set(change.id, { kind, revision: existing.revision });
        results.push({
          id: change.id, op: change.op, status: 'applied', revision: null,
          serverUpdatedAt: null, row: null, tombstone: kind, reason: null,
        });
        continue;
      }
      const existing = this.scores.get(change.id);
      if (existing) {
        const sameContent = existing.title === change.title
          && existing.source === change.source
          && JSON.stringify(existing.community ?? null) === JSON.stringify(change.community ?? null)
          && existing.createdAt === change.created_at
          && existing.updatedAt === change.updated_at;
        if (sameContent) {
          results.push({
            id: change.id, op: 'upsert', status: 'unchanged', revision: existing.revision,
            serverUpdatedAt: null, row: null, tombstone: null, reason: null,
          });
          continue;
        }
        if (change.base_revision !== existing.revision) {
          results.push({
            id: change.id, op: 'upsert', status: 'conflict', revision: null,
            serverUpdatedAt: null, row: this.rowJson(existing), tombstone: null, reason: null,
          });
          continue;
        }
        existing.title = change.title;
        existing.source = change.source;
        existing.community = change.community;
        existing.createdAt = change.created_at;
        existing.updatedAt = change.updated_at;
        existing.revision += 1;
        this.tombstones.delete(change.id);
        results.push({
          id: change.id, op: 'upsert', status: 'applied', revision: existing.revision,
          serverUpdatedAt: null, row: null, tombstone: null, reason: null,
        });
        continue;
      }
      if (change.base_revision !== 0) {
        const tombstone = this.tombstones.get(change.id)?.kind ?? null;
        results.push({
          id: change.id, op: 'upsert', status: 'conflict', revision: null,
          serverUpdatedAt: null, row: null, tombstone, reason: null,
        });
        continue;
      }
      if (this.scores.size >= this.limit) {
        results.push({
          id: change.id, op: 'upsert', status: 'quota_exceeded', revision: null,
          serverUpdatedAt: null, row: null, tombstone: null, reason: null,
        });
        continue;
      }
      this.scores.set(change.id, {
        id: change.id,
        title: change.title,
        source: change.source,
        community: change.community,
        createdAt: change.created_at,
        updatedAt: change.updated_at,
        revision: 1,
      });
      this.tombstones.delete(change.id);
      results.push({
        id: change.id, op: 'upsert', status: 'applied', revision: 1,
        serverUpdatedAt: null, row: null, tombstone: null, reason: null,
      });
    }
    return {
      limit: this.limit,
      defaultLimit: this.defaultLimit,
      used: this.scores.size,
      overLimit: this.scores.size > this.limit,
      results,
    };
  }

  removeFromOtherDevice(id: string, kind: CloudScoreTombstoneKind | null = null): void {
    const existing = this.scores.get(id);
    this.scores.delete(id);
    if (kind && existing) {
      this.tombstones.set(id, { kind, revision: existing.revision });
    }
  }

  updateFromOtherDevice(id: string, patch: Partial<FakeScore>): void {
    const existing = this.scores.get(id);
    if (!existing) return;
    this.scores.set(id, {
      ...existing,
      ...patch,
      revision: existing.revision + 1,
    });
  }
}

let storage: TestStorage;
let backend: FakeBackend;

function seedScores(entries: readonly Record<string, unknown>[]): void {
  storage.setItem('hh-jianpu-my-scores', JSON.stringify(entries));
}

const localScore = (id: string, title: string, updatedAt = BASE_TIME, source = `Q 1 2 3 4 | // ${id}`) => ({
  id, title, source, createdAt: BASE_TIME, updatedAt,
});

beforeEach(() => {
  vi.resetModules();
  storage = new TestStorage();
  vi.stubGlobal('localStorage', storage);
  backend = new FakeBackend();
  api.fetch.mockReset();
  api.push.mockReset();
  api.fetch.mockImplementation((knownHashes: Record<string, string>) => Promise.resolve(backend.snapshot(knownHashes)));
  api.push.mockImplementation((changes: CloudScoreChange[]) => Promise.resolve(backend.push(changes)));
});

async function load() {
  const accounts = await import('../services/practiceAccount');
  const scores = await import('../services/myScores');
  const sync = await import('../services/cloudScoreSync');
  const config = await import('../cloudScoresConfig');
  return { accounts, scores, sync, config };
}

describe('我的谱子云同步', () => {
  it('开启后上传本机谱子并记录同步状态', async () => {
    seedScores([localScore('m_one', '一号'), localScore('m_two', '二号', BASE_TIME + 1000)]);
    const { accounts, sync } = await load();
    accounts.setPracticeAccount(ACCOUNT_A);

    const preview = await sync.previewCloudScoreEnable();
    expect(preview.localCount).toBe(2);
    expect(preview.uploadCount).toBe(2);
    expect(preview.defaultSelectedIds).toEqual(['m_two', 'm_one']);

    await sync.enableCloudScoreSync();
    expect(backend.scores.size).toBe(2);
    expect(backend.scores.get('m_one')?.title).toBe('一号');
    const state = sync.getCloudScoreSyncState();
    expect(state.enabled).toBe(true);
    expect(state.status).toBe('ready');
    expect(state.used).toBe(2);
    expect(state.limit).toBe(50);
    expect(state.lastSyncedAt).not.toBeNull();
    expect(state.itemStates.m_one?.status).toBe('synced');
    expect(state.itemStates.m_two?.status).toBe('synced');
  });

  it('超过额度时只上传选中的曲谱，移出云端腾出额度后可再同步另一首', async () => {
    backend.limit = 1;
    seedScores([
      localScore('m_old', '旧谱', BASE_TIME),
      localScore('m_new', '新谱', BASE_TIME + 1000),
    ]);
    const { accounts, sync } = await load();
    accounts.setPracticeAccount(ACCOUNT_A);

    const preview = await sync.previewCloudScoreEnable();
    expect(preview.availableSlots).toBe(1);
    expect(preview.defaultSelectedIds).toEqual(['m_new']);

    await sync.enableCloudScoreSync({ excludeIds: ['m_old'] });
    expect([...backend.scores.keys()]).toEqual(['m_new']);
    let state = sync.getCloudScoreSyncState();
    expect(state.used).toBe(1);
    expect(state.itemStates.m_new?.status).toBe('synced');
    expect(state.itemStates.m_old?.status).toBe('local_only');

    await sync.releaseCloudScore('m_new');
    expect(backend.scores.size).toBe(0);
    expect(backend.tombstones.get('m_new')?.kind).toBe('released');
    state = sync.getCloudScoreSyncState();
    expect(state.used).toBe(0);
    expect(state.itemStates.m_new?.status).toBe('local_only');

    // 同一首曲谱在移出后再次要求上传时，不应被旧 released 墓碑重新标记为仅本机。
    await sync.requestCloudScoreUpload('m_new');
    expect([...backend.scores.keys()]).toEqual(['m_new']);
    state = sync.getCloudScoreSyncState();
    expect(state.used).toBe(1);
    expect(state.itemStates.m_new?.status).toBe('synced');

    await sync.releaseCloudScore('m_new');
    await sync.requestCloudScoreUpload('m_old');
    expect([...backend.scores.keys()]).toEqual(['m_old']);
    state = sync.getCloudScoreSyncState();
    expect(state.used).toBe(1);
    expect(state.itemStates.m_old?.status).toBe('synced');
  });

  it('降低上限不删除已有云端曲谱但阻止新增，删除本机谱子释放云端额度', async () => {
    seedScores([
      localScore('m_a', '甲', BASE_TIME),
      localScore('m_b', '乙', BASE_TIME + 1000),
    ]);
    const { accounts, scores, sync } = await load();
    accounts.setPracticeAccount(ACCOUNT_A);
    await sync.enableCloudScoreSync();
    expect(backend.scores.size).toBe(2);

    backend.limit = 0;
    seedScores([
      localScore('m_a', '甲', BASE_TIME),
      localScore('m_b', '乙', BASE_TIME + 1000),
      localScore('m_c', '丙', BASE_TIME + 2000),
    ]);
    await sync.syncCloudScoresNow();
    expect(backend.scores.size).toBe(2);
    let state = sync.getCloudScoreSyncState();
    expect(state.overLimit).toBe(true);
    expect(state.itemStates.m_c?.status).toBe('quota');
    expect(state.itemStates.m_a?.status).toBe('synced');

    scores.deleteMyScore('m_a');
    await sync.syncCloudScoresNow();
    expect(backend.scores.has('m_a')).toBe(false);
    expect(backend.tombstones.get('m_a')?.kind).toBe('deleted');
    expect(backend.scores.size).toBe(1);
    state = sync.getCloudScoreSyncState();
    expect(state.used).toBe(1);
    expect(state.overLimit).toBe(true);
  });

  it('墓碑 deleted 删除本机副本，released 保留本机转为仅本机，本机改动保留冲突副本', async () => {
    seedScores([
      localScore('m_keep', '保留', BASE_TIME),
      localScore('m_del', '删除', BASE_TIME + 1000),
      localScore('m_mod', '本机修改', BASE_TIME + 2000),
    ]);
    const { accounts, scores, sync } = await load();
    accounts.setPracticeAccount(ACCOUNT_A);
    await sync.enableCloudScoreSync();
    expect(backend.scores.size).toBe(3);

    backend.removeFromOtherDevice('m_keep', 'released');
    backend.removeFromOtherDevice('m_del', 'deleted');
    backend.removeFromOtherDevice('m_mod', 'deleted');
    scores.updateMyScore('m_mod', { title: '本机修改', source: 'Q 5 5 5 5 |' });
    await sync.syncCloudScoresNow();

    const localAfter = scores.loadMyScores();
    expect(localAfter.some(score => score.id === 'm_keep')).toBe(true);
    expect(localAfter.some(score => score.id === 'm_del')).toBe(false);
    expect(localAfter.some(score => score.id === 'm_mod')).toBe(false);
    const copy = localAfter.find(score => score.title === '本机修改（冲突副本）');
    expect(copy).toBeDefined();
    expect(copy?.source).toBe('Q 5 5 5 5 |');
    expect(backend.scores.has(copy!.id)).toBe(true);
    expect(backend.scores.has('m_keep')).toBe(false);
    const state = sync.getCloudScoreSyncState();
    expect(state.itemStates.m_keep?.status).toBe('local_only');
    expect(state.itemStates.m_keep).toBeDefined();
  });

  it('两边同时修改时较新版本保留原 ID，较旧版本另存冲突副本并上传', async () => {
    seedScores([localScore('m_x', '原谱', BASE_TIME)]);
    const { accounts, scores, sync } = await load();
    accounts.setPracticeAccount(ACCOUNT_A);
    await sync.enableCloudScoreSync();

    scores.updateMyScore('m_x', { title: '本机改', source: 'Q 5 5 5 |' });
    const localNow = scores.findMyScore('m_x')!;
    backend.updateFromOtherDevice('m_x', {
      title: '云端改',
      source: 'Q 6 6 6 |',
      updatedAt: localNow.updatedAt + 1000,
    });
    await sync.syncCloudScoresNow();

    const local = scores.loadMyScores();
    const canonical = local.find(score => score.id === 'm_x');
    expect(canonical?.title).toBe('云端改');
    expect(canonical?.source).toBe('Q 6 6 6 |');
    const copy = local.find(score => score.title === '本机改（冲突副本）');
    expect(copy?.source).toBe('Q 5 5 5 |');
    expect(backend.scores.get('m_x')?.title).toBe('云端改');
    expect(backend.scores.get(copy!.id)?.title).toBe('本机改（冲突副本）');
    expect(backend.scores.size).toBe(2);
  });

  it('本机谱库损坏时中止同步，不把空库上传为删除', async () => {
    seedScores([localScore('m_safe', '安全', BASE_TIME)]);
    const { accounts, sync } = await load();
    accounts.setPracticeAccount(ACCOUNT_A);
    await sync.enableCloudScoreSync();
    expect(backend.scores.size).toBe(1);
    const pushCallsBefore = api.push.mock.calls.length;

    storage.setItem('hh-jianpu-my-scores', '{"broken":');
    await expect(sync.syncCloudScoresNow()).rejects.toThrow(await import('../cloudScoresConfig').then(module => module.cloudScoresText.readLibraryError));
    expect(api.push.mock.calls.length).toBe(pushCallsBefore);
    expect(backend.scores.has('m_safe')).toBe(true);
    expect(backend.tombstones.size).toBe(0);
    const state = sync.getCloudScoreSyncState();
    expect(state.status).toBe('error');
  });

  it('清空云端谱子会移出全部云端记录、关闭同步并保留本机曲谱', async () => {
    seedScores([
      localScore('m_c1', '清一', BASE_TIME),
      localScore('m_c2', '清二', BASE_TIME + 1000),
    ]);
    const { accounts, scores, sync } = await load();
    accounts.setPracticeAccount(ACCOUNT_A);
    await sync.enableCloudScoreSync();
    expect(backend.scores.size).toBe(2);

    await sync.clearCloudScores();
    expect(backend.scores.size).toBe(0);
    expect(backend.tombstones.get('m_c1')?.kind).toBe('released');
    expect(backend.tombstones.get('m_c2')?.kind).toBe('released');
    expect(scores.loadMyScores()).toHaveLength(2);
    const state = sync.getCloudScoreSyncState();
    expect(state.enabled).toBe(false);
    expect(state.status).toBe('disabled');
    expect(state.used).toBe(0);
  });

  it('放弃本机存储只清理本机云同步元数据，不请求删除云端', async () => {
    seedScores([localScore('m_d1', '留云端', BASE_TIME)]);
    const { accounts, sync } = await load();
    accounts.setPracticeAccount(ACCOUNT_A);
    await sync.enableCloudScoreSync();
    expect(backend.scores.size).toBe(1);
    const pushCallsBefore = api.push.mock.calls.length;

    sync.clearCloudScoreLocalState();
    expect(backend.scores.size).toBe(1);
    expect(api.push.mock.calls.length).toBe(pushCallsBefore);
    expect(storage.getItem(`hh-jianpu-cloud-scores:${ACCOUNT_A}`)).toBeNull();
    expect(sync.getCloudScoreSyncState().enabled).toBe(false);
  });

  it('关闭同步后不再上传本机变化；切换账号后使用新账号自己的开关与元数据', async () => {
    seedScores([localScore('m_off', '关闭同步', BASE_TIME)]);
    const { accounts, scores, sync } = await load();
    accounts.setPracticeAccount(ACCOUNT_A);
    await sync.enableCloudScoreSync();
    sync.disableCloudScoreSync();
    expect(sync.getCloudScoreSyncState().status).toBe('disabled');
    const pushCallsBefore = api.push.mock.calls.length;

    scores.updateMyScore('m_off', { title: '关闭期间修改' });
    await sync.syncCloudScoresNow();
    expect(api.push.mock.calls.length).toBe(pushCallsBefore);
    expect(backend.scores.get('m_off')?.title).toBe('关闭同步');

    accounts.setPracticeAccount(ACCOUNT_B);
    expect(sync.getCloudScoreSyncState().accountId).toBe(ACCOUNT_B);
    expect(sync.getCloudScoreSyncState().enabled).toBe(false);
  });
});
