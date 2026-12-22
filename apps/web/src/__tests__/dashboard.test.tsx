import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import DashboardApp from '../dashboard/DashboardApp';
import { ComicBarChart, ComicHorizontalBarChart, ComicLineChart, ComicRatioChart } from '../dashboard/DashboardCharts';
import { buildDailyUsageSeries, buildSiteChartPoints, buildUsageRatioSeries } from '../dashboard/dashboardSeries';
import type { DashboardState } from '../dashboard/dashboardModel';
import type { CommunityPracticeExportFile } from '../practiceReport/communityExport';
import type { SiteUsageSnapshot } from '../practiceReport/siteUsage';

const SITE_SNAPSHOTS: readonly SiteUsageSnapshot[] = [
  {
    asOfDate: '2026-12-19',
    enabledDate: '2026-12-01',
    visitedBrowsers: 100,
    usedBrowsers: 25,
    usedToday: 3,
  },
  {
    asOfDate: '2026-12-20',
    enabledDate: '2026-12-01',
    visitedBrowsers: 120,
    usedBrowsers: 30,
    usedToday: 4,
  },
];

const COMMUNITY: CommunityPracticeExportFile = {
  format: 'hh-jianpu-community-practice',
  version: 1,
  exportedAt: '2026-12-21T01:00:00.000Z',
  startDate: '2025-12-22',
  endDate: '2026-12-20',
  days: [
    { date: '2026-12-14', participants: 2, practiceCount: 6, durationSeconds: 1800 },
    { date: '2026-12-15', participants: 1, practiceCount: 3, durationSeconds: 600 },
    { date: '2026-12-16', participants: 3, practiceCount: 8, durationSeconds: 2400 },
    { date: '2026-12-17', participants: 2, practiceCount: 5, durationSeconds: 1200 },
    { date: '2026-12-18', participants: 4, practiceCount: 9, durationSeconds: 3000 },
    { date: '2026-12-19', participants: 2, practiceCount: 11, durationSeconds: 1800 },
  ],
};

const POPULATED_STATE: DashboardState = {
  siteSnapshots: SITE_SNAPSHOTS,
  community: COMMUNITY,
};

