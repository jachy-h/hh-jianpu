import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const api = vi.hoisted(() => {
  const select = vi.fn();
  const from = vi.fn(() => ({ select }));
  const createClient = vi.fn(() => ({ from }));
  return { select, from, createClient };
});

vi.mock('@supabase/supabase-js', () => ({ createClient: api.createClient }));

function createListBuilder(result: {
  readonly data: unknown[];
  readonly error: unknown;
  readonly count: number | null;
}) {
  const builder = {} as {
    contains: ReturnType<typeof vi.fn>;
    order: ReturnType<typeof vi.fn>;
    limit: ReturnType<typeof vi.fn>;
    or: ReturnType<typeof vi.fn>;
    abortSignal: ReturnType<typeof vi.fn>;
  };
  builder.contains = vi.fn(() => builder);
  builder.order = vi.fn(() => builder);
  builder.limit = vi.fn(() => builder);
  builder.or = vi.fn(() => builder);
  builder.abortSignal = vi.fn(async () => result);
  return builder;
}

beforeEach(() => {
  vi.resetModules();
  api.select.mockReset();
  api.from.mockClear();
  api.createClient.mockClear();
  vi.stubEnv('VITE_SUPABASE_URL', 'https://example.supabase.co');
  vi.stubEnv('VITE_SUPABASE_PUBLISHABLE_KEY', 'publishable-test-key');
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe('社区曲谱总数', () => {
  it('只请求计数请求头并返回总数', async () => {
    const abortSignal = vi.fn(async () => ({ count: 12, error: null }));
    api.select.mockReturnValueOnce({ abortSignal });
    const { countCommunityScores } = await import('../services/communityScores');
    await expect(countCommunityScores(new AbortController().signal)).resolves.toBe(12);
    expect(api.from).toHaveBeenCalledWith('community_score_feed');
    expect(api.select).toHaveBeenCalledWith('id', { count: 'exact', head: true });
    expect(abortSignal).toHaveBeenCalledTimes(1);
  });

  it('接口缺少 count 时返回 undefined，失败时抛错', async () => {
    const signal = new AbortController().signal;
    const { countCommunityScores } = await import('../services/communityScores');
    api.select.mockReturnValueOnce({ abortSignal: vi.fn(async () => ({ count: null, error: null })) });
    await expect(countCommunityScores(signal)).resolves.toBeUndefined();
    api.select.mockReturnValueOnce({ abortSignal: vi.fn(async () => ({ count: null, error: new Error('count failed') })) });
    await expect(countCommunityScores(signal)).rejects.toThrow('count failed');
  });
});

describe('社区曲谱标签筛选查询', () => {
  it('传入标签时追加 tags contains 条件并保留总数与分页参数', async () => {
    const builder = createListBuilder({ data: [], error: null, count: 2 });
    api.select.mockReturnValueOnce(builder);
    const { listCommunityScores } = await import('../services/communityScores');
    const signal = new AbortController().signal;
    await expect(listCommunityScores(undefined, signal, ' 古风 ')).resolves.toEqual({
      items: [], hasMore: false, total: 2,
    });
    expect(api.from).toHaveBeenCalledWith('community_score_feed');
    expect(api.select).toHaveBeenCalledWith(
      'id,short_id,title,version,updated_at,nickname,source,tags,source_hash,created_at,parent_id,parent_short_id,parent_version,parent_title',
      { count: 'exact' },
    );
    expect(builder.contains).toHaveBeenCalledWith('tags', ['古风']);
    expect(builder.order).toHaveBeenNthCalledWith(1, 'updated_at', { ascending: false });
    expect(builder.order).toHaveBeenNthCalledWith(2, 'id', { ascending: false });
    expect(builder.limit).toHaveBeenCalledWith(25);
    expect(builder.abortSignal).toHaveBeenCalledWith(signal);
  });

  it('未传标签不追加过滤条件，加载更多同时保留标签与游标', async () => {
    const { listCommunityScores } = await import('../services/communityScores');
    const signal = new AbortController().signal;
    const first = createListBuilder({ data: [], error: null, count: 2 });
    api.select.mockReturnValueOnce(first);
    await listCommunityScores(undefined, signal);
    expect(first.contains).not.toHaveBeenCalled();

    const cursor = {
      id: '00000000-0000-4000-8000-000000000001', short_id: 'c_abc', title: '春风',
      version: 1, updated_at: '2026-12-19T10:00:00Z',
    };
    const next = createListBuilder({ data: [], error: null, count: null });
    api.select.mockReturnValueOnce(next);
    await listCommunityScores(cursor, signal, '流行');
    expect(api.select).toHaveBeenLastCalledWith(
      'id,short_id,title,version,updated_at,nickname,source,tags,source_hash,created_at,parent_id,parent_short_id,parent_version,parent_title',
      undefined,
    );
    expect(next.contains).toHaveBeenCalledWith('tags', ['流行']);
    expect(next.or).toHaveBeenCalledWith(
      'updated_at.lt.2026-12-19T10:00:00Z,and(updated_at.eq.2026-12-19T10:00:00Z,id.lt.00000000-0000-4000-8000-000000000001)',
    );
  });
});
