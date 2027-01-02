import { beforeEach, describe, expect, it, vi } from 'vitest';
import { TestStorage } from '../../__tests__/test-storage';
import type { MPracticeRecord } from '../types';

const api = vi.hoisted(() => ({
  syncPersonal: vi.fn(),
  getPage: vi.fn(),
}));

vi.mock('../../services/storageLocation', () => ({
  getActiveDirectoryHandle: vi.fn(async () => null),
  getSavedDirectoryHandle: vi.fn(async () => null),
  requestDirectoryPermission: vi.fn(async () => false),
  getStorageLocation: vi.fn(async () => ({ type: 'localStorage' })),
}));

vi.mock('../../services/communityScores', () => ({
  communityConfigured: true,
  syncCommunityPersonalPractice: (...args: unknown[]) => api.syncPersonal(...args),
  getCommunityPersonalPracticePage: (...args: unknown[]) => api.getPage(...args),
}));

const ACCOUNT_A = '00000000-0000-4000-8000-0000000000a1';

let storage: TestStorage;

beforeEach(() => {
  vi.resetModules();
  storage = new TestStorage();
  vi.stubGlobal('localStorage', storage);
  api.syncPersonal.mockReset();
  api.getPage.mockReset();
  api.syncPersonal.mockImplementation((_accountId: string, events: readonly { id: string }[]) => ({
    acceptedIds: events.map(event => event.id),
    conflictedIds: [],
    conflictedCount: 0,
  }));
  api.getPage.mockResolvedValue({ events: [], legacyDays: [], cursor: 0, hasMore: false });
});

function practiceRecord(overrides: Partial<MPracticeRecord> = {}): MPracticeRecord {
  return {
    id: 'p_test_1',
    scoreId: 'm_score_1',
    scoreTitle: '测试曲',
    instrumentId: 'xiao8',
    at: new Date(2026, 11, 9, 10, 0).getTime(),
    seconds: 180,
    accuracy: null,
    ...overrides,
  };
}

describe('M 站练习数据社区账号云同步', () => {
  it('登录后把 M 站练习历史写入共享会话、归属账号并上传个人练习云端', async () => {
    const accounts = await import('../../services/practiceAccount');
    const sessions = await import('../../services/practiceSessions');
    const personal = await import('../../services/practicePersonal');
    const cloud = await import('../practiceCloud');
    accounts.setPracticeAccount(ACCOUNT_A);

    const record = practiceRecord();
    expect(cloud.syncMPracticeHistoryToCloud([record])).toBe(true);
    expect(sessions.loadPracticeSessions().sessions).toMatchObject([
      { id: record.id, scoreId: record.scoreId, at: record.at, durationSec: 180, practiceDate: '2026-12-09' },
    ]);
    expect(accounts.getPracticeSessionOwner(record.id)).toBe(ACCOUNT_A);

    await personal.syncPersonalPracticeNow();
    const uploaded = api.syncPersonal.mock.calls.flatMap(call =>
      (call[1] as { id: string; date: string; duration_seconds: number | null }[]));
    expect(uploaded).toEqual([
      expect.objectContaining({
        id: record.id,
        date: '2026-12-09',
        duration_seconds: 180,
      }),
    ]);
    expect(personal.getPersonalPracticeState().log).toEqual({ '2026-12-09': 1 });
    expect(personal.getPersonalPracticeState().durationLog).toEqual({ '2026-12-09': 180 });
    expect(cloud.syncMPracticeHistoryToCloud([record])).toBe(false);
    expect(sessions.loadPracticeSessions().sessions).toHaveLength(1);
  });

  it('游客练习先计入本机，随后登录社区账号时认领并云存储', async () => {
    const accounts = await import('../../services/practiceAccount');
    const sessions = await import('../../services/practiceSessions');
    const personal = await import('../../services/practicePersonal');
    const cloud = await import('../practiceCloud');
    const record = practiceRecord();

    cloud.recordMPracticeCloudSession(record);
    expect(accounts.getPracticeSessionOwner(record.id)).toBeNull();
    personal.refreshPersonalPracticeView();
    expect(personal.getPersonalPracticeState().log).toEqual({ '2026-12-09': 1 });

    accounts.setPracticeAccount(ACCOUNT_A);
    expect(cloud.syncMPracticeHistoryToCloud([record])).toBe(true);
    expect(accounts.getPracticeSessionOwner(record.id)).toBe(ACCOUNT_A);
    await personal.syncPersonalPracticeNow();
    expect(sessions.loadPracticeSessions().sessions).toHaveLength(1);
    expect(personal.getPersonalPracticeState().log).toEqual({ '2026-12-09': 1 });
    const uploaded = api.syncPersonal.mock.calls.flatMap(call =>
      (call[1] as { id: string }[]).map(event => event.id));
    expect(uploaded).toContain(record.id);
  });
});
