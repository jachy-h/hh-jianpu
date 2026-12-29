import { beforeEach, describe, expect, it, vi } from 'vitest';
import { TestStorage } from './test-storage';
import type { ScoreCommunityLink } from '../services/communityScoreLink';

vi.mock('../services/storageLocation', () => ({
  getActiveDirectoryHandle: vi.fn(async () => null),
  getSavedDirectoryHandle: vi.fn(async () => null),
  requestDirectoryPermission: vi.fn(async () => false),
  getStorageLocation: vi.fn(async () => ({ type: 'localStorage' })),
}));

const SCORE_ID = '00000000-0000-4000-8000-0000000000a1';
const SHORT_ID = 'c_0123456789ab';

let storage: TestStorage;
beforeEach(() => {
  vi.resetModules();
  storage = new TestStorage();
  vi.stubGlobal('localStorage', storage);
});

async function makeLink(source: string, overrides: Partial<ScoreCommunityLink> = {}): Promise<ScoreCommunityLink> {
  const { scoreSourceHash } = await import('../services/scoreHash');
  return {
    scoreId: SCORE_ID,
    shortId: SHORT_ID,
    version: 1,
    sourceHash: scoreSourceHash(source),
    role: 'subscriber',
    ...overrides,
  };
}

describe('本地曲谱社区关联持久化与更新', () => {
  it('关联字段随曲谱存储、备份导出导入保留，旧数据与非法关联兼容', async () => {
    const library = await import('../services/myScores');
    const { serializeScoreFile } = await import('../services/myScores/scoreFiles');
    const score = library.createMyScore('Q 1 2 3 4 |', '社区曲谱');
    const link = await makeLink('Q 1 2 3 4 |', { syncedTitle: '社区曲谱', syncedTags: ['古风'] });
    library.setScoreCommunityLink(score.id, link);
    expect(library.findMyScore(score.id)?.community).toEqual(link);

    const single = serializeScoreFile(library.findMyScore(score.id)!);
    expect(single).toContain('"community"');
    expect(single).toContain(SCORE_ID);

    const backup = library.serializeMyScoresBackup();
    storage.removeItem('hh-jianpu-my-scores');
    expect(library.importScoreFile(backup)).toEqual({ imported: 1, skipped: 0 });
    expect(library.findMyScore(score.id)?.community).toEqual(link);

    storage.setItem('hh-jianpu-my-scores', JSON.stringify([{
      id: 'm_bad', title: '旧谱', source: 'Q 5 6 7 1 |', createdAt: 1, updatedAt: 1,
      community: { scoreId: 'bad', version: 'x', role: 'unknown' },
    }]));
    expect(library.findMyScore('m_bad')).toMatchObject({ id: 'm_bad', title: '旧谱' });
    expect(library.findMyScore('m_bad')?.community).toBeUndefined();
  });

  it('订阅自动更新要求角色与源码哈希匹配，更新失败不改动；确认后转 fork 保留来源', async () => {
    const library = await import('../services/myScores');
    const score = library.createMyScore('Q 1 2 3 4 |', '社区曲谱');
    library.setScoreCommunityLink(score.id, await makeLink('Q 1 2 3 4 |'));
    library.recordScorePracticeSession(score.id, 1000);
    const before = library.findMyScore(score.id)!;

    const nextSource = 'Q 5 6 7 1 |';
    const { scoreSourceHash } = await import('../services/scoreHash');
    const updated = library.applyCommunityUpdate(score.id, {
      title: '社区曲谱 2', source: nextSource, version: 2,
      sourceHash: scoreSourceHash(nextSource), shortId: SHORT_ID, tags: ['流行'],
    })!;
    expect(updated.id).toBe(score.id);
    expect(updated.createdAt).toBe(before.createdAt);
    expect(updated.practiceCount).toBe(before.practiceCount);
    expect(updated.lastPracticedAt).toBe(before.lastPracticedAt);
    expect(updated.community).toMatchObject({
      role: 'subscriber', version: 2, sourceHash: scoreSourceHash(nextSource), syncedTags: ['流行'],
    });

    // 本地源码已变（非订阅同步）时不再覆盖。
    storage.setItem('hh-jianpu-my-scores', JSON.stringify([{ ...updated, source: 'Q 9 9 9 9 |' }]));
    expect(library.applyCommunityUpdate(score.id, {
      title: '再次更新', source: 'Q 2 2 2 2 |', version: 3,
      sourceHash: scoreSourceHash('Q 2 2 2 2 |'),
    })).toBeNull();

    const forked = library.forkCommunityScore(score.id)!;
    expect(forked.community?.role).toBe('fork');
    expect(forked.community?.scoreId).toBe(SCORE_ID);
    expect(forked.community?.version).toBe(2);
    expect(library.forkCommunityScore(score.id)).toBeNull();

    const detached = library.setScoreCommunityLink(score.id, null)!;
    expect(detached.community).toBeUndefined();
    expect(library.findMyScore(score.id)?.community).toBeUndefined();
  });
});
