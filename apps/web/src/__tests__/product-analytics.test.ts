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

describe('可选产品统计', () => {
  it('默认停报，开启后只发送分类值和一次有效起播', async () => {
    const stats = await import('../services/productAnalytics');
    stats.setProductAnalyticsRoute('/score/community/sensitive-id');
    expect(stats.beginProductTask('play')).toBeUndefined();
    await vi.advanceTimersByTimeAsync(60_000);
    expect(request).not.toHaveBeenCalled();
    expect(storage.length).toBe(0);

    expect(await stats.setProductAnalyticsPreference(true)).toBe(true);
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
      expect.objectContaining({ kind: 'visit', entry: 'score', source: 'search' }),
      expect.objectContaining({ kind: 'tool' }),
      expect.objectContaining({ kind: 'play', phase: 'start' }),
      expect.objectContaining({ kind: 'play', phase: 'success' }),
    ]);
  });

  it('离线保留队列，退出后只补发撤回凭据', async () => {
    const stats = await import('../services/productAnalytics');
    const stop = stats.listenForProductAnalytics();
    online.onLine = false;
    stats.setProductAnalyticsRoute('/score');
    await stats.setProductAnalyticsPreference(true);
    stats.finishProductTask(stats.beginProductTask('save'), 'success');
    await vi.advanceTimersByTimeAsync(60_000);
    expect(request).not.toHaveBeenCalled();
    expect(storage.getItem(prefix + 'queue')).toContain('save');
    await stats.setProductAnalyticsPreference(false);
    expect(storage.getItem(prefix + 'queue')).toBeNull();
    expect(storage.getItem(prefix + 'consent')).toBeNull();
    expect(stats.getProductAnalyticsPreference()).toBe('withdrawing');

    online.onLine = true;
    events.dispatchEvent(new Event('online'));
    await vi.advanceTimersByTimeAsync(0);
    expect(request).toHaveBeenCalledTimes(1);
    expect(request).toHaveBeenCalledWith(expect.stringContaining('/revoke_product_analytics'), expect.any(Object));
    expect(stats.getProductAnalyticsPreference()).toBe('off');
    stop();
  });

  it('离线重试复用事件编号，并排除实验室入口', async () => {
    const stats = await import('../services/productAnalytics');
    stats.setProductAnalyticsRoute('/labs/instruments');
    await stats.setProductAnalyticsPreference(true);
    expect(stats.beginProductTask('play')).toBeUndefined();
    stats.setProductAnalyticsRoute('/classroom/basics/');
    request.mockResolvedValueOnce({ ok: false });
    await vi.advanceTimersByTimeAsync(120_000);
    expect(request).toHaveBeenCalledTimes(2);
    const [first, second] = request.mock.calls as unknown as [string, RequestInit][];
    expect(first[1].body).toBe(second[1].body);
  });
});
