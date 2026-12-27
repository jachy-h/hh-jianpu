import { beforeEach, describe, expect, it, vi } from 'vitest';
import { TestStorage } from './test-storage';
import type { CommunityScore } from '../services/communityScores';

const communityMock = vi.hoisted(() => ({
  configured: true,
  getCommunityScore: vi.fn(),
}));

vi.mock('../services/communityScores', () => ({
  get communityConfigured() { return communityMock.configured; },
  getCommunityScore: (...args: unknown[]) => communityMock.getCommunityScore(...args),
}));

vi.mock('../services/storageLocation', () => ({
  getActiveDirectoryHandle: vi.fn(async () => null),
  getSavedDirectoryHandle: vi.fn(async () => null),
  requestDirectoryPermission: vi.fn(async () => false),
  getStorageLocation: vi.fn(async () => ({ type: 'localStorage' })),
}));

const SCORE_ID = '00000000-0000-4000-8000-0000000000a1';
const OTHER_ID = '00000000-0000-4000-8000-0000000000b2';
const SHORT_ID = 'c_0123456789ab';

let storage: TestStorage;

beforeEach(() => {
  vi.resetModules();
  storage = new TestStorage();
  vi.stubGlobal('localStorage', storage);
  communityMock.configured = true;
  communityMock.getCommunityScore.mockReset();
});

function entry(overrides: Partial<CommunityScore> = {}): CommunityScore {
  return {
    id: SCORE_ID,
    short_id: SHORT_ID,
    title: '社区测试曲',
    version: 1,
    updated_at: '2026-12-27',
    source: 'Q 1 2 3 4 |',
    tags: ['古风'],
    source_hash: '',
    ...overrides,
  };
}

function scoreHash(source: string): Promise<string> {
  return import('../services/scoreHash').then(module => module.scoreSourceHash(source));
}

describe('社区曲谱打开与订阅副本解析', () => {
  it('首次打开创建带本地 ID 的订阅副本，再次打开复用同一条', async () => {
    const { resolveCommunityScoreOpen } = await import('../services/communityScoreSync');
    const library = await import('../services/myScores');
    const first = resolveCommunityScoreOpen(entry());
    expect(first.created).toBe(true);
    expect(first.bound).toBe(true);
    const saved = library.findMyScore(first.localId)!;
    expect(saved.title).toBe('社区测试曲');
    expect(saved.source).toBe('Q 1 2 3 4 |');
    expect(saved.community).toMatchObject({
      scoreId: SCORE_ID, shortId: SHORT_ID, version: 1, role: 'subscriber',
      sourceHash: await scoreHash('Q 1 2 3 4 |'),
    });
    expect(saved.community?.syncedTags).toEqual(['古风']);
    expect(library.loadMyScores()).toHaveLength(1);

    const second = resolveCommunityScoreOpen(entry());
    expect(second).toMatchObject({ localId: first.localId, created: false, bound: false });
    expect(library.loadMyScores()).toHaveLength(1);
  });

  it('同源码未关联本地谱绑定为订阅而不是重复建谱，已关联其他社区的不被抢占', async () => {
    const { resolveCommunityScoreOpen } = await import('../services/communityScoreSync');
    const library = await import('../services/myScores');
    const existing = library.createMyScore('Q 1 2 3 4 |', '本地同名');
    const resolved = resolveCommunityScoreOpen(entry());
    expect(resolved).toMatchObject({ localId: existing.id, created: false, bound: true });
    expect(library.loadMyScores()).toHaveLength(1);
    expect(library.findMyScore(existing.id)?.community?.role).toBe('subscriber');

    const other = library.createMyScore('Q 5 6 7 1 |', '其他同源码');
    library.setScoreCommunityLink(other.id, {
      scoreId: OTHER_ID, shortId: 'c_zzzzzzzzzzzz', version: 3, role: 'owner',
      sourceHash: await scoreHash('Q 5 6 7 1 |'),
    });
    const otherEntry = entry({ id: OTHER_ID, short_id: 'c_zzzzzzzzzzzz', title: '另一个社区', source: 'Q 5 6 7 1 |', version: 3 });
    const kept = resolveCommunityScoreOpen(otherEntry);
    expect(kept).toMatchObject({ localId: other.id, created: false, bound: false });
    expect(library.findMyScore(other.id)?.community?.role).toBe('owner');
    expect(library.findMyScore(other.id)?.title).toBe('其他同源码');
  });
});

