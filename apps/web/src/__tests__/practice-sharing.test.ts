import { beforeEach, describe, expect, it, vi } from 'vitest';
import { TestStorage } from './test-storage';

const api = vi.hoisted(() => ({
  getSharing: vi.fn(),
  setSharing: vi.fn(),
  sync: vi.fn(),
  syncScores: vi.fn(),
}));

vi.mock('../services/storageLocation', () => ({
  getActiveDirectoryHandle: vi.fn(async () => null),
  getSavedDirectoryHandle: vi.fn(async () => null),
  requestDirectoryPermission: vi.fn(async () => false),
  getStorageLocation: vi.fn(async () => ({ type: 'localStorage' })),
}));

vi.mock('../services/communityScores', () => ({
  communityConfigured: true,
  getCommunityPracticeSharing: (...args: unknown[]) => api.getSharing(...args),
  setCommunityPracticeSharing: (...args: unknown[]) => api.setSharing(...args),
  syncCommunityPracticeStats: (...args: unknown[]) => api.sync(...args),
}));

vi.mock('../services/communityScorePractice', () => ({
  syncCommunityScorePractices: (...args: unknown[]) => api.syncScores(...args),
}));

const SESSIONS_KEY = 'hh-jianpu-practice-sessions';
const LOG_KEY = 'hh-jianpu-practice-log';
const COMMUNITY_SCORE_A = '11111111-1111-4111-8111-111111111111';
const COMMUNITY_SCORE_B = '22222222-2222-4222-8222-222222222222';

let storage: TestStorage;

function seedPracticeData() {
  const dec10 = new Date(2026, 11, 10, 10, 0, 0).getTime();
  const dec11 = new Date(2026, 11, 11, 11, 0, 0).getTime();
  storage.setItem(LOG_KEY, JSON.stringify({ '2026-12-10': 2 }));
  storage.setItem(SESSIONS_KEY, JSON.stringify({
    sessions: [
      { id: 's1', scoreId: 'score-1', at: dec10, durationSec: 30, communityScoreId: COMMUNITY_SCORE_A },
      { id: 's2', scoreId: 'score-1', at: dec10 + 5_000, durationSec: 15, total: 90, communityScoreId: COMMUNITY_SCORE_A },
      { id: 's3', scoreId: 'score-2', at: dec11, durationSec: 45, communityScoreId: COMMUNITY_SCORE_B },
      { id: 's4', scoreId: 'score-2', at: dec11 + 5_000 },
    ],
    baselines: { 'score-1': { count: 1, lastPracticedAt: dec10, seededAt: dec10 } },
    deleted: {},
  }));
  return { dec10, dec11 };
}

beforeEach(() => {
  vi.resetModules();
  storage = new TestStorage();
  vi.stubGlobal('localStorage', storage);
  api.getSharing.mockReset();
  api.setSharing.mockReset();
  api.sync.mockReset();
  api.syncScores.mockReset();
  api.syncScores.mockResolvedValue(undefined);
});

describe('练习分享本地汇总', () => {
  it('汇总旧每日记录与会话，按时长累计并按本地日期分组', async () => {
    const { dec10, dec11 } = seedPracticeData();
    const sharing = await import('../services/practiceSharing');
    const summary = sharing.summarizeLocalPracticeSharing();
    expect(summary.days).toEqual([
      { date: '2026-12-10', practice_count: 4, duration_seconds: 45 },
      { date: '2026-12-11', practice_count: 2, duration_seconds: 45 },
    ]);
    expect(summary.practice_count).toBe(6);
    expect(summary.practice_duration_seconds).toBe(90);
    expect(summary.active_days).toBe(2);
    expect(summary.last_practiced_at).toBe(new Date(dec11 + 5_000).toISOString());
    expect(summary.scores).toEqual([
      { score_id: COMMUNITY_SCORE_B, last_practiced_at: new Date(dec11).toISOString() },
      { score_id: COMMUNITY_SCORE_A, last_practiced_at: new Date(dec10 + 5_000).toISOString() },
    ]);
  });

  it('本地曲谱回填社区来源后，最近练习时间进入按曲谱同步载荷', async () => {
    const at = new Date(2026, 11, 12, 9, 0, 0).getTime();
    storage.setItem(SESSIONS_KEY, JSON.stringify({
      sessions: [{ id: 's1', scoreId: 'local-1', at }],
      baselines: {},
      deleted: {},
    }));
    const sessions = await import('../services/practiceSessions');
    expect(sessions.attachCommunityScoreToPracticeSessions('local-1', COMMUNITY_SCORE_A)).toBe(true);
    const sharing = await import('../services/practiceSharing');
    expect(sharing.summarizeLocalPracticeSharing().scores).toEqual([{
      score_id: COMMUNITY_SCORE_A,
      last_practiced_at: new Date(at).toISOString(),
    }]);
  });

  it('没有练习时返回空汇总与 null 最近练习时间', async () => {
    const sharing = await import('../services/practiceSharing');
    expect(sharing.summarizeLocalPracticeSharing()).toEqual({
      days: [],
      practice_count: 0,
      practice_duration_seconds: 0,
      active_days: 0,
      last_practiced_at: null,
      scores: [],
    });
  });

  it('设备 ID 持久且稳定，非法值会被替换，缓存可开关', async () => {
    const sharing = await import('../services/practiceSharing');
    const first = sharing.getPracticeDeviceId();
    expect(first).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i);
    expect(sharing.getPracticeDeviceId()).toBe(first);
    expect(storage.getItem(sharing.PRACTICE_DEVICE_ID_KEY)).toBe(first);

    storage.setItem(sharing.PRACTICE_DEVICE_ID_KEY, 'not-a-uuid');
    const replacement = sharing.getPracticeDeviceId();
    expect(replacement).not.toBe('not-a-uuid');
    expect(replacement).toMatch(/^[0-9a-f]{8}-/);

    expect(sharing.isPracticeSharingCachedEnabled()).toBe(true);
    sharing.cachePracticeSharingEnabled(false);
    expect(sharing.isPracticeSharingCachedEnabled()).toBe(false);
    sharing.cachePracticeSharingEnabled(true);
    expect(sharing.isPracticeSharingCachedEnabled()).toBe(true);
    sharing.clearPracticeSharingCache();
    expect(sharing.isPracticeSharingCachedEnabled()).toBe(true);
  });
});

