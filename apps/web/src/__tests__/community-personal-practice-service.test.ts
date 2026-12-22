import { beforeEach, describe, expect, it, vi } from 'vitest';

const api = vi.hoisted(() => {
  const rpc = vi.fn();
  const createClient = vi.fn(() => ({ rpc }));
  return { rpc, createClient };
});

vi.mock('@supabase/supabase-js', () => ({ createClient: api.createClient }));

function rpcResponse(data: unknown, error: unknown = null) {
  return { abortSignal: vi.fn(async () => ({ data, error })) };
}

beforeEach(() => {
  vi.resetModules();
  api.rpc.mockReset();
  api.createClient.mockClear();
  vi.stubEnv('VITE_SUPABASE_URL', 'https://example.supabase.co');
  vi.stubEnv('VITE_SUPABASE_PUBLISHABLE_KEY', 'publishable-test-key');
});

describe('个人练习 RPC 封装', () => {
  it('解析分页结果与同步结果', async () => {
    const service = await import('../services/communityScores');
    const page = service.parseCommunityPersonalPracticePage({
      events: [{
        id: 'session-1',
        practice_date: '2026-12-10',
        practiced_at: '2026-12-10T10:00:00.000Z',
        duration_seconds: null,
        revision: 2,
      }],
      legacy_days: [{
        practice_date: '2026-12-09',
        practice_count: 3,
        duration_seconds: 45,
        revision: 1,
      }],
      cursor: 2,
      has_more: true,
    });
    expect(page).toEqual({
      events: [{
        id: 'session-1',
        date: '2026-12-10',
        practiced_at: '2026-12-10T10:00:00.000Z',
        duration_seconds: null,
        revision: 2,
      }],
      legacyDays: [{
        date: '2026-12-09',
        practice_count: 3,
        duration_seconds: 45,
        revision: 1,
      }],
      cursor: 2,
      hasMore: true,
    });
    expect(service.parseCommunityPersonalPracticeSyncResult({
      accepted_ids: ['a', 'a', 'b'],
      conflicted_ids: ['c'],
      conflicted_count: 1,
    })).toEqual({ acceptedIds: ['a', 'b'], conflictedIds: ['c'], conflictedCount: 1 });
    expect(() => service.parseCommunityPersonalPracticePage({ events: 'bad' })).toThrow();
    expect(() => service.parseCommunityPersonalPracticePage({
      events: [{ id: 'x', practice_date: '2026-02-30', practiced_at: '2026-02-28T00:00:00Z', duration_seconds: null, revision: 1 }],
      legacy_days: [], cursor: 1, has_more: false,
    })).toThrow();
    expect(() => service.parseCommunityPersonalPracticeSyncResult({ accepted_ids: [1] })).toThrow();
  });

  it('调用个人写入与分页读取 RPC 并传递取消信号', async () => {
    const service = await import('../services/communityScores');
    const controller = new AbortController();
    api.rpc.mockReturnValueOnce(rpcResponse({
      accepted_ids: ['s1'], conflicted_ids: [], conflicted_count: 0,
    }));
    const events = [{ id: 's1', date: '2026-12-10', practiced_at: '2026-12-10T10:00:00Z', duration_seconds: 30 }];
    const legacy = [{ date: '2026-12-09', practice_count: 2, duration_seconds: null }];
    await expect(service.syncCommunityPersonalPractice('account-a', events, legacy, controller.signal))
      .resolves.toEqual({ acceptedIds: ['s1'], conflictedIds: [], conflictedCount: 0 });
    expect(api.rpc).toHaveBeenCalledWith('sync_community_personal_practice', {
      p_account_id: 'account-a',
      p_events: events,
      p_legacy_days: legacy,
    });

    api.rpc.mockReturnValueOnce(rpcResponse({
      events: [], legacy_days: [], cursor: 5, has_more: false,
    }));
    await expect(service.getCommunityPersonalPracticePage('account-a', 5, 1000, controller.signal))
      .resolves.toEqual({ events: [], legacyDays: [], cursor: 5, hasMore: false });
    expect(api.rpc).toHaveBeenLastCalledWith('get_community_personal_practice', {
      p_account_id: 'account-a',
      p_after_revision: 5,
      p_limit: 1000,
    });
  });
});
