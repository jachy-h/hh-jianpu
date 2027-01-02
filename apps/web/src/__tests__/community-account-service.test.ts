import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const api = vi.hoisted(() => {
  const rpc = vi.fn();
  const getSession = vi.fn();
  const signInWithPassword = vi.fn();
  const setSession = vi.fn();
  const refreshSession = vi.fn();
  const invoke = vi.fn();
  const from = vi.fn();
  const createClient = vi.fn(() => ({
    rpc,
    from,
    auth: { getSession, signInWithPassword, setSession, refreshSession },
    functions: { invoke },
  }));
  return { rpc, getSession, signInWithPassword, setSession, refreshSession, invoke, from, createClient };
});

vi.mock('@supabase/supabase-js', () => ({ createClient: api.createClient }));

function rpcResponse(data: unknown, error: unknown = null) {
  return { abortSignal: vi.fn(async () => ({ data, error })) };
}

function fromResponse(data: unknown, error: unknown = null) {
  const result = { data, error };
  const maybeSingle = vi.fn(async () => result);
  const abortSignal = vi.fn(() => ({ maybeSingle }));
  const limit = vi.fn(() => ({ maybeSingle, abortSignal }));
  const secondOrder = vi.fn(() => ({ limit }));
  const firstOrder = vi.fn(() => ({ order: secondOrder }));
  const eq = vi.fn(() => ({ order: firstOrder }));
  const select = vi.fn(() => ({ eq }));
  api.from.mockReturnValueOnce({ select });
  return { select, eq, firstOrder, secondOrder, limit, maybeSingle, abortSignal };
}

const DEVICE_ID = '00000000-0000-4000-8000-0000000000b1';
const SCORE_ID = '00000000-0000-4000-8000-0000000000a1';
const DAYS = [{ date: '2026-12-19', practice_count: 2, duration_seconds: 90 }];
const SHARING = {
  enabled: true,
  practice_count: 4,
  practice_duration_seconds: 180,
  active_days: 2,
  last_practiced_at: '2026-12-19T10:00:00.000Z',
};

function repeatText(text: string, count: number): string {
  return Array.from({ length: count }, () => text).join('');
}

