import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TestStorage } from './test-storage';

const origin = 'https://hh-jianpu.jinyu.cool';
const events = new EventTarget();
const prefix = 'hh-jianpu:product-analytics:';
let storage: TestStorage;
let request: ReturnType<typeof vi.fn>;
let online: { onLine: boolean };

const geoResponse = () => ({
  ok: true,
  json: async () => ({ country_code: 'CN', region: 'Guangdong', city: 'Shenzhen' }),
});
const isGeoUrl = (url: unknown) => String(url).includes('/functions/v1/analytics-geo');
const rpcCalls = () => (request.mock.calls as [string, RequestInit][])
  .filter(([url]) => !isGeoUrl(url));
const rpcEvents = () => rpcCalls().flatMap(call => JSON.parse(String(call[1].body)).p_events as Record<string, unknown>[]);

beforeEach(() => {
  vi.resetModules();
  vi.useFakeTimers();
  vi.stubEnv('PROD', true);
  vi.stubEnv('VITE_SUPABASE_URL', 'https://stats.example.invalid');
  vi.stubEnv('VITE_SUPABASE_PUBLISHABLE_KEY', 'test-key');
  storage = new TestStorage();
  request = vi.fn(async (url: unknown) => isGeoUrl(url) ? geoResponse() : { ok: true });
  online = { onLine: true };
  vi.stubGlobal('localStorage', storage);
  vi.stubGlobal('sessionStorage', new TestStorage());
  vi.stubGlobal('navigator', online);
  vi.stubGlobal('fetch', request);
  vi.stubGlobal('location', { origin });
  vi.stubGlobal('document', { referrer: 'https://www.baidu.com/s?wd=private-query' });
  vi.stubGlobal('window', {
    location: { origin },
    matchMedia: () => ({ matches: false }),
    setTimeout,
    clearTimeout,
    addEventListener: events.addEventListener.bind(events),
    removeEventListener: events.removeEventListener.bind(events),
  });
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe('默认参与的产品统计', () => {
  it('默认自动参与，只发送分类值和一次有效起播', async () => {
    const stats = await import('../services/productAnalytics');
    stats.setProductAnalyticsRoute('/score/community/sensitive-id');
    expect(storage.getItem(prefix + 'consent')).toBeTruthy();
    const attempt = stats.beginProductTask('play');
    stats.finishProductTask(attempt, 'success');
    stats.finishProductTask(attempt, 'success');
    await vi.advanceTimersByTimeAsync(60_000);

    const calls = rpcCalls();
    expect(calls).toHaveLength(1);
    const [url, options] = calls[0]!;
    expect(url).toContain('/record_product_analytics');
    expect(options.headers).toEqual({ apikey: 'test-key', 'Content-Type': 'application/json' });
    expect(options.body).not.toContain('sensitive-id');
    expect(options.body).not.toContain('private-query');
    expect(JSON.parse(String(options.body)).p_events).toEqual([
      expect.objectContaining({
        kind: 'visit', entry: 'score', source: 'search', first_source: 'search', version: expect.stringMatching(/^v\d+\.\d+\.\d+$/),
        country_code: 'CN', region: 'Guangdong', city: 'Shenzhen',
      }),
      expect.objectContaining({ kind: 'tool' }),
      expect.objectContaining({ kind: 'play', phase: 'start' }),
      expect.objectContaining({ kind: 'play', phase: 'success' }),
    ]);
  });

  it('旧版退出记录不再生效，重新生成匿名标识并参与统计', async () => {
    storage.setItem(prefix + 'revoke', '11111111-1111-4111-8111-111111111111');
    const stats = await import('../services/productAnalytics');
    stats.setProductAnalyticsRoute('/score');
    stats.finishProductTask(stats.beginProductTask('save'), 'success');
    await vi.advanceTimersByTimeAsync(60_000);

    expect(storage.getItem(prefix + 'revoke')).toBeNull();
    expect(storage.getItem(prefix + 'consent')).toMatch(/^[0-9a-f-]{36}$/);
    expect(rpcCalls()).toHaveLength(1);
    expect(request).toHaveBeenCalledWith(expect.stringContaining('/record_product_analytics'), expect.any(Object));
    expect(request).not.toHaveBeenCalledWith(expect.stringContaining('/revoke_product_analytics'), expect.any(Object));
  });

  it('离线保留队列，恢复网络后批量补报', async () => {
    const stats = await import('../services/productAnalytics');
    const stop = stats.listenForProductAnalytics();
    online.onLine = false;
    stats.setProductAnalyticsRoute('/score');
    stats.finishProductTask(stats.beginProductTask('save'), 'success');
    await vi.advanceTimersByTimeAsync(60_000);
    expect(rpcCalls()).toHaveLength(0);
    expect(storage.getItem(prefix + 'queue')).toContain('save');

    online.onLine = true;
    events.dispatchEvent(new Event('online'));
    await vi.advanceTimersByTimeAsync(0);
    expect(rpcCalls()).toHaveLength(1);
    expect(request).toHaveBeenCalledWith(expect.stringContaining('/record_product_analytics'), expect.any(Object));
    expect(storage.getItem(prefix + 'queue')).not.toContain('save');
    stop();
  });

  it('离线重试复用事件编号，并排除实验室入口', async () => {
    const stats = await import('../services/productAnalytics');
    stats.setProductAnalyticsRoute('/labs/instruments');
    expect(storage.getItem(prefix + 'consent')).toBeNull();
    expect(stats.beginProductTask('play')).toBeUndefined();
    stats.setProductAnalyticsRoute('/classroom/basics/');
    let failed = false;
    request.mockImplementation(async (url: unknown) => {
      if (isGeoUrl(url)) return geoResponse();
      if (!failed) {
        failed = true;
        return { ok: false };
      }
      return { ok: true };
    });
    await vi.advanceTimersByTimeAsync(120_000);
    const calls = rpcCalls();
    expect(calls).toHaveLength(2);
    expect(calls[0]![1].body).toBe(calls[1]![1].body);
  });

  it('首次触达来源持久化：回访会话保留首访来源，并记录功能使用与分享任务', async () => {
    vi.stubGlobal('location', { origin });
    vi.stubGlobal('document', { referrer: 'https://www.baidu.com/s?wd=private' });
    const first = await import('../services/productAnalytics');
    first.setProductAnalyticsRoute('/score');
    await vi.advanceTimersByTimeAsync(60_000);
    const storedFirst = storage.getItem('hh-jianpu:product-analytics:first-source');
    expect(storedFirst).toContain('"source":"search"');

    vi.resetModules();
    vi.stubGlobal('sessionStorage', new TestStorage());
    vi.stubGlobal('document', { referrer: 'https://example.com/article' });
    const second = await import('../services/productAnalytics');
    second.setProductAnalyticsRoute('/score');
    second.trackProductFeature('transpose');
    second.trackProductFeature('transpose');
    second.trackProductFeature('loop');
    const share = second.beginProductTask('share', 'card');
    second.finishProductTask(share, 'success');
    await vi.advanceTimersByTimeAsync(60_000);
    const events = rpcEvents();
    const visits = events.filter(event => event.kind === 'visit');
    expect(visits[0]).toMatchObject({ source: 'search', first_source: 'search' });
    expect(visits[1]).toMatchObject({ source: 'external', first_source: 'search' });
    expect(events.filter(event => event.kind === 'feature').map(event => event.feature)).toEqual(['transpose', 'loop']);
    expect(events.some(event => event.kind === 'share' && event.phase === 'success' && event.format === 'card')).toBe(true);
  });

  it('按本地练习日上报匿名练习摘要，同一天档位不变不重复上报', async () => {
    const now = new Date(2026, 11, 30, 10, 0, 0).getTime();
    vi.setSystemTime(now);
    const practice = await import('../services/practiceSessions');
    const recorded = practice.recordPracticeSessionWithId('score-a', now);
    practice.updatePracticeSessionDuration(recorded.sessionId, 700);
    const stats = await import('../services/productAnalytics');
    stats.setProductAnalyticsRoute('/score');
    stats.syncProductPracticeSummary(now);
    await vi.advanceTimersByTimeAsync(60_000);
    const events = rpcEvents();
    expect(events.filter(event => event.kind === 'practice')).toEqual([
      expect.objectContaining({ phase: 'seen', minutes: '5to15' }),
    ]);
    expect(JSON.stringify(events)).not.toContain('score-a');
    request.mockClear();
    stats.syncProductPracticeSummary(now);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(request).not.toHaveBeenCalled();
  });

  it('识别 M 站入口，接受 m 入口访问与工具页识谱任务', async () => {
    const stats = await import('../services/productAnalytics');
    expect(stats.classifyProductEntry('/m')).toBe('m');
    expect(stats.classifyProductEntry('/m/')).toBe('m');
    expect(stats.classifyProductEntry('/m/tools/ocr')).toBe('m');
    expect(stats.classifyProductEntry('/m/score/m_001')).toBe('score');
    expect(stats.classifyProductEntry('/m/editor')).toBe('editor');
    expect(stats.classifyProductEntry('/m/editor/m_001')).toBe('editor');

    stats.setProductAnalyticsRoute('/m');
    const attempt = stats.beginProductTask('play');
    expect(attempt).toBeUndefined();
    stats.setProductAnalyticsRoute('/m/tools/ocr');
    const recognition = stats.beginProductTask('recognition');
    stats.finishProductTask(recognition, 'success', { cache: 'warm' });
    stats.trackProductFeature('metronome');
    await vi.advanceTimersByTimeAsync(60_000);

    const events = rpcEvents();
    const visits = events.filter(event => event.kind === 'visit');
    expect(visits[0]).toMatchObject({ entry: 'm', device: 'desktop' });
    expect(events).toEqual(expect.arrayContaining([
      expect.objectContaining({ kind: 'recognition', phase: 'start' }),
      expect.objectContaining({ kind: 'recognition', phase: 'success', cache: 'warm' }),
      expect.objectContaining({ kind: 'feature', feature: 'metronome' }),
    ]));
    expect(JSON.stringify(events)).not.toContain('/m/');
  });

  it('M 站本地练习时长并入每日练习摘要', async () => {
    const now = new Date(2026, 11, 30, 10, 0, 0).getTime();
    vi.setSystemTime(now);
    const stats = await import('../services/productAnalytics');
    stats.setProductPracticeSummarySource(() => 700);
    try {
      stats.setProductAnalyticsRoute('/m');
      stats.syncProductPracticeSummary(now);
      await vi.advanceTimersByTimeAsync(60_000);
      const events = rpcEvents();
      expect(events.filter(event => event.kind === 'practice')).toEqual([
        expect.objectContaining({ phase: 'seen', minutes: '5to15' }),
      ]);
    } finally {
      stats.setProductPracticeSummarySource(undefined);
    }
  });

  it('产品访问设备与站点共用 UA 分类，支持平板', async () => {
    vi.stubGlobal('navigator', {
      onLine: true,
      userAgent: 'Mozilla/5.0 (iPad; CPU OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Version/17.0 Mobile/15E148 Safari/604.1',
    });
    const stats = await import('../services/productAnalytics');
    stats.setProductAnalyticsRoute('/score');
    await vi.advanceTimersByTimeAsync(60_000);
    expect(rpcEvents().find(event => event.kind === 'visit')).toMatchObject({
      device: 'tablet', country_code: 'CN', region: 'Guangdong', city: 'Shenzhen',
    });
  });

  it('地理查询失败时照常上报访问且不包含原始 IP', async () => {
    request.mockImplementation(async (url: unknown) => {
      if (isGeoUrl(url)) return { ok: false };
      return { ok: true };
    });
    const stats = await import('../services/productAnalytics');
    stats.setProductAnalyticsRoute('/score/community');
    await vi.advanceTimersByTimeAsync(60_000);
    const events = rpcEvents();
    const visit = events.find(event => event.kind === 'visit');
    expect(visit).toMatchObject({ kind: 'visit', entry: 'score' });
    expect(visit).not.toHaveProperty('country_code');
    const geoCall = (request.mock.calls as [string, RequestInit][]).find(([url]) => isGeoUrl(url));
    expect(geoCall?.[1].headers).toMatchObject({
      apikey: 'test-key',
      Authorization: 'Bearer test-key',
    });
    expect(String(geoCall?.[1].body)).not.toContain(origin);
  });
});
