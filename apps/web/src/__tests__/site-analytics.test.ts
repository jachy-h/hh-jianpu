import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TestStorage } from './test-storage';

const origin = 'https://hh-jianpu.jinyu.cool';
let storage: TestStorage;
let session: TestStorage;
let request: ReturnType<typeof vi.fn>;

const geoResponse = () => ({
  ok: true,
  json: async () => ({ country_code: 'CN', region: 'Guangdong', city: 'Shenzhen' }),
});
const isGeoUrl = (url: unknown) => String(url).includes('/functions/v1/analytics-geo');
const rpcCalls = () => (request.mock.calls as [string, RequestInit][])
  .filter(([url]) => !isGeoUrl(url));

beforeEach(() => {
  vi.resetModules();
  vi.useFakeTimers();
  vi.stubEnv('PROD', true);
  vi.stubEnv('VITE_SUPABASE_URL', 'https://stats.example.invalid');
  vi.stubEnv('VITE_SUPABASE_PUBLISHABLE_KEY', 'test-key');
  storage = new TestStorage();
  session = new TestStorage();
  request = vi.fn(async (url: unknown) => isGeoUrl(url) ? geoResponse() : { ok: true });
  vi.stubGlobal('localStorage', storage);
  vi.stubGlobal('sessionStorage', session);
  vi.stubGlobal('fetch', request);
  vi.stubGlobal('location', {
    origin,
    pathname: '/',
    search: '?utm_source=Newsletter&utm_medium=email&utm_campaign=Launch&utm_content=ignored',
  });
  vi.stubGlobal('document', { referrer: 'https://www.baidu.com/s?wd=private-query' });
  vi.stubGlobal('navigator', {
    onLine: true,
    userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 Chrome/120.0.0.0 Safari/537.36',
    language: 'zh-CN',
  });
  vi.stubGlobal('screen', { width: 1440 });
  vi.stubGlobal('window', {
    location: {
      origin,
      pathname: '/',
      search: '?utm_source=Newsletter&utm_medium=email&utm_campaign=Launch&utm_content=ignored',
    },
    setTimeout,
    clearTimeout,
  });
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe('默认开启的站点访问明细统计', () => {
  it('把路径归一为固定页面类别，不保留完整 URL', async () => {
    const analytics = await import('../services/siteAnalytics');
    expect(analytics.classifySitePage('/')).toBe('home');
    expect(analytics.classifySitePage('/score')).toBe('editor');
    expect(analytics.classifySitePage('/score/library/examples/secret-score-id')).toBe('score');
    expect(analytics.classifySitePage('/scores/two-tigers/')).toBe('scores');
    expect(analytics.classifySitePage('/classroom/xiao/')).toBe('classroom');
    expect(analytics.classifySitePage('/labs/instruments')).toBe('labs');
    expect(analytics.classifySitePage('/m/')).toBe('m');
    expect(analytics.classifySitePage('/m/score/private-score-id')).toBe('m');
    expect(analytics.classifySitePage('/m/tools/ocr')).toBe('m');
    expect(analytics.classifySitePage('/unknown/private-path')).toBe('other');
    expect(analytics.normalizeUtmValue(' Newsletter ')).toBe('newsletter');
    expect(analytics.normalizeUtmValue('bad value')).toBeUndefined();
  });

  it('解析来源、浏览器、系统、设备、屏幕和语言分组', async () => {
    const analytics = await import('../services/siteAnalytics');
    expect(analytics.detectSiteVisitContext({
      search: '?utm_source=Newsletter&utm_medium=Email&utm_campaign=Launch&utm_content=ignored',
      referrer: 'https://www.google.com/search?q=private',
      origin,
      userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 Chrome/120.0.0.0 Safari/537.36',
      language: 'zh-CN',
      screenWidth: 1440,
    })).toEqual({
      source: 'search',
      browser: 'chrome',
      os: 'macos',
      device: 'desktop',
      screen: 'gt1024',
      language: 'zh',
      utmSource: 'newsletter',
      utmMedium: 'email',
      utmCampaign: 'launch',
    });
    expect(analytics.detectSiteVisitContext({
      search: '',
      referrer: `${origin}/score`,
      origin,
      userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Version/17.0 Mobile/15E148 Safari/604.1',
      language: 'en-US',
      screenWidth: 390,
    })).toEqual({
      source: 'direct',
      browser: 'safari',
      os: 'ios',
      device: 'mobile',
      screen: '360to430',
      language: 'en',
    });
  });

  it('默认开启：记录访问和页面浏览并批量上报，关闭后停止上报', async () => {
    const analytics = await import('../services/siteAnalytics');
    analytics.recordSitePageView('/');
    analytics.recordSitePageView('/score/library/examples/secret-score-id');
    const queue = JSON.parse(storage.getItem('hh-jianpu:site-analytics:queue') ?? '[]');
    expect(queue.map((event: { kind: string }) => event.kind)).toEqual(['visit', 'pageview', 'pageview']);
    expect(queue[0]).toMatchObject({
      kind: 'visit',
      page: 'home',
      source: 'search',
      browser: 'chrome',
      os: 'macos',
      device: 'desktop',
      screen: 'gt1024',
      language: 'zh',
      first_source: 'search',
      version: expect.stringMatching(/^v\d+\.\d+\.\d+$/),
      utm_source: 'newsletter',
      utm_medium: 'email',
      utm_campaign: 'launch',
    });
    expect(JSON.stringify(queue)).not.toContain('search?');
    expect(JSON.stringify(queue)).not.toContain('secret-score-id');
    expect(JSON.stringify(queue)).not.toContain('Newsletter');

    await vi.advanceTimersByTimeAsync(0);
    await analytics.flushSiteAnalytics();
    const calls = rpcCalls();
    expect(calls).toHaveLength(1);
    const [url, options] = calls[0]!;
    expect(url).toBe('https://stats.example.invalid/rest/v1/rpc/record_site_usage_events');
    expect(options).toMatchObject({
      method: 'POST',
      headers: {
        apikey: 'test-key',
        Authorization: 'Bearer test-key',
        'Content-Type': 'application/json',
      },
    });
    const body = JSON.parse(String(options.body));
    expect(body.p_events).toHaveLength(3);
    expect(body.p_browser_id).toMatch(/^[0-9a-f-]{36}$/i);
    expect(storage.getItem('hh-jianpu:site-analytics:queue')).toBeNull();

    storage.setItem('hh-jianpu:usage-stats-disabled', '1');
    request.mockClear();
    analytics.recordSitePageView('/help');
    expect(storage.getItem('hh-jianpu:site-analytics:queue')).toBeNull();
    await analytics.flushSiteAnalytics();
    expect(request).not.toHaveBeenCalled();
  });

  it('访问事件附带 IP 归属地字段，同会话只请求一次且不包含原始 IP', async () => {
    const analytics = await import('../services/siteAnalytics');
    analytics.recordSitePageView('/');
    await vi.advanceTimersByTimeAsync(0);
    const queue = JSON.parse(storage.getItem('hh-jianpu:site-analytics:queue') ?? '[]');
    expect(queue[0]).toMatchObject({
      kind: 'visit',
      country_code: 'CN',
      region: 'Guangdong',
      city: 'Shenzhen',
    });
    expect(JSON.stringify(queue)).not.toContain('"ip"');
    const geoCalls = (request.mock.calls as [string, RequestInit][]).filter(([url]) => isGeoUrl(url));
    expect(geoCalls).toHaveLength(1);
    expect(geoCalls[0]?.[0]).toBe('https://stats.example.invalid/functions/v1/analytics-geo');
    expect(geoCalls[0]?.[1]).toMatchObject({
      method: 'POST',
      headers: {
        apikey: 'test-key',
        Authorization: 'Bearer test-key',
        'Content-Type': 'application/json',
      },
    });
    // 同一会话内后续页面浏览不再查询地理信息。
    analytics.recordSitePageView('/help');
    await vi.advanceTimersByTimeAsync(0);
    expect((request.mock.calls as [string, RequestInit][]).filter(([url]) => isGeoUrl(url))).toHaveLength(1);
  });

  it('地理查询失败时照常上报访问，不带地理字段', async () => {
    request.mockImplementation(async (url: unknown) => isGeoUrl(url) ? { ok: false } : { ok: true });
    const analytics = await import('../services/siteAnalytics');
    analytics.recordSitePageView('/');
    await vi.advanceTimersByTimeAsync(0);
    const queue = JSON.parse(storage.getItem('hh-jianpu:site-analytics:queue') ?? '[]');
    const visit = queue.find((event: { kind: string }) => event.kind === 'visit');
    expect(visit).toMatchObject({ kind: 'visit', page: 'home' });
    expect(visit).not.toHaveProperty('country_code');
  });

  it('M 站路径归入独立的 m 页面类别，且不保存曲谱 ID', async () => {
    const analytics = await import('../services/siteAnalytics');
    analytics.recordSitePageView('/m/score/private-score-id');
    const queue = JSON.parse(storage.getItem('hh-jianpu:site-analytics:queue') ?? '[]');
    expect(queue.map((event: { kind: string; page: string }) => [event.kind, event.page])).toEqual([
      ['visit', 'm'],
      ['pageview', 'm'],
    ]);
    expect(JSON.stringify(queue)).not.toContain('private-score-id');
  });

  it('超过 30 分钟无活动开启新的访问会话', async () => {
    const analytics = await import('../services/siteAnalytics');
    analytics.recordSitePageView('/');
    vi.advanceTimersByTime(31 * 60 * 1000);
    analytics.recordSitePageView('/help');
    const queue = JSON.parse(storage.getItem('hh-jianpu:site-analytics:queue') ?? '[]');
    expect(queue.map((event: { kind: string }) => event.kind)).toEqual(['visit', 'pageview', 'visit', 'pageview']);
    expect(queue[0].visit).not.toBe(queue[2].visit);
  });

  it('首次触达来源持久化，后续新会话仍使用第一次来源', async () => {
    const first = await import('../services/siteAnalytics');
    first.recordSitePageView('/');
    const firstVisit = JSON.parse(storage.getItem('hh-jianpu:site-analytics:queue') ?? '[]')[0];
    expect(firstVisit).toMatchObject({ source: 'search', first_source: 'search' });

    vi.resetModules();
    storage.removeItem('hh-jianpu:site-analytics:queue');
    session = new TestStorage();
    vi.stubGlobal('sessionStorage', session);
    vi.stubGlobal('document', { referrer: 'https://example.com/article' });
    vi.stubGlobal('location', { origin, pathname: '/', search: '' });
    vi.stubGlobal('window', { location: { origin, pathname: '/', search: '' }, setTimeout, clearTimeout });
    const second = await import('../services/siteAnalytics');
    second.recordSitePageView('/help');
    const events = JSON.parse(storage.getItem('hh-jianpu:site-analytics:queue') ?? '[]');
    const secondVisit = events.find((event: { kind: string }) => event.kind === 'visit');
    expect(secondVisit).toMatchObject({ source: 'external', first_source: 'search' });
  });
});
