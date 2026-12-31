import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TestStorage } from './test-storage';

const origin = 'https://hh-jianpu.jinyu.cool';
const events = new EventTarget();
const prefix = 'hh-jianpu:product-analytics:';
let storage: TestStorage;
let request: ReturnType<typeof vi.fn>;
let online: { onLine: boolean };

beforeEach(() => {
  vi.resetModules();
  vi.useFakeTimers();
  vi.stubEnv('PROD', true);
  vi.stubEnv('VITE_SUPABASE_URL', 'https://stats.example.invalid');
  vi.stubEnv('VITE_SUPABASE_PUBLISHABLE_KEY', 'test-key');
  storage = new TestStorage();
  request = vi.fn(async () => ({ ok: true }));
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

    expect(request).toHaveBeenCalledTimes(1);
    const [url, options] = request.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toContain('/record_product_analytics');
    expect(options.headers).toEqual({ apikey: 'test-key', 'Content-Type': 'application/json' });
    expect(options.body).not.toContain('sensitive-id');
    expect(options.body).not.toContain('private-query');
    expect(JSON.parse(String(options.body)).p_events).toEqual([
      expect.objectContaining({
        kind: 'visit', entry: 'score', source: 'search', first_source: 'search', version: expect.stringMatching(/^v\d+\.\d+\.\d+$/),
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
    expect(request).toHaveBeenCalledTimes(1);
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
    expect(request).not.toHaveBeenCalled();
    expect(storage.getItem(prefix + 'queue')).toContain('save');

    online.onLine = true;
    events.dispatchEvent(new Event('online'));
    await vi.advanceTimersByTimeAsync(0);
    expect(request).toHaveBeenCalledTimes(1);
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
    request.mockResolvedValueOnce({ ok: false });
    await vi.advanceTimersByTimeAsync(120_000);
    expect(request).toHaveBeenCalledTimes(2);
    const [first, second] = request.mock.calls as unknown as [string, RequestInit][];
    expect(first[1].body).toBe(second[1].body);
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
    const calls = request.mock.calls as unknown as [string, RequestInit][];
    const events = calls.flatMap(call => JSON.parse(String(call[1].body)).p_events as Record<string, unknown>[]);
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
    const calls = request.mock.calls as unknown as [string, RequestInit][];
    const events = calls.flatMap(call => JSON.parse(String(call[1].body)).p_events as Record<string, unknown>[]);
    expect(events.filter(event => event.kind === 'practice')).toEqual([
      expect.objectContaining({ phase: 'seen', minutes: '5to15' }),
    ]);
    expect(JSON.stringify(events)).not.toContain('score-a');
    request.mockClear();
    stats.syncProductPracticeSummary(now);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(request).not.toHaveBeenCalled();
  });

  it('产品访问设备与站点共用 UA 分类，支持平板', async () => {
    vi.stubGlobal('navigator', {
      onLine: true,
      userAgent: 'Mozilla/5.0 (iPad; CPU OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Version/17.0 Mobile/15E148 Safari/604.1',
    });
    const stats = await import('../services/productAnalytics');
    stats.setProductAnalyticsRoute('/score');
    await vi.advanceTimersByTimeAsync(60_000);
    const calls = request.mock.calls as unknown as [string, RequestInit][];
    const events = calls.flatMap(call => JSON.parse(String(call[1].body)).p_events as Record<string, unknown>[]);
    expect(events.find(event => event.kind === 'visit')).toMatchObject({ device: 'tablet' });
  });
});
