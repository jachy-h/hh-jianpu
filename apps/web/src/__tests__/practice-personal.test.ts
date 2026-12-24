import { beforeEach, describe, expect, it, vi } from 'vitest';
import { TestStorage } from './test-storage';

const api = vi.hoisted(() => ({
  syncPersonal: vi.fn(),
  getPage: vi.fn(),
}));

vi.mock('../services/storageLocation', () => ({
  getActiveDirectoryHandle: vi.fn(async () => null),
  getSavedDirectoryHandle: vi.fn(async () => null),
  requestDirectoryPermission: vi.fn(async () => false),
  getStorageLocation: vi.fn(async () => ({ type: 'localStorage' })),
}));

vi.mock('../services/communityScores', () => ({
  communityConfigured: true,
  syncCommunityPersonalPractice: (...args: unknown[]) => api.syncPersonal(...args),
  getCommunityPersonalPracticePage: (...args: unknown[]) => api.getPage(...args),
}));

const ACCOUNT_A = '00000000-0000-4000-8000-0000000000a1';
const ACCOUNT_B = '00000000-0000-4000-8000-0000000000b1';

let storage: TestStorage;

function acceptAll(accountId: string, events: readonly { id: string }[], legacy: readonly { date: string }[]) {
  void accountId;
  void legacy;
  return { acceptedIds: events.map(event => event.id), conflictedIds: [], conflictedCount: 0 };
}

function emptyPage() {
  return { events: [], legacyDays: [], cursor: 0, hasMore: false };
}

beforeEach(() => {
  vi.resetModules();
  storage = new TestStorage();
  vi.stubGlobal('localStorage', storage);
  api.syncPersonal.mockReset();
  api.getPage.mockReset();
  api.syncPersonal.mockImplementation(acceptAll);
  api.getPage.mockResolvedValue(emptyPage());
});

