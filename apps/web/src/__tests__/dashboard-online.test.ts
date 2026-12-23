import { describe, expect, it, vi } from 'vitest';
import {
  createOnlineCommunitySnapshot,
  DASHBOARD_REFRESH_INTERVAL_MS,
  fetchOnlineDashboardData,
  getOnlineStatsConfig,
  validateOnlineSiteUsageHistory,
} from '../dashboard/onlineStats';
import { applyOnlineDashboardData, createEmptyDashboardState } from '../dashboard/dashboardModel';

const NOW = new Date(2026, 11, 21, 12, 0, 0);

function responseLike(data: unknown, ok = true, status = 200) {
  return {
    ok,
    status,
    json: async () => data,
  } as unknown as Response;
}

const SITE_HISTORY = [
  {
    as_of_date: '2026-12-20',
    enabled_date: '2026-12-01',
    visited_browsers: 120,
    used_browsers: 30,
    used_today: 4,
  },
  {
    as_of_date: '2026-12-19',
    enabled_date: '2026-12-01',
    visited_browsers: 110,
    used_browsers: 28,
    used_today: 2,
  },
];

const COMMUNITY_ROWS = [
  {
    practice_date: '2026-12-19',
    participant_count: 2,
    practice_count: 6,
    duration_seconds: 1800,
    participant_avatars: ['https://images.xxapi.cn/images/head/a.jpg'],
    participant_nicknames: ['小甲'],
  },
  {
    practice_date: '2026-12-14',
    participant_count: 1,
    practice_count: 3,
    duration_seconds: 600,
  },
];