describe('订阅副本自动更新与保护', () => {
  it('社区版本更新时替换标题与谱文并保留本地 ID、创建时间和练习记录', async () => {
    const { resolveCommunityScoreOpen, refreshCommunityLinkedScore, practiceBindingForLocalScore } =
      await import('../services/communityScoreSync');
    const library = await import('../services/myScores');
    const { localId } = resolveCommunityScoreOpen(entry());
    const before = library.findMyScore(localId)!;
    library.recordScorePracticeSession(localId, 12345);
    const withPractice = library.findMyScore(localId)!;

    const nextSource = 'Q 5 6 7 1 |';
    const next = entry({ version: 2, title: '社区测试曲（修订）', source: nextSource, tags: ['流行'] });
    const result = await refreshCommunityLinkedScore(localId, { entry: next });
    expect(result.status).toBe('updated');
    const after = library.findMyScore(localId)!;
    expect(after.id).toBe(localId);
    expect(after.createdAt).toBe(before.createdAt);
    expect(after.title).toBe('社区测试曲（修订）');
    expect(after.source).toBe(nextSource);
    expect(after.practiceCount).toBe(withPractice.practiceCount);
    expect(after.lastPracticedAt).toBe(withPractice.lastPracticedAt);
    expect(after.community).toMatchObject({
      version: 2, sourceHash: await scoreHash(nextSource), role: 'subscriber',
    });
    expect(after.community?.syncedTags).toEqual(['流行']);
    expect(practiceBindingForLocalScore(after)).toEqual({
      id: SCORE_ID, sourceHash: await scoreHash(nextSource),
    });
  });

  it('同版本不修改；本地被改动过的订阅谱转为 fork 保护；owner/fork 不自动更新', async () => {
    const { resolveCommunityScoreOpen, refreshCommunityLinkedScore } = await import('../services/communityScoreSync');
    const library = await import('../services/myScores');
    const { localId } = resolveCommunityScoreOpen(entry());
    {
      const result = await refreshCommunityLinkedScore(localId, { entry: entry() });
      expect(result.status).toBe('unchanged');
    }

    // 模拟异常情况下订阅本地内容已被改写：不覆盖，转为 fork。
    const saved = library.findMyScore(localId)!;
    storage.setItem('hh-jianpu-my-scores', JSON.stringify([{ ...saved, source: 'Q 9 9 9 9 |' }]));
    const next = entry({ version: 2, source: 'Q 5 6 7 1 |' });
    const protectedResult = await refreshCommunityLinkedScore(localId, { entry: next });
    expect(protectedResult.status).toBe('forked');
    const forked = library.findMyScore(localId)!;
    expect(forked.community?.role).toBe('fork');
    expect(forked.source).toBe('Q 9 9 9 9 |');

    const ownerScore = library.createMyScore('Q 1 1 1 1 |', '发布者');
    library.setScoreCommunityLink(ownerScore.id, {
      scoreId: SCORE_ID, shortId: SHORT_ID, version: 1, role: 'owner',
      sourceHash: await scoreHash('Q 1 1 1 1 |'), syncedTitle: '发布者',
    });
    expect((await refreshCommunityLinkedScore(ownerScore.id, { entry: entry({ version: 2 }) })).status).toBe('skipped');
    expect(library.findMyScore(ownerScore.id)?.source).toBe('Q 1 1 1 1 |');
    expect((await refreshCommunityLinkedScore(localId, { entry: entry({ version: 3 }) })).status).toBe('skipped');
  });

  it('远端曲谱已撤下时只报告 removed 不删除本地，网络错误向上抛出', async () => {
    const { resolveCommunityScoreOpen, refreshCommunityLinkedScore } = await import('../services/communityScoreSync');
    const library = await import('../services/myScores');
    const { localId } = resolveCommunityScoreOpen(entry());
    communityMock.getCommunityScore.mockResolvedValueOnce(null);
    await expect(refreshCommunityLinkedScore(localId)).resolves.toMatchObject({ status: 'removed' });
    expect(library.findMyScore(localId)).not.toBeNull();

    communityMock.getCommunityScore.mockRejectedValueOnce(new Error('offline'));
    await expect(refreshCommunityLinkedScore(localId)).rejects.toThrow('offline');
    expect(library.findMyScore(localId)).not.toBeNull();

    communityMock.configured = false;
    await expect(refreshCommunityLinkedScore(localId)).resolves.toEqual({ status: 'skipped' });
  });
});