describe('个人练习私有同步', () => {
  it('未归属历史需确认后才上传，确认只合并预览过的那批记录', async () => {
    const sessions = await import('../services/practiceSessions');
    const log = await import('../services/practiceLog');
    const personal = await import('../services/practicePersonal');
    const accounts = await import('../services/practiceAccount');
    const day1 = new Date(2026, 11, 10, 22, 0).getTime();
    const day2 = new Date(2026, 11, 11, 9, 0).getTime();
    const recorded = sessions.recordPracticeSessionWithId('score-1', day1).sessionId;
    log.recordPracticeDay(day1);
    log.recordPracticeDay(day1);

    expect(personal.getPersonalPracticeState().log).toEqual({ '2026-12-10': 3 });
    accounts.setPracticeAccount(ACCOUNT_A);
    await personal.syncPersonalPracticeNow();
    expect(personal.getPersonalPracticeState().mergePreview).toMatchObject({
      startDate: '2026-12-10',
      endDate: '2026-12-10',
      activeDays: 1,
      totalCount: 3,
      sessionCount: 1,
      legacyCount: 2,
    });
    expect(api.syncPersonal.mock.calls.every((call) => call[1].length === 0)).toBe(true);

    const preview = personal.getPersonalPracticeState().mergePreview!;
    const lateSession = 'late-session';
    sessions.mergePracticeSessionsIntoStorage({
      sessions: [{ id: lateSession, scoreId: 'score-2', at: day2, practiceDate: '2026-12-11' }],
    });
    api.syncPersonal.mockClear();
    await personal.confirmPersonalPracticeMerge(ACCOUNT_A, preview);
    const uploadedIds = api.syncPersonal.mock.calls.flatMap(call => call[1].map((event: { id: string }) => event.id));
    expect(uploadedIds).toEqual([recorded]);
    expect(api.syncPersonal.mock.calls[0][2]).toEqual([{ date: '2026-12-10', practice_count: 2, duration_seconds: null }]);
    expect(accounts.getPracticeSessionOwner(recorded)).toBe(ACCOUNT_A);
    expect(accounts.getPracticeSessionOwner(lateSession)).toBeNull();
    expect(personal.getPersonalPracticeState().log).toEqual({ '2026-12-10': 3 });
    expect(personal.getPersonalPracticeState().mergePreview?.sessionEvents.map(event => event.id)).toEqual([lateSession]);
  });

  it('分页拉取逐页推进游标，后一页失败时从已保存页继续', async () => {
    const personal = await import('../services/practicePersonal');
    const accounts = await import('../services/practiceAccount');
    accounts.setPracticeAccount(ACCOUNT_A);
    await personal.syncPersonalPracticeNow();
    api.getPage.mockClear();
    api.getPage.mockResolvedValueOnce({
      events: [{ id: 'page-1', date: '2026-12-09', practiced_at: new Date().toISOString(), duration_seconds: 10, revision: 1 }],
      legacyDays: [],
      cursor: 1,
      hasMore: true,
    }).mockRejectedValueOnce(new Error('offline'));
    await expect(personal.syncPersonalPracticeNow()).rejects.toThrow('offline');
    expect(personal.getPersonalPracticeState().log).toEqual({ '2026-12-09': 1 });

    api.getPage.mockResolvedValueOnce({
      events: [{ id: 'page-2', date: '2026-12-10', practiced_at: new Date().toISOString(), duration_seconds: null, revision: 2 }],
      legacyDays: [],
      cursor: 2,
      hasMore: false,
    });
    await personal.syncPersonalPracticeNow();
    expect(api.getPage.mock.calls.map(call => call[1])).toEqual([0, 1, 1]);
    expect(personal.getPersonalPracticeState().log).toEqual({ '2026-12-09': 1, '2026-12-10': 1 });
  });

  it('被服务端拒绝的认领只提示冲突数量，不覆盖原归属', async () => {
    const sessions = await import('../services/practiceSessions');
    const personal = await import('../services/practicePersonal');
    const accounts = await import('../services/practiceAccount');
    const sessionId = sessions.recordPracticeSessionWithId('score-1', new Date(2026, 11, 10, 9).getTime()).sessionId;
    accounts.setPracticeAccount(ACCOUNT_A);
    await personal.syncPersonalPracticeNow();
    const preview = personal.getPersonalPracticeState().mergePreview!;
    api.syncPersonal.mockResolvedValue({ acceptedIds: [], conflictedIds: [sessionId], conflictedCount: 1 });
    await personal.confirmPersonalPracticeMerge(ACCOUNT_A, preview);
    expect(accounts.getPracticeSessionOwner(sessionId)).toBeNull();
    expect(personal.getPersonalPracticeState().conflictCount).toBe(1);
    expect(personal.getPersonalPracticeState().pendingCount).toBe(0);
    expect(personal.getPersonalPracticeState().mergePreview).toBeNull();
  });

  it('缓存与会话按 ID 去重，旧版同日取最大值后再加新会话，云端日期优先', async () => {
    const sessions = await import('../services/practiceSessions');
    const personal = await import('../services/practicePersonal');
    const accounts = await import('../services/practiceAccount');
    const at = new Date(2026, 11, 11, 1, 0).getTime();
    const localSession = sessions.recordPracticeSessionWithId('score-2', at).sessionId;
    sessions.updatePracticeSessionDuration(localSession, 10);
    accounts.assignPracticeSessionOwner(localSession, ACCOUNT_A);
    accounts.claimLegacyPracticeForAccount(ACCOUNT_A, { '2026-12-10': 5 });
    api.syncPersonal.mockClear();
    api.getPage.mockResolvedValue({
      events: [
        { id: localSession, date: '2026-12-10', practiced_at: new Date(at).toISOString(), duration_seconds: 20, revision: 2 },
        { id: 'remote-session', date: '2026-12-10', practiced_at: new Date(at).toISOString(), duration_seconds: 30, revision: 3 },
      ],
      legacyDays: [{ date: '2026-12-10', practice_count: 3, duration_seconds: 45, revision: 1 }],
      cursor: 3,
      hasMore: false,
    });
    accounts.setPracticeAccount(ACCOUNT_A);
    await personal.syncPersonalPracticeNow();
    const state = personal.getPersonalPracticeState();
    expect(state.log).toEqual({ '2026-12-10': 7 });
    expect(state.durationLog).toEqual({ '2026-12-10': 95 });
    expect(api.getPage).toHaveBeenCalledWith(ACCOUNT_A, 0, 1000, expect.any(AbortSignal));
  });

  it('游客视图只汇总当前会话时长，旧版每日记录没有时长', async () => {
    const sessions = await import('../services/practiceSessions');
    const log = await import('../services/practiceLog');
    const personal = await import('../services/practicePersonal');
    const at = new Date(2026, 11, 10, 9).getTime();
    const first = sessions.recordPracticeSessionWithId('score-1', at).sessionId;
    sessions.recordPracticeSessionWithId('score-2', at + 1000);
    sessions.updatePracticeSessionDuration(first, 18);
    log.recordPracticeDay(at);
    personal.refreshPersonalPracticeView();
    const state = personal.getPersonalPracticeState();
    expect(state.log).toEqual({ '2026-12-10': 3 });
    expect(state.durationLog).toEqual({ '2026-12-10': 18 });
  });

  it('服务端已有日期的旧会话使用服务端日期，不按当前时区重新分日', async () => {
    const sessions = await import('../services/practiceSessions');
    const personal = await import('../services/practicePersonal');
    const accounts = await import('../services/practiceAccount');
    const sessionId = sessions.recordPracticeSessionWithId('score-1', new Date(2026, 11, 11, 0, 30).getTime()).sessionId;
    expect(sessions.loadPracticeSessions().sessions[0].practiceDate).toBe('2026-12-11');
    accounts.assignPracticeSessionOwner(sessionId, ACCOUNT_A);
    api.getPage.mockResolvedValue({
      events: [{ id: sessionId, date: '2026-12-10', practiced_at: new Date().toISOString(), duration_seconds: null, revision: 1 }],
      legacyDays: [],
      cursor: 1,
      hasMore: false,
    });
    accounts.setPracticeAccount(ACCOUNT_A);
    await personal.syncPersonalPracticeNow();
    expect(personal.getPersonalPracticeState().log).toEqual({ '2026-12-10': 1 });
  });

  it('切换账号立即切换视图并丢弃旧账号迟到响应', async () => {
    const sessions = await import('../services/practiceSessions');
    const personal = await import('../services/practicePersonal');
    const accounts = await import('../services/practiceAccount');
    const sessionA = sessions.recordPracticeSessionWithId('score-1', new Date(2026, 11, 10, 9).getTime()).sessionId;
    accounts.assignPracticeSessionOwner(sessionA, ACCOUNT_A);
    const sessionB = sessions.recordPracticeSessionWithId('score-2', new Date(2026, 11, 12, 9).getTime()).sessionId;
    accounts.assignPracticeSessionOwner(sessionB, ACCOUNT_B);

    api.getPage.mockResolvedValue(emptyPage());
    accounts.setPracticeAccount(ACCOUNT_A);
    await personal.syncPersonalPracticeNow();
    expect(personal.getPersonalPracticeState().log).toEqual({ '2026-12-10': 1 });

    api.getPage.mockClear();
    let finishOld!: (page: unknown) => void;
    api.getPage.mockImplementationOnce(() => new Promise(resolve => { finishOld = resolve; }));
    const pendingA = personal.syncPersonalPracticeNow();
    await vi.waitFor(() => expect(api.getPage.mock.calls[0]?.[0]).toBe(ACCOUNT_A));
    accounts.setPracticeAccount(ACCOUNT_B);
    expect(personal.getPersonalPracticeState().accountId).toBe(ACCOUNT_B);
    expect(personal.getPersonalPracticeState().log).toEqual({ '2026-12-12': 1 });
    finishOld({
      events: [{ id: 'a-remote', date: '2026-12-10', practiced_at: new Date().toISOString(), duration_seconds: null, revision: 1 }],
      legacyDays: [],
      cursor: 1,
      hasMore: false,
    });
    await pendingA.catch(() => undefined);
    await Promise.resolve();
    expect(personal.getPersonalPracticeState().accountId).toBe(ACCOUNT_B);
    expect(personal.getPersonalPracticeState().log).toEqual({ '2026-12-12': 1 });
  });

  it('离线失败保留待传项，重试复用同一 ID，之后只传时长变化', async () => {
    const sessions = await import('../services/practiceSessions');
    const personal = await import('../services/practicePersonal');
    const accounts = await import('../services/practiceAccount');
    accounts.setPracticeAccount(ACCOUNT_A);
    await personal.syncPersonalPracticeNow();
    const at = new Date(2026, 11, 10, 9).getTime();
    const { sessionId } = sessions.recordPracticeSessionWithId('score-1', at);
    accounts.rememberPracticeAccount(sessionId);
    sessions.updatePracticeSessionDuration(sessionId, 12);
    personal.refreshPersonalPracticeView();

    api.syncPersonal.mockClear();
    api.syncPersonal.mockRejectedValueOnce(new Error('offline'));
    await expect(personal.syncPersonalPracticeNow()).rejects.toThrow('offline');
    expect(personal.getPersonalPracticeState().status).toBe('error');
    expect(personal.getPersonalPracticeState().pendingCount).toBe(1);

    api.syncPersonal.mockImplementation(acceptAll);
    await personal.syncPersonalPracticeNow();
    expect(api.syncPersonal).toHaveBeenCalledTimes(2);
    expect(api.syncPersonal.mock.calls[1][1]).toEqual([{
      id: sessionId,
      date: '2026-12-10',
      practiced_at: new Date(at).toISOString(),
      duration_seconds: 12,
    }]);
    expect(personal.getPersonalPracticeState().pendingCount).toBe(0);
    expect(personal.getPersonalPracticeState().status).toBe('ready');

    api.syncPersonal.mockClear();
    await personal.syncPersonalPracticeNow();
    expect(api.syncPersonal).not.toHaveBeenCalled();

    sessions.updatePracticeSessionDuration(sessionId, 25);
    personal.refreshPersonalPracticeView();
    await personal.syncPersonalPracticeNow();
    expect(api.syncPersonal).toHaveBeenCalledTimes(1);
    expect(api.syncPersonal.mock.calls[0][1][0].duration_seconds).toBe(25);
  });

  it('登录恢复期间新练习先本机暂存，身份确定前不上传，确定后归属账号并同步', async () => {
    const sessions = await import('../services/practiceSessions');
    const personal = await import('../services/practicePersonal');
    const accounts = await import('../services/practiceAccount');
    accounts.beginPracticeAuthRestore();
    api.syncPersonal.mockClear();
    await personal.syncPersonalPracticeNow();
    const { sessionId } = sessions.recordPracticeSessionWithId('score-1', new Date(2026, 11, 10, 9).getTime());
    expect(accounts.getPracticeSessionOwner(sessionId)).toBeNull();
    expect(personal.getPersonalPracticeState().log).toEqual({});

    accounts.setPracticeAccount(ACCOUNT_A);
    expect(accounts.getPracticeSessionOwner(sessionId)).toBe(ACCOUNT_A);
    await personal.syncPersonalPracticeNow();
    const uploaded = api.syncPersonal.mock.calls.flatMap(call => call[1].map((event: { id: string }) => event.id));
    expect(uploaded).toEqual([sessionId]);
  });

  it('缓存写入失败时不推进游标也不误报已同步', async () => {
    const personal = await import('../services/practicePersonal');
    const accounts = await import('../services/practiceAccount');
    accounts.setPracticeAccount(ACCOUNT_A);
    await personal.syncPersonalPracticeNow();
    api.getPage.mockClear();
    api.getPage.mockResolvedValue({
      events: [{ id: 'remote', date: '2026-12-10', practiced_at: new Date().toISOString(), duration_seconds: null, revision: 3 }],
      legacyDays: [],
      cursor: 3,
      hasMore: false,
    });
    storage.failWritesFor = `hh-jianpu-practice-personal-cache:${ACCOUNT_A}`;
    await expect(personal.syncPersonalPracticeNow()).rejects.toThrow('缓存写入失败');
    expect(personal.getPersonalPracticeState().status).toBe('error');
    expect(personal.getPersonalPracticeState().log).toEqual({});

    storage.failWritesFor = null;
    await personal.syncPersonalPracticeNow();
    expect(api.getPage.mock.calls[api.getPage.mock.calls.length - 1][1]).toBe(0);
    expect(personal.getPersonalPracticeState().log).toEqual({ '2026-12-10': 1 });
    expect(personal.getPersonalPracticeState().status).toBe('ready');
  });
});