describe('开发者看板界面', () => {
  it('使用「开发者看板」命名，提示未配置在线统计，且已移除文件导入入口', () => {
    const html = renderToStaticMarkup(<DashboardApp onlineConfig={null} />);
    expect(html).toContain('开发者看板');
    expect(html).toContain('未配置在线统计');
    expect(html).toContain('暂无站点使用数据');
    expect(html).toContain('暂无社区公开汇总');
    expect(html).not.toContain('开发者补给站');
    expect(html).not.toContain('多人副本进行中');
    expect(html).not.toContain('刷新数据');
    expect(html).not.toContain('清空视图');
    expect(html).not.toContain('data-dashboard-online-refresh');
    expect(html).not.toContain('data-developer-cheer');
    expect(html).not.toContain('黄黑漫画风开发者补给站');
    expect(html).not.toContain('导入汇总文件');
    expect(html).not.toContain('type="file"');
    expect(html).not.toContain('data-dashboard-dropzone');
    expect(html).not.toContain('下载合并后的本地汇总');
    expect(html).not.toContain('数据截止日期');
    expect(html).not.toContain('浏览器数');
    expect(html).not.toContain('等级');
    expect(html).not.toContain('经验条');
    expect(html).not.toContain('42 遍');
  });

  it('已配置在线统计时首屏在页头右上角显示加载状态且不再提供手动操作按钮', () => {
    const html = renderToStaticMarkup(
      <DashboardApp
        onlineConfig={{ url: 'https://example.supabase.co', key: 'public-key' }}
      />,
    );
    expect(html).toContain('comic-hero-meta');
    expect(html).toContain('data-dashboard-online-status="loading"');
    expect(html).toContain('正在读取 Supabase 公开统计数据…');
    expect(html).not.toContain('在线统计');
    expect(html).not.toContain('developer-online-heading');
    expect(html).not.toContain('<button');
    expect(html).not.toContain('读取中…');
    expect(html).not.toContain('刷新数据');
    expect(html).not.toContain('清空视图');
    expect(html).not.toContain('data-dashboard-online-refresh');
  });

  it('有在线数据时展示漫画风面板、统计图表、历史变化与游戏化鼓励', () => {
    const html = renderToStaticMarkup(
      <DashboardApp initialState={POPULATED_STATE} onlineConfig={null} />,
    );
    expect(html).toContain('comic-dashboard');
    expect(html).toContain('comic-panel');
    expect(html).toContain('comic-hero');
    expect(html).toContain('comic-hero-meta');
    expect(html).toContain('截止：站点 2026-12-20 · 社区 2026-12-20');
    expect(html).not.toContain('developer-online-heading');
    expect(html).not.toContain('comic-panel--online');
    expect(html).toMatch(/<div class="comic-panel-head comic-panel-head--meta"><h2[^>]*>站点使用<\/h2><p class="comic-panel-meta">截至 2026-12-20/);
    expect(html).toMatch(/<div class="comic-panel-head comic-panel-head--meta"><h2[^>]*>社区练习<\/h2><p class="comic-panel-meta">2025-12-22 至 2026-12-20/);
    expect(html).toContain('累计访问人数');
    expect(html).toContain('累计使用人数');
    expect(html).toContain('当天首次使用人数');
    expect(html).toContain('120');
    expect(html).toContain('25.0%');
    expect(html).toContain('区间 2026-12-19 至 2026-12-20（1 天）访问 +20 人 · 使用 +5 人');
    expect(html).toContain('data-comic-line-chart');
    expect(html).toContain('data-comic-bar-chart');
    expect(html).toContain('data-comic-ratio-chart');
    expect(html).toContain('data-comic-hbar-chart');
    expect(html).toContain('12/14-12/20');
    expect(html).toContain('12/19 周六');
    expect(html).toContain('12/20 周日');
    expect(html).toMatch(/<svg[^>]*role="img"[^>]*aria-label="站点使用累计趋势折线图/);
    expect(html).toContain('上周有 6 天留下了练习记录，其中 5 天有多个账号练习。');
    expect(html).toContain('12月14日至20日 · 共 42 遍 · 已记录 3 小时');
    expect(html).toContain('各周练习趋势');
    expect(html).toContain('各周期练习天数');
    expect(html).toContain('每日练习遍数');
    expect(html).not.toContain('data-developer-cheer');
    expect(html).not.toContain('开发者补给站');
    expect(html).not.toContain('多人副本进行中！');
    expect(html).not.toContain('开发者 buff');
    expect(html).not.toContain('浏览器数');
    expect(html).not.toContain('刷新数据');
    expect(html).not.toContain('清空视图');
    expect(html).not.toContain('黄黑漫画风开发者补给站');
    expect(html).not.toContain('等级');
    expect(html).not.toContain('经验条');
  });
});

describe('看板图表与开发者鼓励', () => {
  it('生成累计趋势点与每日新增序列', () => {
    expect(buildSiteChartPoints([...SITE_SNAPSHOTS].reverse())).toEqual([
      { key: '2026-12-19', label: '12/19 周六', visited: 100, used: 25 },
      { key: '2026-12-20', label: '12/20 周日', visited: 120, used: 30 },
    ]);
    const daily = buildDailyUsageSeries(SITE_SNAPSHOTS);
    expect(daily).toEqual([
      { key: '2026-12-19', label: '12/19 周六', visits: 100, uses: 25, ariaLabel: '12/19 周六：新增访问 100 人，新增使用 25 人' },
      { key: '2026-12-20', label: '12/20 周日', visits: 20, uses: 5, ariaLabel: '12/20 周日：新增访问 20 人，新增使用 5 人' },
    ]);
    expect(buildUsageRatioSeries(SITE_SNAPSHOTS)).toEqual([
      { key: '2026-12-19', label: '12/19 周六', ratio: 0.25, visited: 100, used: 25 },
      { key: '2026-12-20', label: '12/20 周日', ratio: 0.25, visited: 120, used: 30 },
    ]);
    expect(buildUsageRatioSeries([{
      ...SITE_SNAPSHOTS[0]!,
      visitedBrowsers: 0,
      usedBrowsers: 0,
    }])).toEqual([]);
  });

  it('图表在空数据时显示占位，有数据时输出无障碍标签与悬停明细', () => {
    expect(renderToStaticMarkup(<ComicLineChart points={[]} hint="h" />)).toContain('暂无足够数据绘图');
    expect(renderToStaticMarkup(<ComicRatioChart points={[]} hint="h" />)).toContain('暂无足够数据绘图');
    expect(renderToStaticMarkup(<ComicBarChart items={[]} ariaLabel="a" />)).toContain('暂无足够数据绘图');

    const line = renderToStaticMarkup(
      <ComicLineChart points={buildSiteChartPoints(SITE_SNAPSHOTS)} hint="h" defaultHoveredIndex={0} />,
    );
    expect(line).toContain('tabindex="0"');
    expect(line).toContain('comic-chart-guide');
    expect(line).toContain('role="tooltip"');
    expect(line).toContain('2026-12-19 周六');
    expect(line).toContain('累计访问 100 人');
    expect(line).toContain('累计使用 25 人');
    expect(line).toContain('累计使用占比 25.0%');

    const ratio = renderToStaticMarkup(
      <ComicRatioChart
        points={[{
          key: '2026-12-19',
          label: '12/19',
          ratio: 0.25,
          visited: 100,
          used: 25,
        }]}
        hint="1 天"
        defaultHoveredIndex={0}
      />,
    );
    expect(ratio).toContain('data-comic-ratio-chart');
    expect(ratio).toContain('aria-label="累计使用占比趋势折线图：占比 25.0% 至 25.0%"');
    expect(ratio).toContain('2026-12-19 周六');
    expect(ratio).toContain('累计使用占比 25.0%');

    const bars = renderToStaticMarkup(
      <ComicBarChart
        ariaLabel="趋势图"
        defaultHoveredKey="2026-12-14"
        items={[{
          key: '2026-12-14',
          label: '12/14',
          valueLabel: '5 遍',
          values: [{ value: 5, tone: 'ink' }],
          ariaLabel: '12月14日至20日：5 遍',
          tooltip: {
            title: '12月14日至20日',
            lines: ['练习 5 遍', '有记录 2 天', '多人练习 1 天'],
          },
        }]}
      />,
    );
    expect(bars).toContain('data-comic-bar-chart');
    expect(bars).toContain('aria-label="12月14日至20日：5 遍"');
    expect(bars).toContain('5 遍');
    expect(bars).toContain('role="tooltip"');
    expect(bars).toContain('12月14日至20日');
    expect(bars).toContain('练习 5 遍');
    expect(bars).toContain('有记录 2 天');
    expect(bars).toContain('多人练习 1 天');

    expect(renderToStaticMarkup(<ComicHorizontalBarChart items={[]} ariaLabel="a" />))
      .toContain('暂无足够数据绘图');
    const hbars = renderToStaticMarkup(
      <ComicHorizontalBarChart
        ariaLabel="趋势条形图"
        defaultHoveredKey="2026-12-14"
        items={[{
          key: '2026-12-14',
          label: '12/14-12/20',
          valueLabel: '5 遍',
          values: [{ value: 5, tone: 'ink' }],
          ariaLabel: '12月14日至20日：5 遍',
          tooltip: {
            title: '12月14日至20日',
            lines: ['练习 5 遍', '有记录 2 天'],
          },
        }]}
      />,
    );
    expect(hbars).toContain('data-comic-hbar-chart');
    expect(hbars).toContain('12/14-12/20');
    expect(hbars).toContain('aria-label="12月14日至20日：5 遍"');
    // 未传 onSelect 时不渲染可点击按钮，但仍保留无障碍标签与提示。
    expect(hbars).not.toContain('<button');
    expect(hbars).toContain('role="tooltip"');
    expect(hbars).toContain('练习 5 遍');
  });

  it('看板文字字号不小于 12px', () => {
    const css = readFileSync(new URL('../dashboard/dashboard.css', import.meta.url), 'utf8');
    const sizes = [...css.matchAll(/font-size:\s*(\d+(?:\.\d+)?)px/g)].map(match => Number(match[1]));
    expect(sizes.length).toBeGreaterThan(0);
    expect(Math.min(...sizes)).toBeGreaterThanOrEqual(12);
  });

});
