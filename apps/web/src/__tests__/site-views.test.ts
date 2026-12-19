import { beforeEach, describe, expect, it, vi } from 'vitest';
import { GOATCOUNTER_TOTAL_API, siteViewCountText } from '../analyticsConfig';
import {
  fetchSiteViewCount,
  parseSiteViewCount,
  resetSiteViewCountCache,
} from '../services/siteViews';

function responseWith(body: unknown, ok = true): Response {
  return { ok, json: async () => body } as Response;
}

describe('站点累计浏览量', () => {
  beforeEach(() => {
    resetSiteViewCountCache();
  });

  describe('解析接口返回的 count', () => {
    it('接受纯数字字符串', () => {
      expect(parseSiteViewCount('240')).toBe(240);
    });

    it('接受带千位分隔符的字符串', () => {
      expect(parseSiteViewCount('1,234')).toBe(1234);
    });

    it('接受数字和 0', () => {
      expect(parseSiteViewCount(42)).toBe(42);
      expect(parseSiteViewCount('0')).toBe(0);
    });

    it('无效值返回 null', () => {
      expect(parseSiteViewCount('')).toBeNull();
      expect(parseSiteViewCount('—')).toBeNull();
      expect(parseSiteViewCount(null)).toBeNull();
      expect(parseSiteViewCount(-1)).toBeNull();
    });
  });

  it('展示文案使用英文访问统计表述', () => {
    expect(siteViewCountText.label((1234).toLocaleString('zh-CN')))
      .toBe('1,234 visits to this site');
  });

  it('请求 TOTAL 并解析带分隔符的数字', async () => {
    const fetchImpl = vi.fn(async () => responseWith({ count: '1,234' })) as unknown as typeof fetch;

    await expect(fetchSiteViewCount({ fetchImpl })).resolves.toBe(1234);
    expect(fetchImpl).toHaveBeenCalledWith(
      GOATCOUNTER_TOTAL_API,
      expect.objectContaining({ credentials: 'omit' }),
    );
  });

  it('接口返回非 2xx 时返回 null', async () => {
    const fetchImpl = vi.fn(async () => responseWith({ count: '1' }, false)) as unknown as typeof fetch;

    await expect(fetchSiteViewCount({ fetchImpl })).resolves.toBeNull();
  });

  it('网络失败时返回 null', async () => {
    const fetchImpl = vi.fn(async () => {
      throw new Error('offline');
    }) as unknown as typeof fetch;

    await expect(fetchSiteViewCount({ fetchImpl })).resolves.toBeNull();
  });

  it('成功结果在会话内复用，不重复请求', async () => {
    const fetchImpl = vi.fn(async () => responseWith({ count: '7' })) as unknown as typeof fetch;

    await expect(fetchSiteViewCount({ fetchImpl })).resolves.toBe(7);
    await expect(fetchSiteViewCount()).resolves.toBe(7);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  it('失败结果不缓存，下一次可以重试', async () => {
    const failing = vi.fn(async () => {
      throw new Error('offline');
    }) as unknown as typeof fetch;
    const succeeding = vi.fn(async () => responseWith({ count: '8' })) as unknown as typeof fetch;

    await expect(fetchSiteViewCount({ fetchImpl: failing })).resolves.toBeNull();
    await expect(fetchSiteViewCount({ fetchImpl: succeeding })).resolves.toBe(8);
    expect(failing).toHaveBeenCalledTimes(1);
    expect(succeeding).toHaveBeenCalledTimes(1);
  });
});
