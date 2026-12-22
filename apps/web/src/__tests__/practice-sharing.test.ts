import { beforeEach, describe, expect, it, vi } from 'vitest';
import { TestStorage } from './test-storage';

const api = vi.hoisted(() => ({
  getSharing: vi.fn(),
  sync: vi.fn<typeof import('../services/communityScores').syncCommunityPracticeEvents>(),
  syncPersonal: vi.fn(),
  getPersonalPage: vi.fn(),
  getSession: vi.fn(),
  subscribe: vi.fn(),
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
  getCommunityClient: async () => ({ auth: { getSession: api.getSession, onAuthStateChange: api.subscribe } }),
  syncCommunityPracticeEvents: api.sync,
  syncCommunityPersonalPractice: (...args: unknown[]) => api.syncPersonal(...args),
  getCommunityPersonalPracticePage: (...args: unknown[]) => api.getPersonalPage(...args),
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
  api.sync.mockReset();
  api.syncPersonal.mockReset();
  api.getPersonalPage.mockReset();
  api.syncPersonal.mockResolvedValue({ acceptedIds: [], conflictedIds: [], conflictedCount: 0 });
  api.getPersonalPage.mockResolvedValue({ events: [], legacyDays: [], cursor: 0, hasMore: false });
  api.getSession.mockReset();
  api.subscribe.mockReset();
  loginAs('account-a');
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

const shared = { enabled: true, practice_count: 6, practice_duration_seconds: 90, active_days: 2, last_practiced_at: null };
const disabled = { enabled: false, practice_count: 0, practice_duration_seconds: 0, active_days: 0, last_practiced_at: null };

function loginAs(id: string | null) {
  api.getSession.mockResolvedValue({ data: { session: id ? { user: { id } } : null }, error: null });
}

async function ownSeedData(accountId: string) {
  const accounts = await import('../services/practiceAccount');
  for (const id of ['s1', 's2', 's3', 's4']) accounts.assignPracticeSessionOwner(id, accountId);
  accounts.claimLegacyPracticeForAccount(accountId, { '2026-12-10': 2 });
}

describe('练习分享同步', () => {
  it('只上传已归属当前账号的会话与已确认旧日报，重试时使用相同会话 ID', async () => {
    seedPracticeData();
    await ownSeedData('account-a');
    const sharing = await import('../services/practiceSharing');
    api.getSharing.mockResolvedValue(shared);
    api.sync.mockResolvedValue(shared);
    await sharing.loadCommunityPracticeSharing();
    await sharing.loadCommunityPracticeSharing();
    expect(api.sync).toHaveBeenCalledTimes(2);
    const [account, device, events, legacyDays, enabled] = api.sync.mock.calls[0];
    expect(account).toBe('account-a');
    expect(device).toBe(sharing.getPracticeDeviceId());
    expect(events.map(event => event.id)).toEqual(['s1', 's2', 's3', 's4']);
    expect(events[1]).toEqual({
      id: 's2', date: '2026-12-10', practiced_at: expect.any(String), duration_seconds: 15, score_id: COMMUNITY_SCORE_A,
    });
    expect(legacyDays).toEqual([{ date: '2026-12-10', practice_count: 2, duration_seconds: 0 }]);
    expect(enabled).toBeNull();
    expect(api.sync.mock.calls[1].slice(0, 5)).toEqual(api.sync.mock.calls[0].slice(0, 5));
  });

  it('未确认的未归属历史不会自动上传到当前账号', async () => {
    seedPracticeData();
    const sharing = await import('../services/practiceSharing');
    api.getSharing.mockResolvedValue(shared);
    api.sync.mockResolvedValue(shared);
    await sharing.loadCommunityPracticeSharing();
    expect(api.sync.mock.calls[0][2]).toEqual([]);
    expect(api.sync.mock.calls[0][3]).toEqual([]);
  });

  it('离线失败后切号，已归属的会话和旧日报仍留在原账号', async () => {
    seedPracticeData();
    await ownSeedData('account-a');
    const sharing = await import('../services/practiceSharing');
    const accounts = await import('../services/practiceAccount');
    const sessions = await import('../services/practiceSessions');
    api.getSharing.mockResolvedValue(shared);
    api.sync.mockRejectedValueOnce(new Error('offline')).mockResolvedValue(shared);
    await expect(sharing.loadCommunityPracticeSharing()).rejects.toThrow('offline');

    const loggedInEvent = sessions.recordPracticeSessionWithId('local-1', Date.now()).sessionId;
    accounts.rememberPracticeAccount(loggedInEvent);
    accounts.setPracticeAccount(null);
    sessions.recordPracticeSessionWithId('local-1', Date.now());
    loginAs('account-b');
    await sharing.loadCommunityPracticeSharing();
    expect(api.sync.mock.calls[1][2]).toEqual([]);
    expect(api.sync.mock.calls[1][3]).toEqual([]);
    expect(api.sync.mock.calls[0][5].aborted).toBe(true);

    loginAs('account-a');
    await sharing.loadCommunityPracticeSharing();
    expect(api.sync.mock.calls[2][2].map(event => event.id)).toEqual(['s1', 's2', 's3', 's4', loggedInEvent]);
  });

  it('关闭统计无需发送练习，重新开启时同步已确认归属的本机历史', async () => {
    seedPracticeData();
    await ownSeedData('account-a');
    const sharing = await import('../services/practiceSharing');
    api.getSharing.mockResolvedValue(disabled);
    expect(await sharing.loadCommunityPracticeSharing()).toEqual(disabled);
    expect(api.sync).not.toHaveBeenCalled();
    expect(sharing.isPracticeSharingCachedEnabled()).toBe(false);

    api.sync.mockResolvedValueOnce(disabled).mockResolvedValueOnce(shared);
    await sharing.updateCommunityPracticeSharing(false);
    expect(api.sync).toHaveBeenLastCalledWith('account-a', sharing.getPracticeDeviceId(), [], [], false, expect.any(AbortSignal));
    await sharing.updateCommunityPracticeSharing(true);
    expect(api.sync.mock.calls[1][2]).toHaveLength(4);
    expect(api.sync.mock.calls[1][4]).toBe(true);
    expect(sharing.isPracticeSharingCachedEnabled()).toBe(true);
  });

  it('没有登录时后台重试不请求社区接口', async () => {
    const sharing = await import('../services/practiceSharing');
    await sharing.syncSharedPracticeIfEnabled();
    expect(api.getSharing).not.toHaveBeenCalled();
    expect(api.sync).not.toHaveBeenCalled();
  });

  it('登录事件自动同步，切号时中止尚未上传的任务', async () => {
    seedPracticeData();
    const sharing = await import('../services/practiceSharing');
    const controller = new AbortController();
    const unsubscribe = vi.fn();
    api.subscribe.mockReturnValue({ data: { subscription: { unsubscribe } } });
    await sharing.observeCommunityPracticeAccount(controller.signal);
    const onAuthChange = api.subscribe.mock.calls[0][0];
    let finishRead!: (value: typeof shared) => void;
    api.getSharing.mockImplementationOnce(() => new Promise(resolve => { finishRead = resolve; }));
    api.getSharing.mockResolvedValue(shared);
    api.sync.mockResolvedValue(shared);

    onAuthChange('SIGNED_IN', { user: { id: 'account-a' } });
    await vi.waitFor(() => expect(api.getSharing).toHaveBeenCalledTimes(1));
    onAuthChange('SIGNED_IN', { user: { id: 'account-b' } });
    finishRead(shared);
    await vi.waitFor(() => expect(api.sync).toHaveBeenCalledTimes(1));
    expect(api.sync.mock.calls[0][0]).toBe('account-b');
    controller.abort();
    expect(unsubscribe).toHaveBeenCalledOnce();
  });
});