describe('社区关联与发布结果构造', () => {
  it('解析本地关联字段，拒绝非法 ID/角色/哈希并忽略无效字段', async () => {
    const { normalizeScoreCommunityLink, hasLocalCommunityChanges } = await import('../services/communityScoreLink');
    const hash = await scoreHash('Q 1 2 3 4 |');
    expect(normalizeScoreCommunityLink({
      scoreId: SCORE_ID, shortId: SHORT_ID, version: 2, sourceHash: hash, role: 'owner',
      syncedTitle: '改名前', syncedTags: ['古风', ' '], parent: { scoreId: OTHER_ID, shortId: 'c_zzzzzzzzzzzz', version: 1 },
    })).toEqual({
      scoreId: SCORE_ID, shortId: SHORT_ID, version: 2, sourceHash: hash, role: 'owner',
      syncedTitle: '改名前', syncedTags: ['古风'], parent: { scoreId: OTHER_ID, shortId: 'c_zzzzzzzzzzzz', version: 1 },
    });
    expect(normalizeScoreCommunityLink({ scoreId: 'bad', version: 1, sourceHash: hash, role: 'owner' })).toBeUndefined();
    expect(normalizeScoreCommunityLink({ scoreId: SCORE_ID, version: 0, sourceHash: hash, role: 'owner' })).toBeUndefined();
    expect(normalizeScoreCommunityLink({ scoreId: SCORE_ID, version: 1, sourceHash: 'bad', role: 'owner' })).toBeUndefined();
    expect(normalizeScoreCommunityLink({ scoreId: SCORE_ID, version: 1, sourceHash: hash, role: 'other' })).toBeUndefined();

    const base = {
      id: 'm_test', title: '改名前', source: 'Q 1 2 3 4 |', createdAt: 1, updatedAt: 1,
      community: { scoreId: SCORE_ID, version: 1, sourceHash: hash, role: 'owner' as const, syncedTitle: '改名前' },
    };
    expect(hasLocalCommunityChanges(base)).toBe(false);
    expect(hasLocalCommunityChanges({ ...base, title: '改名后' })).toBe(true);
    expect(hasLocalCommunityChanges({ ...base, source: 'Q 5 6 7 1 |' })).toBe(true);
    expect(hasLocalCommunityChanges({ ...base, community: { ...base.community, role: 'subscriber' } })).toBe(false);
  });

  it('从发布/更新结果生成 owner 关联，带来源血缘；源码哈希不符时不生成', async () => {
    const { ownerLinkFromCommunityResult } = await import('../services/communityScoreSync');
    const hash = await scoreHash('Q 1 2 3 4 |');
    const link = ownerLinkFromCommunityResult({
      id: SCORE_ID, short_id: SHORT_ID, title: '新谱', version: 2,
      updated_at: '2026-12-27', tags: ['流行'], source_hash: hash,
      parent_id: OTHER_ID, parent_short_id: 'c_zzzzzzzzzzzz', parent_version: 1,
    }, 'Q 1 2 3 4 |');
    expect(link).toEqual({
      scoreId: SCORE_ID, shortId: SHORT_ID, version: 2, sourceHash: hash, role: 'owner',
      syncedTitle: '新谱', syncedTags: ['流行'],
      parent: { scoreId: OTHER_ID, shortId: 'c_zzzzzzzzzzzz', version: 1 },
    });
    expect(ownerLinkFromCommunityResult({
      id: SCORE_ID, short_id: SHORT_ID, title: '新谱', version: 1,
      updated_at: '2026-12-27', tags: [], source_hash: hash,
    }, 'Q 5 6 7 1 |')).toBeUndefined();
  });
});
