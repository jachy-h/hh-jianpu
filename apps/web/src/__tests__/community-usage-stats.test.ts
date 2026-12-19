import { beforeEach, describe, expect, it, vi } from 'vitest';
import { TestStorage } from './test-storage';

const api = vi.hoisted(() => ({
  rpc: vi.fn(),
  getCommunityClient: vi.fn(),
}));

vi.mock('../services/communityScores', () => ({
  communityConfigured: true,
  getCommunityClient: api.getCommunityClient,
}));

function rpcResult(error: unknown = null) {
  return { abortSignal: vi.fn(async () => ({ data: error ? null : true, error })) };
}

let storage: TestStorage;

beforeEach(() => {
  vi.resetModules();
  storage = new TestStorage();
  vi.stubGlobal('localStorage', storage);
  api.rpc.mockReset();
  api.getCommunityClient.mockReset();
  api.getCommunityClient.mockResolvedValue({ rpc: api.rpc });
  api.rpc.mockReturnValue(rpcResult());
});

describe('匿名使用统计', () => {
  it('首次访问只上报一次，首次使用只上报一次，并共享同一浏览器标识', async () => {
    const stats = await import('../services/communityUsageStats');
    await stats.recordSiteUsageVisit();
    await stats.recordSiteUsageVisit();
    expect(api.rpc).toHaveBeenCalledTimes(1);
    const firstCall = api.rpc.mock.calls[0];
    expect(firstCall[0]).toBe('record_site_usage');
    expect(firstCall[1].p_event).toBe('visit');
    const browserId = firstCall[1].p_browser_id;
    expect(browserId).toMatch(/^[0-9a-f-]{36}$/i);

    await stats.recordSiteUsageUse();
    await stats.recordSiteUsageUse();
    expect(api.rpc).toHaveBeenCalledTimes(2);
    expect(api.rpc.mock.calls[1]).toEqual([
      'record_site_usage',
      { p_browser_id: browserId, p_event: 'use' },
    ]);
    expect(storage.getItem('hh-jianpu:usage-use-sent')).toBe('1');
    expect(storage.getItem('hh-jianpu:usage-visit-sent')).toBe('1');
  });

  it('离线失败保留待补报标记，联网后重试使用事件', async () => {
    api.rpc.mockReturnValueOnce(rpcResult(new Error('offline')));
    const stats = await import('../services/communityUsageStats');
    await expect(stats.recordSiteUsageUse()).resolves.toBe(false);
    expect(storage.getItem('hh-jianpu:usage-use-pending')).toBe('1');

    api.rpc.mockReset();
    api.rpc.mockReturnValue(rpcResult());
    stats.retryPendingSiteUsage();
    await new Promise(resolve => setTimeout(resolve, 0));
    expect(api.rpc).toHaveBeenCalledWith('record_site_usage', expect.objectContaining({ p_event: 'use' }));
    expect(storage.getItem('hh-jianpu:usage-use-pending')).toBeNull();
    expect(storage.getItem('hh-jianpu:usage-use-sent')).toBe('1');
  });

  it('关闭统计后清除本机标识并停止上报，重新开启生成新标识', async () => {
    const stats = await import('../services/communityUsageStats');
    await stats.recordSiteUsageVisit();
    const firstId = storage.getItem('hh-jianpu:usage-browser-id');
    expect(firstId).toMatch(/^[0-9a-f-]{36}$/i);

    expect(stats.setUsageStatsEnabled(false)).toBe(true);
    expect(stats.isUsageStatsEnabled()).toBe(false);
    expect(storage.getItem('hh-jianpu:usage-browser-id')).toBeNull();
    api.rpc.mockClear();
    await stats.recordSiteUsageVisit();
    await stats.recordSiteUsageUse();
    expect(api.rpc).not.toHaveBeenCalled();

    expect(stats.setUsageStatsEnabled(true)).toBe(true);
    expect(stats.isUsageStatsEnabled()).toBe(true);
    const nextId = storage.getItem('hh-jianpu:usage-browser-id');
    expect(nextId).toMatch(/^[0-9a-f-]{36}$/i);
    expect(nextId).not.toBe(firstId);
  });

  it('存储不可用时跳过统计且不阻塞', async () => {
    vi.stubGlobal('localStorage', {
      getItem() { throw new Error('denied'); },
      setItem() { throw new Error('denied'); },
      removeItem() { throw new Error('denied'); },
    });
    const stats = await import('../services/communityUsageStats');
    expect(stats.isUsageStatsEnabled()).toBe(false);
    expect(stats.getUsageStatsPreference()).toBe('unavailable');
    await expect(stats.recordSiteUsageUse()).resolves.toBe(false);
    expect(api.rpc).not.toHaveBeenCalled();
  });
});
