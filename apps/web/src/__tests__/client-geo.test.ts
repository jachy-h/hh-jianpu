import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TestStorage } from './test-storage';

const origin = 'https://hh-jianpu.jinyu.cool';
let storage: TestStorage;
let session: TestStorage;
let request: ReturnType<typeof vi.fn>;

beforeEach(() => {
  vi.resetModules();
  vi.useFakeTimers();
  vi.stubEnv('PROD', true);
  vi.stubEnv('VITE_SUPABASE_URL', 'https://stats.example.invalid');
  vi.stubEnv('VITE_SUPABASE_PUBLISHABLE_KEY', 'test-key');
  storage = new TestStorage();
  session = new TestStorage();
  request = vi.fn(async () => ({
    ok: true,
    json: async () => ({ country_code: 'CN', region: 'Guangdong', city: 'Shenzhen' }),
  }));
  vi.stubGlobal('localStorage', storage);
  vi.stubGlobal('sessionStorage', session);
  vi.stubGlobal('fetch', request);
  vi.stubGlobal('location', { origin });
  vi.stubGlobal('navigator', { onLine: true });
  vi.stubGlobal('window', {
    location: { origin },
    setTimeout,
    clearTimeout,
  });
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe('IP 归属地代理查询', () => {
  it('清洗非法地理字段，只保留国家/省/市', async () => {
    const geo = await import('../services/clientGeo');
    expect(geo.normalizeClientGeo({ country_code: 'cn', region: ' Guangdong ', city: 'Shenzhen' }))
      .toEqual({ country_code: 'CN', region: 'Guangdong', city: 'Shenzhen' });
    expect(geo.normalizeClientGeo({ country_code: 'XX' })).toBeNull();
    expect(geo.normalizeClientGeo({ country_code: 'CN', region: 'A\u0000B', city: 'x'.repeat(65) }))
      .toEqual({ country_code: 'CN' });
    expect(geo.normalizeClientGeo({ ip: '203.0.113.7' })).toBeNull();
    expect(geo.geoEventFields({ country_code: 'CN', region: '', city: 'Shenzhen' }))
      .toEqual({ country_code: 'CN', city: 'Shenzhen' });
  });

  it('请求 Supabase 函数并缓存到会话存储，重复调用复用缓存', async () => {
    const geo = await import('../services/clientGeo');
    await expect(geo.resolveClientGeo()).resolves.toEqual({
      country_code: 'CN',
      region: 'Guangdong',
      city: 'Shenzhen',
    });
    expect(request).toHaveBeenCalledTimes(1);
    expect(request).toHaveBeenCalledWith('https://stats.example.invalid/functions/v1/analytics-geo', expect.objectContaining({
      method: 'POST',
      headers: {
        apikey: 'test-key',
        Authorization: 'Bearer test-key',
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: '{}',
    }));
    expect(session.getItem(geo.CLIENT_GEO_CACHE_KEY)).toContain('Guangdong');
    await expect(geo.resolveClientGeo()).resolves.toMatchObject({ country_code: 'CN' });
    expect(request).toHaveBeenCalledTimes(1);

    geo.clearClientGeoCache();
    expect(session.getItem(geo.CLIENT_GEO_CACHE_KEY)).toBeNull();
  });

  it('查询失败、离线或关闭统计时不返回地理信息', async () => {
    request.mockResolvedValueOnce({ ok: false });
    const first = await import('../services/clientGeo');
    await expect(first.resolveClientGeo()).resolves.toBeNull();
    expect(first.getCachedClientGeo()).toBeNull();

    vi.resetModules();
    request.mockClear();
    storage.setItem('hh-jianpu:usage-stats-disabled', '1');
    const second = await import('../services/clientGeo');
    await expect(second.resolveClientGeo()).resolves.toBeNull();
    expect(request).not.toHaveBeenCalled();
  });

  it('响应非法字段时忽略缓存', async () => {
    request.mockResolvedValueOnce({
      ok: true,
      json: async () => ({ country_code: 'invalid', region: 'Guangdong' }),
    });
    const geo = await import('../services/clientGeo');
    await expect(geo.resolveClientGeo()).resolves.toBeNull();
    expect(geo.getCachedClientGeo()).toBeNull();
  });
});
