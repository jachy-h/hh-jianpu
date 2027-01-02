import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  rpc: vi.fn(),
}));

vi.mock('../services/communityScores', () => ({
  getCommunityClient: vi.fn(async () => ({ rpc: mocks.rpc })),
}));

function rpcResult(data: unknown, error: unknown = null) {
  return { abortSignal: vi.fn(async () => ({ data, error })) };
}

const VALID_ROW = {
  id: 'm_api1',
  title: '接口测试',
  source_hash: 'a'.repeat(64),
  source: 'Q 1 2 3 4 |',
  community: null,
  created_at: 1700000000000,
  updated_at: 1700000001000,
  revision: 2,
  server_updated_at: '2027-01-01T00:00:00.000Z',
};

beforeEach(() => {
  mocks.rpc.mockReset();
});

describe('云同步 RPC 封装与校验', () => {
  it('读取快照并解析已知摘要省略 source 的条目', async () => {
    mocks.rpc.mockReturnValueOnce(rpcResult({
      limit: 50,
      default_limit: 50,
      used: 2,
      over_limit: false,
      scores: [
        VALID_ROW,
        { ...VALID_ROW, id: 'm_api2', source: null },
      ],
      tombstones: [{ id: 'm_api3', kind: 'released', revision: 1, created_at: '2027-01-01T00:00:00Z' }],
    }));
    const api = await import('../services/cloudScores');
    const snapshot = await api.fetchCloudScoreSnapshot({ m_api2: 'a'.repeat(64) });
    expect(mocks.rpc).toHaveBeenCalledWith('get_community_personal_scores', {
      p_known_hashes: { m_api2: 'a'.repeat(64) },
    });
    expect(snapshot.limit).toBe(50);
    expect(snapshot.used).toBe(2);
    expect(snapshot.scores[0]).toMatchObject({ id: 'm_api1', source: 'Q 1 2 3 4 |', revision: 2 });
    expect(snapshot.scores[1]?.source).toBeNull();
    expect(snapshot.tombstones[0]).toMatchObject({ id: 'm_api3', kind: 'released' });
  });

  it('推送变更并解析冲突行与各状态', async () => {
    mocks.rpc.mockReturnValueOnce(rpcResult({
      limit: 50,
      default_limit: 50,
      used: 1,
      over_limit: false,
      results: [
        { id: 'm_api1', op: 'upsert', status: 'applied', revision: 3 },
        {
          id: 'm_api2', op: 'upsert', status: 'conflict',
          row: VALID_ROW,
        },
        { id: 'm_api3', op: 'delete', status: 'quota_exceeded' },
        { id: 'm_api4', op: 'upsert', status: 'invalid', reason: 'invalid_title' },
      ],
    }));
    const api = await import('../services/cloudScores');
    const response = await api.pushCloudScoreChanges([{
      op: 'upsert', id: 'm_api1', title: '接口测试', source: 'Q 1 2 3 4 |',
      community: null, created_at: 1700000000000, updated_at: 1700000001000, base_revision: 2,
    }]);
    expect(mocks.rpc).toHaveBeenCalledWith('push_community_personal_scores', {
      p_changes: [expect.objectContaining({ id: 'm_api1', op: 'upsert' })],
    });
    expect(response.results.map(result => result.status)).toEqual([
      'applied', 'conflict', 'quota_exceeded', 'invalid',
    ]);
    expect(response.results[0]?.revision).toBe(3);
    expect(response.results[1]?.row?.title).toBe('接口测试');
    expect(response.results[3]?.reason).toBe('invalid_title');
  });

  it('RPC 错误与格式错误都会抛出异常', async () => {
    mocks.rpc.mockReturnValueOnce(rpcResult(null, new Error('network down')));
    const api = await import('../services/cloudScores');
    await expect(api.fetchCloudScoreSnapshot({})).rejects.toThrow('network down');

    mocks.rpc.mockReturnValueOnce(rpcResult({ limit: 50 }));
    await expect(api.fetchCloudScoreSnapshot({})).rejects.toThrow('invalid cloud score snapshot');
  });

  it('本地字段校验与云端限制一致', async () => {
    const api = await import('../services/cloudScores');
    const base = {
      id: 'm_valid', title: '正常曲谱', source: 'Q 1 2 3 4 |',
      community: null, createdAt: 1_700_000_000_000, updatedAt: 1_700_000_000_000,
    };
    expect(api.validateCloudScoreFields(base)).toBeNull();
    expect(api.validateCloudScoreFields({ ...base, id: 'bad id' })).toBe('id');
    expect(api.validateCloudScoreFields({ ...base, title: '  ' })).toBe('title');
    expect(api.validateCloudScoreFields({ ...base, title: 'a'.repeat(301) })).toBe('title');
    expect(api.validateCloudScoreFields({ ...base, source: '' })).toBe('sourceEmpty');
    expect(api.validateCloudScoreFields({ ...base, source: 'x'.repeat(131073) })).toBe('source');
    expect(api.validateCloudScoreFields({ ...base, community: { blob: 'x'.repeat(5000) } })).toBe('community');
    expect(api.validateCloudScoreFields({ ...base, updatedAt: 10 })).toBe('timestamp');
  });
});