describe('练习分享同步', () => {
  it('读取状态：关闭时只缓存关闭；开启时同步本设备每日汇总并返回账号聚合', async () => {
    const sharing = await import('../services/practiceSharing');
    api.getSharing.mockResolvedValueOnce({
      enabled: false, practice_count: 0, practice_duration_seconds: 0, active_days: 0, last_practiced_at: null,
    });
    const disabled = await sharing.loadCommunityPracticeSharing();
    expect(disabled.enabled).toBe(false);
    expect(api.sync).not.toHaveBeenCalled();
    expect(sharing.isPracticeSharingCachedEnabled()).toBe(false);

    seedPracticeData();
    api.getSharing.mockResolvedValueOnce({
      enabled: true, practice_count: 5, practice_duration_seconds: 90, active_days: 2, last_practiced_at: null,
    });
    api.sync.mockResolvedValueOnce({
      enabled: true, practice_count: 9, practice_duration_seconds: 200, active_days: 3, last_practiced_at: '2026-12-19T10:00:00.000Z',
    });
    const enabled = await sharing.loadCommunityPracticeSharing();
    expect(api.sync).toHaveBeenCalledWith(
      sharing.getPracticeDeviceId(),
      [
        { date: '2026-12-10', practice_count: 4, duration_seconds: 45 },
        { date: '2026-12-11', practice_count: 2, duration_seconds: 45 },
      ],
      expect.any(String),
    );
    expect(api.syncScores).toHaveBeenCalledWith(sharing.getPracticeDeviceId(), [
      { score_id: COMMUNITY_SCORE_B, last_practiced_at: new Date(new Date(2026, 11, 11, 11, 0, 0).getTime()).toISOString() },
      { score_id: COMMUNITY_SCORE_A, last_practiced_at: new Date(new Date(2026, 11, 10, 10, 0, 5).getTime()).toISOString() },
    ]);
    expect(enabled.practice_count).toBe(9);
    expect(sharing.isPracticeSharingCachedEnabled()).toBe(true);
  });

  it('开启上传本设备统计，关闭上传空列表并清除缓存', async () => {
    seedPracticeData();
    const sharing = await import('../services/practiceSharing');
    api.setSharing.mockResolvedValueOnce({
      enabled: true, practice_count: 5, practice_duration_seconds: 90, active_days: 2, last_practiced_at: null,
    });
    const enabled = await sharing.updateCommunityPracticeSharing(true);
    expect(enabled.enabled).toBe(true);
    expect(api.setSharing).toHaveBeenCalledWith(
      true,
      sharing.getPracticeDeviceId(),
      expect.arrayContaining([{ date: '2026-12-10', practice_count: 4, duration_seconds: 45 }]),
      expect.any(String),
    );
    expect(sharing.isPracticeSharingCachedEnabled()).toBe(true);

    api.setSharing.mockResolvedValueOnce({
      enabled: false, practice_count: 0, practice_duration_seconds: 0, active_days: 0, last_practiced_at: null,
    });
    const disabled = await sharing.updateCommunityPracticeSharing(false);
    expect(disabled.enabled).toBe(false);
    expect(api.setSharing).toHaveBeenLastCalledWith(false, sharing.getPracticeDeviceId(), [], null);
    expect(sharing.isPracticeSharingCachedEnabled()).toBe(false);
  });

  it('练习结束同步只在缓存开启时调用；服务端返回关闭时清除缓存', async () => {
    seedPracticeData();
    const sharing = await import('../services/practiceSharing');
    api.sync.mockResolvedValueOnce({
      enabled: true, practice_count: 5, practice_duration_seconds: 90, active_days: 2, last_practiced_at: null,
    });
    await sharing.syncSharedPracticeIfEnabled();
    expect(api.sync).toHaveBeenCalledTimes(1);
    expect(api.syncScores).toHaveBeenCalledTimes(1);
    expect(sharing.isPracticeSharingCachedEnabled()).toBe(true);

    sharing.cachePracticeSharingEnabled(false);
    await sharing.syncSharedPracticeIfEnabled();
    expect(api.sync).toHaveBeenCalledTimes(1);
    expect(api.syncScores).toHaveBeenCalledTimes(1);

    sharing.cachePracticeSharingEnabled(true);
    api.sync.mockResolvedValueOnce({
      enabled: false, practice_count: 0, practice_duration_seconds: 0, active_days: 0, last_practiced_at: null,
    });
    await sharing.syncSharedPracticeIfEnabled();
    expect(api.sync).toHaveBeenCalledTimes(2);
    expect(api.syncScores).toHaveBeenCalledTimes(1);
    expect(sharing.isPracticeSharingCachedEnabled()).toBe(false);
  });
});
