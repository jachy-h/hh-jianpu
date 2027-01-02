import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const api = vi.hoisted(() => {
  const invoke = vi.fn();
  const getSession = vi.fn();
  const refreshSession = vi.fn();
  const createClient = vi.fn(() => ({
    functions: { invoke },
    auth: { getSession, refreshSession },
  }));
  return { invoke, getSession, refreshSession, createClient };
});

vi.mock('@supabase/supabase-js', () => ({ createClient: api.createClient }));

beforeEach(() => {
  vi.resetModules();
  api.invoke.mockReset();
  api.getSession.mockReset();
  api.refreshSession.mockReset();
  api.createClient.mockClear();
  vi.stubEnv('VITE_SUPABASE_URL', 'https://example.supabase.co');
  vi.stubEnv('VITE_SUPABASE_PUBLISHABLE_KEY', 'publishable-test-key');
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe('社区账号邮箱配置与标识映射', () => {
  it('归一化并校验真实邮箱，拒绝合成域名与非法格式', async () => {
    const config = await import('../communityScoresConfig');
    expect(config.normalizeCommunityEmail(' User.Name@Example.COM ')).toBe('user.name@example.com');
    expect(config.isValidCommunityEmail('user@example.com')).toBe(true);
    for (const invalid of [
      '',
      'no-at',
      'user@community.hh-jianpu.invalid',
      'user@example',
      'user\nexample@example.com',
      `${'a'.repeat(65)}@example.com`,
    ]) {
      expect(config.isValidCommunityEmail(invalid), JSON.stringify(invalid)).toBe(false);
    }
  });

  it('登录标识含 @ 按邮箱映射，不含 @ 按旧用户名映射合成邮箱', async () => {
    const config = await import('../communityScoresConfig');
    expect(config.communityLoginEmail(' Old_User ')).toBe('old_user@community.hh-jianpu.invalid');
    expect(config.communityLoginEmail(' User@Example.COM ')).toBe('user@example.com');
  });

  it('识别老账号的内部合成邮箱', async () => {
    const config = await import('../communityScoresConfig');
    expect(config.isCommunitySyntheticEmail('old@community.hh-jianpu.invalid')).toBe(true);
    expect(config.isCommunitySyntheticEmail('')).toBe(true);
    expect(config.isCommunitySyntheticEmail(null)).toBe(true);
    expect(config.isCommunitySyntheticEmail('user@example.com')).toBe(false);
  });
});

describe('社区账号登录邮箱修改服务', () => {
  it('读取当前会话邮箱', async () => {
    const service = await import('../services/communityAccountEmail');
    api.getSession.mockResolvedValueOnce({
      data: { session: { user: { email: 'user@example.com' } } },
      error: null,
    });
    await expect(service.getCommunityLoginEmail()).resolves.toBe('user@example.com');
    api.getSession.mockResolvedValueOnce({ data: { session: null }, error: null });
    await expect(service.getCommunityLoginEmail()).resolves.toBeNull();
  });

  it('本地校验新邮箱与当前密码，不发起函数调用', async () => {
    const service = await import('../services/communityAccountEmail');
    const copy = (await import('../communityScoresConfig')).communityText;
    await expect(service.updateCommunityLoginEmail({
      email: 'bad-email', password: 'password123',
    })).rejects.toThrow(copy.invalidEmail);
    await expect(service.updateCommunityLoginEmail({
      email: 'user@community.hh-jianpu.invalid', password: 'password123',
    })).rejects.toThrow(copy.invalidEmail);
    await expect(service.updateCommunityLoginEmail({
      email: 'user@example.com', password: '',
    })).rejects.toThrow(copy.currentPasswordRequired);
    expect(api.invoke).not.toHaveBeenCalled();
  });

  it('提交新邮箱与当前密码，并刷新会话返回新邮箱', async () => {
    const service = await import('../services/communityAccountEmail');
    api.invoke.mockResolvedValueOnce({
      data: { code: 'updated', email: 'new@example.com' },
      error: null,
    });
    api.refreshSession.mockResolvedValueOnce({
      data: { session: { user: { email: 'new@example.com' } } },
      error: null,
    });
    await expect(service.updateCommunityLoginEmail({
      email: ' New@Example.COM ', password: 'password123',
    })).resolves.toBe('new@example.com');
    expect(api.invoke).toHaveBeenCalledWith('community-account-email', {
      body: { email: 'new@example.com', password: 'password123' },
    });
    expect(api.refreshSession).toHaveBeenCalledTimes(1);
  });

  it('刷新会话失败时仍返回服务端确认的新邮箱', async () => {
    const service = await import('../services/communityAccountEmail');
    api.invoke.mockResolvedValueOnce({
      data: { code: 'updated', email: 'new@example.com' },
      error: null,
    });
    api.refreshSession.mockRejectedValueOnce(new Error('refresh failed'));
    await expect(service.updateCommunityLoginEmail({
      email: 'new@example.com', password: 'password123',
    })).resolves.toBe('new@example.com');
  });

  it('映射改邮箱错误码与未知错误', async () => {
    const service = await import('../services/communityAccountEmail');
    const copy = (await import('../communityScoresConfig')).communityText;
    expect(service.mapCommunityEmailUpdateErrorCode('email_taken')).toBe(copy.emailTaken);
    expect(service.mapCommunityEmailUpdateErrorCode('invalid_password')).toBe(copy.invalidPassword);
    expect(service.mapCommunityEmailUpdateErrorCode('same_email')).toBe(copy.emailSame);
    expect(service.mapCommunityEmailUpdateErrorCode('rate_limited')).toBe(copy.rateLimited);
    expect(service.mapCommunityEmailUpdateErrorCode('unauthorized')).toBe(copy.invalidCredentials);
    expect(service.mapCommunityEmailUpdateErrorCode('invalid_fields')).toBe(copy.invalidEmail);
    expect(service.mapCommunityEmailUpdateErrorCode('unknown')).toBe(copy.emailUpdateError);

    for (const [code, message] of [
      ['email_taken', copy.emailTaken],
      ['invalid_password', copy.invalidPassword],
      ['same_email', copy.emailSame],
      ['rate_limited', copy.rateLimited],
      ['unauthorized', copy.invalidCredentials],
    ] as const) {
      api.invoke.mockResolvedValueOnce({
        data: null,
        error: { context: new Response(JSON.stringify({ code }), { status: 409 }) },
      });
      await expect(service.updateCommunityLoginEmail({
        email: 'new@example.com', password: 'password123',
      })).rejects.toThrow(message);
    }
  });
});