describe('看板在线统计配置与校验', () => {
  it('自动刷新间隔为 5 分钟', () => {
    expect(DASHBOARD_REFRESH_INTERVAL_MS).toBe(5 * 60 * 1000);
  });

  it('读取公开 Supabase 配置，缺失或异常时返回 null', () => {
    expect(getOnlineStatsConfig({
      VITE_SUPABASE_URL: ' https://example.supabase.co/ ',
      VITE_SUPABASE_PUBLISHABLE_KEY: ' public-key ',
    })).toEqual({ url: 'https://example.supabase.co', key: 'public-key' });
    expect(getOnlineStatsConfig({})).toBeNull();
    expect(getOnlineStatsConfig({
      VITE_SUPABASE_URL: 'not-a-url',
      VITE_SUPABASE_PUBLISHABLE_KEY: 'public-key',
    })).toBeNull();
    expect(getOnlineStatsConfig({
      VITE_SUPABASE_URL: 'javascript:alert(1)',
      VITE_SUPABASE_PUBLISHABLE_KEY: 'public-key',
    })).toBeNull();
  });

  it('校验站点每日历史：排序、接受数字字符串，拒绝空数组、重复日期与非法字段', () => {
    const snapshots = validateOnlineSiteUsageHistory([
      ...SITE_HISTORY,
      {
        as_of_date: '2026-12-18',
        enabled_date: null,
        visited_browsers: '0',
        used_browsers: '0',
        used_today: '0',
      },
    ]);
    expect(snapshots.map(snapshot => snapshot.asOfDate)).toEqual([
      '2026-12-18', '2026-12-19', '2026-12-20',
    ]);
    expect(snapshots[2]).toMatchObject({
      visitedBrowsers: 120, usedBrowsers: 30, usedToday: 4, enabledDate: '2026-12-01',
    });
    expect(() => validateOnlineSiteUsageHistory({})).toThrow(/必须是数组/);
    expect(() => validateOnlineSiteUsageHistory([])).toThrow(/为空/);
    expect(() => validateOnlineSiteUsageHistory([
      SITE_HISTORY[0],
      SITE_HISTORY[0],
    ])).toThrow(/重复/);
    expect(() => validateOnlineSiteUsageHistory([
      { ...SITE_HISTORY[0], used_browsers: 999 },
    ])).toThrow(/used_browsers/);
    expect(() => validateOnlineSiteUsageHistory([
      { ...SITE_HISTORY[0], id_hash: 'raw-browser-hash' },
    ])).toThrow(/id_hash/);
  });

  it('把社区 RPC 响应构造为 53 周日历快照，只保留白名单字段并过滤范围外日期', () => {
    const snapshot = createOnlineCommunitySnapshot([
      ...COMMUNITY_ROWS,
      { practice_date: '2025-12-21', participant_count: 1, practice_count: 1, duration_seconds: 0 },
      { practice_date: '2025-12-22', participant_count: 3, practice_count: 4, duration_seconds: 100 },
      { practice_date: '2026-12-21', participant_count: 1, practice_count: 2, duration_seconds: 30 },
    ], NOW);
    expect(snapshot.format).toBe('hh-jianpu-community-practice');
    expect(snapshot.version).toBe(1);
    expect(snapshot.startDate).toBe('2025-12-22');
    expect(snapshot.endDate).toBe('2026-12-21');
    expect(snapshot.exportedAt).toBe(NOW.toISOString());
    expect(snapshot.days).toEqual([
      { date: '2025-12-22', participants: 3, practiceCount: 4, durationSeconds: 100 },
      { date: '2026-12-14', participants: 1, practiceCount: 3, durationSeconds: 600 },
      { date: '2026-12-19', participants: 2, practiceCount: 6, durationSeconds: 1800 },
      { date: '2026-12-21', participants: 1, practiceCount: 2, durationSeconds: 30 },
    ]);
    const text = JSON.stringify(snapshot);
    expect(text).not.toContain('avatar');
    expect(text).not.toContain('nickname');
    expect(text).not.toContain('小甲');
    expect(() => createOnlineCommunitySnapshot([
      { practice_date: '2026-12-19', participant_count: 1, practice_count: 0, duration_seconds: 0 },
    ], NOW)).toThrow();
  });

  it('并行请求两个公开只读 RPC 并合并数据，不携带 service_role key', async () => {
    const calls: { url: string; init: RequestInit }[] = [];
    const fetcher = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      calls.push({ url, init: init ?? {} });
      if (url.endsWith('/get_public_site_usage_history')) return responseLike(SITE_HISTORY);
      if (url.endsWith('/get_community_practice_calendar')) return responseLike(COMMUNITY_ROWS);
      return responseLike({}, false, 404);
    }) as unknown as typeof fetch;
    const data = await fetchOnlineDashboardData(
      { url: 'https://example.supabase.co', key: 'public-key' },
      { fetcher, now: NOW },
    );
    expect(calls).toHaveLength(2);
    const paths = calls.map(call => call.url).sort();
    expect(paths).toEqual([
      'https://example.supabase.co/rest/v1/rpc/get_community_practice_calendar',
      'https://example.supabase.co/rest/v1/rpc/get_public_site_usage_history',
    ]);
    for (const call of calls) {
      expect(call.init.method).toBe('POST');
      expect(call.init.body).toBe('{}');
      expect(call.init.headers).toMatchObject({
        apikey: 'public-key',
        Authorization: 'Bearer public-key',
        'Content-Type': 'application/json',
      });
      expect(JSON.stringify(call.init.headers)).not.toContain('service_role');
    }
    expect(data.siteSnapshots.map(snapshot => snapshot.asOfDate)).toEqual(['2026-12-19', '2026-12-20']);
    expect(data.community.days).toHaveLength(2);
    expect(data.fetchedAt).toBe(NOW.toISOString());
  });

  it('任一 RPC 失败或响应异常时整体失败，保留调用方原有数据', async () => {
    const failingFetcher = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.endsWith('/get_public_site_usage_history')) return responseLike({}, false, 401);
      return responseLike(COMMUNITY_ROWS);
    }) as unknown as typeof fetch;
    await expect(fetchOnlineDashboardData(
      { url: 'https://example.supabase.co', key: 'public-key' },
      { fetcher: failingFetcher, now: NOW },
    )).rejects.toThrow(/HTTP 401/);

    const invalidFetcher = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.endsWith('/get_public_site_usage_history')) return responseLike([]);
      return responseLike(COMMUNITY_ROWS);
    }) as unknown as typeof fetch;
    await expect(fetchOnlineDashboardData(
      { url: 'https://example.supabase.co', key: 'public-key' },
      { fetcher: invalidFetcher, now: NOW },
    )).rejects.toThrow(/为空/);

    const state = createEmptyDashboardState();
    const updated = applyOnlineDashboardData(state, {
      siteSnapshots: validateOnlineSiteUsageHistory(SITE_HISTORY),
      community: createOnlineCommunitySnapshot(COMMUNITY_ROWS, NOW),
    });
    expect(updated.siteSnapshots.map(snapshot => snapshot.asOfDate)).toEqual(['2026-12-19', '2026-12-20']);
    expect(updated.community?.days).toHaveLength(2);
    expect(updated.siteSnapshots[0]?.visitedBrowsers).toBe(110);
  });
});