beforeEach(() => {
  vi.resetModules();
  api.rpc.mockReset();
  api.from.mockReset();
  api.getSession.mockReset();
  api.getSession.mockResolvedValue({ data: { session: null }, error: null });
  api.signInWithPassword.mockReset();
  api.setSession.mockReset();
  api.refreshSession.mockReset();
  api.invoke.mockReset();
  api.createClient.mockClear();
  vi.stubEnv('VITE_SUPABASE_URL', 'https://example.supabase.co');
  vi.stubEnv('VITE_SUPABASE_PUBLISHABLE_KEY', 'publishable-test-key');
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe('社区账号与统计 RPC 封装', () => {
  it('我的社区曲谱调用 list RPC 并解析返回值', async () => {
    api.rpc.mockReturnValueOnce(rpcResponse([{
      id: SCORE_ID, short_id: 'c_abc', title: '测试曲', version: 2,
      updated_at: '2026-12-19T10:00:00Z', tags: ['古风'], source_hash: 'a'.repeat(64),
    }]));
    const service = await import('../services/communityScores');
    const rows = await service.listMyCommunityScores();
    expect(api.rpc).toHaveBeenCalledWith('list_my_community_scores');
    expect(rows).toEqual([{
      id: SCORE_ID, short_id: 'c_abc', title: '测试曲', version: 2,
      updated_at: '2026-12-19T10:00:00Z', tags: ['古风'], source_hash: 'a'.repeat(64),
      parent_id: null, parent_short_id: null, parent_version: null,
    }]);
  });

  it('我的社区曲谱 RPC 失败时抛错', async () => {
    api.rpc.mockReturnValueOnce(rpcResponse(null, new Error('list failed')));
    const service = await import('../services/communityScores');
    await expect(service.listMyCommunityScores()).rejects.toThrow('list failed');
  });

  it('删除社区曲谱传 target_id 并仅在返回 true 时成功', async () => {
    const service = await import('../services/communityScores');
    api.rpc.mockReturnValueOnce(rpcResponse(true));
    await expect(service.deleteCommunityScore(SCORE_ID)).resolves.toBe(true);
    expect(api.rpc).toHaveBeenCalledWith('delete_community_score', { target_id: SCORE_ID });

    api.rpc.mockReturnValueOnce(rpcResponse(false));
    await expect(service.deleteCommunityScore(SCORE_ID)).resolves.toBe(false);

    api.rpc.mockReturnValueOnce(rpcResponse(null, new Error('delete failed')));
    await expect(service.deleteCommunityScore(SCORE_ID)).rejects.toThrow('delete failed');
  });

  it('更新我分享曲谱的标签时传 target_id 与 new_tags 并校验返回值', async () => {
    const service = await import('../services/communityScores');
    api.rpc.mockReturnValueOnce(rpcResponse(['古风', ' 原创 ']));
    await expect(service.updateCommunityScoreTags(SCORE_ID, ['古风', '原创'])).resolves.toEqual(['古风', '原创']);
    expect(api.rpc).toHaveBeenCalledWith('update_my_community_score_tags', {
      target_id: SCORE_ID,
      new_tags: ['古风', '原创'],
    });

    await expect(service.updateCommunityScoreTags('not-a-uuid', ['古风'])).resolves.toBeNull();
    api.rpc.mockReturnValueOnce(rpcResponse(null));
    await expect(service.updateCommunityScoreTags(SCORE_ID, [])).resolves.toBeNull();
    api.rpc.mockReturnValueOnce(rpcResponse(null, new Error('tags failed')));
    await expect(service.updateCommunityScoreTags(SCORE_ID, ['古风'])).rejects.toThrow('tags failed');
  });

  it('读取社区统计状态并解析账号聚合', async () => {
    const service = await import('../services/communityScores');
    api.rpc.mockReturnValueOnce(rpcResponse(SHARING));
    await expect(service.getCommunityPracticeSharing()).resolves.toEqual(SHARING);
    expect(api.rpc).toHaveBeenCalledWith('get_community_practice_sharing');

    api.rpc.mockReturnValueOnce(rpcResponse(null, new Error('sharing failed')));
    await expect(service.getCommunityPracticeSharing()).rejects.toThrow('sharing failed');
  });

  it('开关社区统计与同步每日汇总使用与 SQL 一致的参数名', async () => {
    const service = await import('../services/communityScores');
    api.rpc.mockReturnValueOnce(rpcResponse(SHARING));
    await expect(service.setCommunityPracticeSharing(
      true, DEVICE_ID, DAYS, SHARING.last_practiced_at,
    )).resolves.toEqual(SHARING);
    expect(api.rpc).toHaveBeenCalledWith('set_community_practice_sharing', {
      share_enabled: true,
      p_device_id: DEVICE_ID,
      p_last_practiced_at: SHARING.last_practiced_at,
      p_days: DAYS,
    });

    api.rpc.mockReturnValueOnce(rpcResponse({ ...SHARING, enabled: false, practice_count: 0 }));
    await expect(service.syncCommunityPracticeStats(
      DEVICE_ID, DAYS, SHARING.last_practiced_at,
    )).resolves.toMatchObject({ enabled: false, practice_count: 0 });
    expect(api.rpc).toHaveBeenLastCalledWith('sync_community_practice_stats', {
      p_device_id: DEVICE_ID,
      p_last_practiced_at: SHARING.last_practiced_at,
      p_days: DAYS,
    });
  });

  it('同步社区统计 RPC 失败时抛错', async () => {
    const service = await import('../services/communityScores');
    api.rpc.mockReturnValueOnce(rpcResponse(null, new Error('sync failed')));
    await expect(service.syncCommunityPracticeStats(DEVICE_ID, DAYS, null)).rejects.toThrow('sync failed');
  });

  it('社区账号入口读取登录态资料；游客不调用头像 RPC', async () => {
    const service = await import('../services/communityScores');
    await expect(service.getCommunityAccountProfileIfSignedIn()).resolves.toBeNull();
    expect(api.rpc).not.toHaveBeenCalled();

    api.getSession.mockResolvedValueOnce({
      data: { session: { user: { id: '00000000-0000-4000-8000-000000000001' } } },
      error: null,
    });
    api.rpc.mockReturnValueOnce(rpcResponse({
      nickname: '小星星',
      avatar_url: 'https://images.xxapi.cn/images/head/5379702217.jpg',
    }));
    await expect(service.getCommunityAccountProfileIfSignedIn()).resolves.toEqual({
      nickname: '小星星',
      avatar_url: 'https://images.xxapi.cn/images/head/5379702217.jpg',
    });
    expect(api.rpc).toHaveBeenCalledWith('get_community_account_profile');

    api.getSession.mockResolvedValueOnce({
      data: { session: { user: { id: '00000000-0000-4000-8000-000000000001' } } },
      error: null,
    });
    api.rpc.mockReturnValueOnce(rpcResponse(null, new Error('profile failed')));
    await expect(service.getCommunityAccountProfileIfSignedIn()).rejects.toThrow('profile failed');
  });

  it('空头像资料自动获取并保存随机头像，已有头像不重复请求', async () => {
    const service = await import('../services/communityScores');
    const savedAvatar = 'https://images.xxapi.cn/images/head/2726174921.png';
    const fetchMock = vi.fn(async () => ({
      ok: true,
      json: async () => ({ code: 200, data: savedAvatar }),
    }));
    vi.stubGlobal('fetch', fetchMock);
    api.getSession.mockResolvedValue({
      data: { session: { user: { id: '00000000-0000-4000-8000-000000000001' } } },
      error: null,
    });

    api.rpc.mockReturnValueOnce(rpcResponse({ nickname: '小星星', avatar_url: null }));
    api.rpc.mockReturnValueOnce(rpcResponse(savedAvatar));
    await expect(service.getCommunityAccountProfileIfSignedIn()).resolves.toEqual({
      nickname: '小星星',
      avatar_url: savedAvatar,
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(api.rpc).toHaveBeenNthCalledWith(1, 'get_community_account_profile');
    expect(api.rpc).toHaveBeenNthCalledWith(2, 'update_community_avatar_url', {
      new_avatar_url: savedAvatar,
    });

    fetchMock.mockClear();
    api.rpc.mockClear();
    api.rpc.mockReturnValueOnce(rpcResponse({
      nickname: '小星星',
      avatar_url: 'https://images.xxapi.cn/images/head/5379702217.jpg',
    }));
    await expect(service.getCommunityAccountProfileIfSignedIn()).resolves.toEqual({
      nickname: '小星星',
      avatar_url: 'https://images.xxapi.cn/images/head/5379702217.jpg',
    });
    expect(fetchMock).not.toHaveBeenCalled();
    expect(api.rpc).toHaveBeenCalledTimes(1);
  });

  it('默认头像获取或保存失败时静默回退空头像', async () => {
    const service = await import('../services/communityScores');
    api.getSession.mockResolvedValue({
      data: { session: { user: { id: '00000000-0000-4000-8000-000000000001' } } },
      error: null,
    });

    vi.stubGlobal('fetch', vi.fn(async () => {
      throw new Error('network down');
    }));
    api.rpc.mockReturnValueOnce(rpcResponse({ nickname: '小星星', avatar_url: null }));
    await expect(service.getCommunityAccountProfileIfSignedIn()).resolves.toEqual({
      nickname: '小星星',
      avatar_url: null,
    });

    vi.stubGlobal('fetch', vi.fn(async () => ({
      ok: true,
      json: async () => ({ code: 200, data: 'https://images.xxapi.cn/images/head/1.jpg' }),
    })));
    api.rpc.mockReturnValueOnce(rpcResponse({ nickname: '小星星', avatar_url: null }));
    api.rpc.mockReturnValueOnce(rpcResponse(null, new Error('save failed')));
    await expect(service.getCommunityAccountProfileIfSignedIn()).resolves.toEqual({
      nickname: '小星星',
      avatar_url: null,
    });
  });

  it('并发读取空头像资料时共用一次默认头像补全请求', async () => {
    const service = await import('../services/communityScores');
    const savedAvatar = 'https://images.xxapi.cn/images/head/2726174921.png';
    let resolveFetch!: (value: unknown) => void;
    const fetchMock = vi.fn(() => new Promise(resolve => { resolveFetch = resolve; }));
    vi.stubGlobal('fetch', fetchMock);
    api.getSession.mockResolvedValue({
      data: { session: { user: { id: '00000000-0000-4000-8000-000000000001' } } },
      error: null,
    });
    api.rpc.mockImplementation((name: string) => {
      if (name === 'get_community_account_profile') {
        return rpcResponse({ nickname: '小星星', avatar_url: null });
      }
      if (name === 'update_community_avatar_url') return rpcResponse(savedAvatar);
      return rpcResponse(null, new Error(`unexpected rpc: ${name}`));
    });

    const pending = Promise.all([
      service.getCommunityAccountProfileIfSignedIn(),
      service.getCommunityAccountProfileIfSignedIn(),
    ]);
    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    resolveFetch({ ok: true, json: async () => ({ code: 200, data: savedAvatar }) });
    await expect(pending).resolves.toEqual([
      { nickname: '小星星', avatar_url: savedAvatar },
      { nickname: '小星星', avatar_url: savedAvatar },
    ]);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(api.rpc.mock.calls.filter(([name]) => name === 'update_community_avatar_url')).toHaveLength(1);
  });

  it('用户名登录通过社区登录函数解析当前邮箱并写入会话后读取资料', async () => {
    const service = await import('../services/communityScores');
    const savedAvatar = 'https://images.xxapi.cn/images/head/2726174921.png';
    const fetchMock = vi.fn(async () => ({
      ok: true,
      json: async () => ({ code: 200, data: savedAvatar }),
    }));
    vi.stubGlobal('fetch', fetchMock);
    api.invoke.mockResolvedValueOnce({
      data: { access_token: 'access-token', refresh_token: 'refresh-token' },
      error: null,
    });
    api.setSession.mockResolvedValueOnce({ error: null });
    api.rpc.mockReturnValueOnce(rpcResponse({ nickname: '小星星', avatar_url: null }));
    api.rpc.mockReturnValueOnce(rpcResponse(savedAvatar));

    await expect(service.signInToCommunity({
      identifier: ' Star ', password: 'password123',
    })).resolves.toBe('小星星');
    expect(api.invoke).toHaveBeenCalledWith('community-login', {
      body: { username: 'Star', password: 'password123' },
    });
    expect(api.setSession).toHaveBeenCalledWith({
      access_token: 'access-token',
      refresh_token: 'refresh-token',
    });
    expect(api.signInWithPassword).not.toHaveBeenCalled();
    expect(api.rpc).toHaveBeenNthCalledWith(1, 'get_community_account_profile');
    await vi.waitFor(() => expect(api.rpc).toHaveBeenNthCalledWith(
      2, 'update_community_avatar_url', { new_avatar_url: savedAvatar },
    ));
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('用户名登录遇到限流或无效会话令牌时返回明确错误', async () => {
    const service = await import('../services/communityScores');
    const copy = (await import('../communityScoresConfig')).communityText;
    api.invoke.mockResolvedValueOnce({
      data: null,
      error: { context: new Response(JSON.stringify({ code: 'rate_limited' }), { status: 429 }) },
    });
    await expect(service.signInToCommunity({
      identifier: 'star', password: 'password123',
    })).rejects.toThrow(copy.rateLimited);

    api.invoke.mockResolvedValueOnce({ data: { access_token: 'only-token' }, error: null });
    await expect(service.signInToCommunity({
      identifier: 'star', password: 'password123',
    })).rejects.toThrow(copy.authError);
    expect(api.setSession).not.toHaveBeenCalled();
  });

  it('登录标识包含 @ 时按真实邮箱登录并保留资料读取', async () => {
    const service = await import('../services/communityScores');
    api.signInWithPassword.mockResolvedValueOnce({ error: null });
    api.rpc.mockReturnValueOnce(rpcResponse({
      nickname: '邮箱乐友',
      avatar_url: 'https://images.xxapi.cn/images/head/5379702217.jpg',
    }));
    await expect(service.signInToCommunity({
      identifier: ' User.Name@Example.COM ', password: 'password123',
    })).resolves.toBe('邮箱乐友');
    expect(api.signInWithPassword).toHaveBeenCalledWith({
      email: 'user.name@example.com',
      password: 'password123',
    });
  });

  it('读取社区账号资料时返回当前登录邮箱', async () => {
    const service = await import('../services/communityScores');
    api.getSession.mockResolvedValueOnce({
      data: { session: { user: { id: '00000000-0000-4000-8000-000000000001', email: 'user@example.com' } } },
      error: null,
    });
    api.rpc.mockResolvedValueOnce({ data: '小星星', error: null });
    await expect(service.getCommunityAccount()).resolves.toEqual({
      userId: '00000000-0000-4000-8000-000000000001',
      nickname: '小星星',
      email: 'user@example.com',
    });
  });

  it('邮箱注册只提交邮箱和密码，并在成功后自动登录', async () => {
    const service = await import('../services/communityScores');
    api.invoke.mockResolvedValueOnce({ data: { code: 'created' }, error: null });
    api.signInWithPassword.mockResolvedValueOnce({ error: null });
    api.rpc.mockReturnValueOnce(rpcResponse({
      nickname: '新乐友',
      avatar_url: 'https://images.xxapi.cn/images/head/5379702217.jpg',
    }));
    await expect(service.registerCommunityAccount({
      email: ' New@Example.COM ', password: 'password123',
    })).resolves.toBe('新乐友');
    expect(api.invoke).toHaveBeenCalledWith('community-register', {
      body: { email: 'new@example.com', password: 'password123' },
    });
    expect(api.signInWithPassword).toHaveBeenCalledWith({
      email: 'new@example.com',
      password: 'password123',
    });
  });

  it('邮箱注册校验本地邮箱与密码并映射服务端错误', async () => {
    const service = await import('../services/communityScores');
    const copy = (await import('../communityScoresConfig')).communityText;
    await expect(service.registerCommunityAccount({
      email: 'not-an-email', password: 'password123',
    })).rejects.toThrow(copy.invalidEmail);
    await expect(service.registerCommunityAccount({
      email: 'user@example.com', password: 'short',
    })).rejects.toThrow(copy.invalidFields);
    expect(api.invoke).not.toHaveBeenCalled();

    const failures: ReadonlyArray<readonly [string, string]> = [
      ['invalid_fields', copy.invalidFields],
      ['email_taken', copy.emailTaken],
      ['rate_limited', copy.rateLimited],
    ];
    for (const [code, message] of failures) {
      api.invoke.mockResolvedValueOnce({
        data: null,
        error: { context: new Response(JSON.stringify({ code }), { status: 400 }) },
      });
      await expect(service.registerCommunityAccount({
        email: 'user@example.com', password: 'password123',
      })).rejects.toThrow(message);
    }
    api.invoke.mockResolvedValueOnce({
      data: null,
      error: { context: new Response(JSON.stringify({ code: 'unknown' }), { status: 500 }) },
    });
    await expect(service.registerCommunityAccount({
      email: 'user@example.com', password: 'password123',
    })).rejects.toThrow(copy.registerError);
  });

  it('更新社区昵称：本地校验空、超长与非法字符，不发起 RPC', async () => {
    const service = await import('../services/communityScores');
    const copy = (await import('../communityScoresConfig')).communityText;

    await expect(service.validateCommunityNickname('   ')).toBe(copy.nicknameEmpty);
    await expect(service.validateCommunityNickname(repeatText('长', 33))).toBe(copy.nicknameTooLong);
    await expect(service.validateCommunityNickname('昵称\n换行')).toBe(copy.nicknameInvalidChars);
    await expect(service.validateCommunityNickname('\n昵称\n')).toBe(copy.nicknameInvalidChars);
    await expect(service.validateCommunityNickname('昵称' + String.fromCharCode(8232))).toBe(copy.nicknameInvalidChars);
    await expect(service.validateCommunityNickname(' 合法昵称 ')).toBeNull();

    await expect(service.updateCommunityNickname('')).rejects.toThrow(copy.nicknameEmpty);
    await expect(service.updateCommunityNickname('   ')).rejects.toThrow(copy.nicknameEmpty);
    await expect(service.updateCommunityNickname(repeatText('长', 33))).rejects.toThrow(copy.nicknameTooLong);
    await expect(service.updateCommunityNickname('昵称\u0007')).rejects.toThrow(copy.nicknameInvalidChars);
    await expect(service.updateCommunityNickname('昵称\n换行')).rejects.toThrow(copy.nicknameInvalidChars);
    await expect(service.updateCommunityNickname('昵称' + String.fromCharCode(8233))).rejects.toThrow(copy.nicknameInvalidChars);
    expect(api.createClient).not.toHaveBeenCalled();
    expect(api.rpc).not.toHaveBeenCalled();
  });

  it('更新社区昵称：trim 后调用 RPC 并映射重复、格式与保存失败', async () => {
    const service = await import('../services/communityScores');
    const copy = (await import('../communityScoresConfig')).communityText;

    api.rpc.mockReturnValueOnce(rpcResponse('新昵称'));
    await expect(service.updateCommunityNickname(' 新昵称 ')).resolves.toBe('新昵称');
    expect(api.rpc).toHaveBeenCalledWith('update_community_nickname', { new_nickname: '新昵称' });

    api.rpc.mockReturnValueOnce(rpcResponse(null, { code: '23505', message: 'duplicate' }));
    await expect(service.updateCommunityNickname('重复昵称')).rejects.toThrow(copy.nicknameTaken);

    api.rpc.mockReturnValueOnce(rpcResponse(null, { code: '22023', message: 'invalid' }));
    await expect(service.updateCommunityNickname('非法昵称')).rejects.toThrow(copy.nicknameError);

    api.rpc.mockReturnValueOnce(rpcResponse(null, { code: '500', message: 'network' }));
    await expect(service.updateCommunityNickname('保存失败昵称')).rejects.toThrow(copy.nicknameSaveError);

    api.rpc.mockReturnValueOnce(rpcResponse(null, new Error('network down')));
    await expect(service.updateCommunityNickname('网络失败昵称')).rejects.toThrow(copy.nicknameSaveError);

    api.rpc.mockReturnValueOnce(rpcResponse(''));
    await expect(service.updateCommunityNickname('空返回昵称')).rejects.toThrow(copy.nicknameSaveError);

    const config = await import('../communityScoresConfig');
    expect(config.isCommunityNicknameErrorMessage(copy.nicknameTaken)).toBe(true);
    expect(config.isCommunityNicknameErrorMessage(copy.nicknameSaveError)).toBe(true);
    expect(config.isCommunityNicknameErrorMessage('其他错误')).toBe(false);
    const thirtyTwoChars = repeatText('长', 32);
    api.rpc.mockReturnValueOnce(rpcResponse(thirtyTwoChars));
    await expect(service.updateCommunityNickname(thirtyTwoChars)).resolves.toBe(thirtyTwoChars);
  });

  it('发布社区曲谱只创建新谱，不提交覆盖目标', async () => {
    const service = await import('../services/communityScores');
    const published = {
      status: 'published', id: SCORE_ID, short_id: 'c_abc', title: '新谱', version: 1,
      updated_at: '2026-12-19T10:00:00Z', tags: ['古风'], source_hash: 'a'.repeat(64),
    };
    api.rpc.mockReturnValueOnce(rpcResponse(published));
    await expect(service.publishCommunityScore({
      title: '新谱', source: 'Q 1 2 3 4 |', tags: ['古风'], submissionId: SCORE_ID,
    })).resolves.toEqual(published);
    expect(api.rpc).toHaveBeenCalledWith('publish_community_score', {
      score_title: '新谱',
      score_source: 'Q 1 2 3 4 |',
      submission_id: SCORE_ID,
      expected_id: null,
      expected_version: null,
      score_tags: ['古风'],
      parent_id: null,
      parent_version: null,
    });

    api.rpc.mockReturnValueOnce(rpcResponse(null, new Error('publish failed')));
    await expect(service.publishCommunityScore({
      title: '新谱', source: 'Q 1 2 3 4 |', tags: [], submissionId: SCORE_ID,
    })).rejects.toThrow('publish failed');
  });

  it('发布衍生谱携带来源参数，并更新同一社区曲谱版本', async () => {
    const service = await import('../services/communityScores');
    const published = {
      status: 'published', id: SCORE_ID, short_id: 'c_abc', title: '新谱', version: 1,
      updated_at: '2026-12-19T10:00:00Z', tags: [], source_hash: 'a'.repeat(64),
      parent_id: SCORE_ID, parent_short_id: 'c_origin', parent_version: 2, owned: true,
    };
    api.rpc.mockReturnValueOnce(rpcResponse(published));
    await service.publishCommunityScore({
      title: '新谱', source: 'Q 1 2 3 4 |', tags: [], submissionId: SCORE_ID,
      parent: { scoreId: SCORE_ID, version: 2 },
    });
    expect(api.rpc).toHaveBeenLastCalledWith('publish_community_score', {
      score_title: '新谱',
      score_source: 'Q 1 2 3 4 |',
      submission_id: SCORE_ID,
      expected_id: null,
      expected_version: null,
      score_tags: [],
      parent_id: SCORE_ID,
      parent_version: 2,
    });

    const updated = {
      status: 'published', id: SCORE_ID, short_id: 'c_abc', title: '新谱 2', version: 3,
      updated_at: '2026-12-20T10:00:00Z', tags: ['流行'], source_hash: 'b'.repeat(64),
    };
    api.rpc.mockReturnValueOnce(rpcResponse(updated));
    await expect(service.updateCommunityScore({
      scoreId: SCORE_ID, expectedVersion: 2, title: '新谱 2', source: 'Q 5 6 7 1 |',
      tags: ['流行'], submissionId: SCORE_ID,
    })).resolves.toEqual(updated);
    expect(api.rpc).toHaveBeenLastCalledWith('update_my_community_score', {
      target_id: SCORE_ID,
      expected_version: 2,
      score_title: '新谱 2',
      score_source: 'Q 5 6 7 1 |',
      submission_id: SCORE_ID,
      score_tags: ['流行'],
    });

    await expect(service.updateCommunityScore({
      scoreId: 'not-a-uuid', expectedVersion: 1, title: 'x', source: 'Q 1 |', tags: [], submissionId: SCORE_ID,
    })).resolves.toEqual({ status: 'missing' });
    expect(api.rpc).toHaveBeenCalledTimes(2);
  });

  it('按源码哈希查询社区曲谱并校验返回原文摘要', async () => {
    const service = await import('../services/communityScores');
    const source = '标题：春风\nQ 1 2 3 4 |';
    const hash = (await import('../services/scoreHash')).scoreSourceHash(source);
    const entry = {
      id: SCORE_ID, short_id: 'c_abc', title: '春风', version: 1,
      updated_at: '2026-12-19T10:00:00Z', source, tags: [], source_hash: hash,
    };
    const query = fromResponse(entry);
    await expect(service.findCommunityScoreBySourceHash(hash)).resolves.toEqual(entry);
    expect(api.from).toHaveBeenCalledWith('community_score_feed');
    expect(query.select).toHaveBeenCalledWith(
      'id,short_id,title,version,updated_at,source,nickname,tags,source_hash,created_at,parent_id,parent_short_id,parent_version,parent_title',
    );
    expect(query.eq).toHaveBeenCalledWith('source_hash', hash);

    fromResponse({ ...entry, source: `${source}\n` });
    await expect(service.findCommunityScoreBySourceHash(hash)).resolves.toBeNull();

    fromResponse(null, new Error('lookup failed'));
    await expect(service.findCommunityScoreBySourceHash(hash)).rejects.toThrow('lookup failed');

    await expect(service.findCommunityScoreBySourceHash('bad')).resolves.toBeNull();
    expect(api.from).toHaveBeenCalledTimes(3);
  });
});
