import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import DashboardApp from '../dashboard/DashboardApp';
import { AnimatedNumber } from '../dashboard/AnimatedNumber';
import { ProductReport } from '../dashboard/ProductAnalyticsSection';
import { SiteTrafficInsights } from '../dashboard/SiteTrafficInsights';
import type { ProductAnalyticsReport } from '../dashboard/productAnalyticsReport';
import { buildCommunityReportPeriods } from '../dashboard/communityPeriods';
import { ComicBarChart, ComicHorizontalBarChart, ComicLineChart, ComicPieChart } from '../dashboard/DashboardCharts';
import { MetricHelp } from '../dashboard/MetricHelp';
import { placeMetricTooltip } from '../dashboard/metricTooltipPosition';
import { dashboardMetricInfo } from '../dashboard/dashboardMetricInfo';
import { formatSharePercent } from '../dashboard/dashboardShare';
import { resolveActiveTocItem } from '../dashboard/dashboardTocModel';
import { getDashboardTocItems } from '../dashboard/dashboardConfig';
import { buildDailyUsageSeries, buildSiteChartPoints, placeChartTooltip } from '../dashboard/dashboardSeries';
import type { DashboardState } from '../dashboard/dashboardModel';
import type { CommunityPracticeExportFile } from '../practiceReport/communityExport';
import type { SiteUsageSnapshot } from '../practiceReport/siteUsage';
import type { SiteUsageInsights } from '../dashboard/siteInsights';
import { normalizeCommunityPracticeInsights } from '../dashboard/communityInsights';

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

const SITE_INSIGHTS: SiteUsageInsights = {
  version: 1,
  startDate: '2026-12-15',
  endDate: '2026-12-21',
  days: Array.from({ length: 7 }, (_, index) => ({
    date: `2026-12-${15 + index}`,
    pageviews: index + 1,
    visits: index,
    visitors: index,
  })),
  summary: {
    pageviews: 28,
    visits: 21,
    visitors: 15,
    bounceRate: { visits: 21, bounces: 1 },
    averageDurationSeconds: 75.5,
    pages: [{ key: 'home', total: 20 }, { key: 'editor', total: 8 }],
    sources: [{ key: 'search', total: 21 }],
    firstSources: [{ key: 'search', total: 21 }],
    versions: [{ key: 'v0.51.5', total: 21 }],
    utmSources: [{ key: 'newsletter', total: 21 }],
    utmMediums: [],
    utmCampaigns: [],
    devices: [{ key: 'desktop', total: 21 }],
    browsers: [{ key: 'chrome', total: 21 }],
    os: [{ key: 'macos', total: 21 }],
    screens: [{ key: 'gt1024', total: 21 }],
    languages: [{ key: 'zh', total: 21 }],
  },
  vitals: {
    LCP: { samples: 21, p75: 1200 },
    INP: { samples: 21, p75: 80 },
    CLS: { samples: 21, p75: 0.02 },
    FCP: { samples: 21, p75: 500 },
    TTFB: { samples: 21, p75: 200 },
  },
};

const POPULATED_STATE: DashboardState = {
  siteSnapshots: SITE_SNAPSHOTS,
  siteInsights: SITE_INSIGHTS,
  community: COMMUNITY,
  communityInsights: null,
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
    expect(html).not.toContain('等级');
    expect(html).not.toContain('经验条');
    expect(html).not.toContain('42 遍');
    expect(html).toContain('data-dashboard-toc');
    expect(html).toContain('aria-label="看板目录"');
    expect(html).toContain('aria-label="目录"');
    expect(html).toContain('href="#developer-site-heading"');
    expect(html).toContain('href="#developer-community-heading"');
    expect(html).not.toContain('href="#product-analytics-heading"');
    expect(html.match(/aria-current="location"/g)).toHaveLength(1);
  });

  it('已配置在线统计时首屏在页头右上角显示加载状态且不再提供手动操作按钮', () => {
    const html = renderToStaticMarkup(
      <DashboardApp
        onlineConfig={{ url: 'https://example.supabase.co', key: 'public-key' }}
      />,
    );
    expect(html).toContain('comic-hero-meta');
    expect(html).toContain('data-dashboard-online-status="loading"');
    expect(html).toContain('comic-spinner');
    expect(html).toContain('data-dashboard-loading-section="site"');
    expect(html).toContain('data-dashboard-loading-section="community"');
    expect(html).toContain('data-dashboard-skeleton="site"');
    expect(html).toContain('data-dashboard-skeleton="community"');
    expect(html).toContain('加载中');
    expect(html).not.toContain('暂无站点使用数据');
    expect(html).not.toContain('暂无社区公开汇总');
    expect(html).not.toContain('在线统计');
    expect(html).not.toContain('developer-online-heading');
    expect(html).toContain('comic-loading-tag');
    expect(html).not.toContain('请先在主站');
    expect(html.indexOf('developer-site-heading')).toBeLessThan(html.indexOf('product-analytics-heading'));
    expect(html).not.toContain('读取中…');
    expect(html).not.toContain('刷新数据');
    expect(html).not.toContain('清空视图');
    expect(html).not.toContain('data-dashboard-online-refresh');
    expect(html).toContain('href="#product-analytics-heading"');
    expect(html).toContain('href="#developer-site-heading"');
    expect(html).toContain('href="#developer-community-heading"');
  });

  it('产品使用面板默认展开并提示数据统计调试中', () => {
    const html = renderToStaticMarkup(
      <DashboardApp onlineConfig={{ url: 'https://example.supabase.co', key: 'public-key' }} />,
    );
    expect(html).toContain('数据统计调试中');
    expect(html).toContain('总览');
    expect(html).toContain('社区自然周');
    expect(html).toContain('aria-expanded="true"');
    expect(html).toContain('aria-controls="product-analytics-body"');
    expect(html).not.toMatch(/<div id="product-analytics-body" hidden=""/);
  });

  it('产品使用概览展示留存率并移除底部数据状态区', () => {
    const report: ProductAnalyticsReport = {
      version: 1,
      startDate: '2026-12-01',
      endDate: '2026-12-20',
      generatedAt: '2026-12-23T05:40:00.000Z',
      hasFullWindow: true,
      hasPriorWindow: true,
      hasActivationWindow: true,
      hasRetentionWindow: true,
      active: { current: 40, previous: 30, returning: 10 },
      activation: { total: 20, completed: 10 },
      retention: { total: 20, completed: 5 },
      previous: null,
      retentionWeeks: [],
      firstTasks: [],
      acquisition: {
        source: [
          { key: 'search', total: 50, entered: 40, completed: 20 },
          { key: 'share', total: 25, entered: 20, completed: 10 },
          { key: 'external', total: 15, entered: 10, completed: 5 },
          { key: 'direct', total: 10, entered: 8, completed: 4 },
        ],
      },
      tasks: [],
      taskDevices: {},
      reasons: {},
      durations: {},
      features: [],
    };
    const html = renderToStaticMarkup(<ProductReport report={report} />);
    expect(html).toContain('留存率');
    expect(html).toContain('25.0%（10/40）');
    expect(html).toContain('近 7 日有效使用访客');
    expect(html).toContain('次周留存率');
    expect(html).toContain('回访访客');
    expect(html).toContain('回访使用 ÷ 近 7 日有效使用');
    expect(html).toContain('访问来源（每次访问）');
    expect(html).toContain('50.0%');
    expect(html).toContain('25.0%');
    expect(html.indexOf('到访与承接')).toBeLessThan(html.indexOf('访问来源（每次访问）'));
    expect(html).not.toContain('数据状态');
    expect(html).not.toContain('统计规则');
    expect(html).not.toContain('迟到记录');
    expect(html).not.toContain('重复记录');
    expect(html).not.toContain('拒绝记录');
    expect(html).not.toContain('细分样本少于 20 时隐藏');
  });

  it('数字组件在静态渲染显示目标值，浏览器加载完成后再执行递增动画', () => {
    const html = renderToStaticMarkup(
      <AnimatedNumber value={128} format={value => `${Math.round(value)} 人`} />,
    );
    expect(html).toContain('data-dashboard-count-up="128"');
    expect(html).toContain('128 人');
  });

  it('有在线数据时展示漫画风面板、统计图表、历史变化与游戏化鼓励', () => {
    const html = renderToStaticMarkup(
      <DashboardApp initialState={POPULATED_STATE} onlineConfig={null} />,
    );
    expect(html).toContain('comic-dashboard');
    expect(html).toContain('comic-panel');
    expect(html).toContain('comic-hero');
    expect(html).toContain('comic-hero-meta');
    expect(html).not.toContain('截止：站点');
    expect(html).not.toContain('developer-online-heading');
    expect(html).not.toContain('comic-panel--online');
    expect(html).toMatch(/<div class="comic-panel-head comic-panel-head--meta"><h2[^>]*>站点使用<\/h2><p class="comic-panel-meta">区间 2026-12-19 至 2026-12-20/);
    expect(html).not.toContain('截至 2026-12-20');
    expect(html).not.toContain('统计起点 2026-12-01');
    expect(html).toMatch(/<div class="comic-panel-head comic-panel-head--meta"><h2[^>]*>社区练习<\/h2><p class="comic-panel-meta">2025-12-22 至 2026-12-20/);
    expect(html).toContain('累计访客');
    expect(html).toContain('站点累计使用（起播/保存）');
    expect(html).toContain('当日新增站点使用');
    expect(html).toContain('以上指标按浏览器去重，同一浏览器只计一次。');
    expect(html).toContain('120');
    expect(html).toContain('25.0%');
    expect(html).toContain('data-dashboard-count-up="120"');
    expect(html).toContain('data-dashboard-count-up="0.25"');
    expect(html).toContain('区间 2026-12-19 至 2026-12-20（1 天）访客 +20 个 · 有效使用 +5 个');
    expect(html).toContain('近 7 日访问概览');
    expect(html).toContain('浏览量');
    expect(html).toContain('访问次数');
    expect(html).toContain('跳出率');
    expect(html).toContain('4.8%（1/21）');
    expect(html).toContain('平均停留时长');
    expect(html).toContain('1 分 16 秒');
    expect(html).toContain('Web Vitals');
    expect(html).toContain('1200 ms');
    expect(html).toContain('0.020');
    expect(html).toContain('样本 21');
    expect(html).toContain('data-comic-line-chart');
    expect(html).toContain('data-comic-bar-chart');
    expect(html).toContain('data-comic-hbar-chart');
    expect(html).not.toContain('data-comic-ratio-chart');
    expect(html).not.toContain('累计使用占比趋势');
    expect(html).toContain('12/14-12/20');
    expect(html).toContain('12/19 周六');
    expect(html).toContain('12/20 周日');
    expect(html).toMatch(/<svg[^>]*role="img"[^>]*aria-label="站点使用累计趋势折线图/);
    expect(html).toContain('上周有 6 天留下了练习记录，其中 5 天有多个账号练习。');
    expect(html).toContain('12月14日至20日 · 共 42 遍 · 已记录 3 小时');
    expect(html).toContain('各周练习趋势与练习天数');
    expect(html).toContain('社区练习遍数与练习天数双轴折线图');
    expect(html).toContain('每日练习遍数');
    expect(html).not.toContain('data-developer-cheer');
    expect(html).not.toContain('开发者补给站');
    expect(html).not.toContain('多人副本进行中！');
    expect(html).not.toContain('开发者 buff');
    expect(html).not.toContain('刷新数据');
    expect(html).not.toContain('清空视图');
    expect(html).not.toContain('黄黑漫画风开发者补给站');
    expect(html).not.toContain('等级');
    expect(html).not.toContain('经验条');
  });
});

describe('看板社区练习周期选择', () => {
  it('月报追加截至数据截止日的当前月份，周报仍只保留完整周', () => {
    const months = buildCommunityReportPeriods('month', '2025-12-22', '2026-12-22');
    expect(months[months.length - 2]).toEqual({
      kind: 'month', startKey: '2026-11-01', endKey: '2026-11-30',
    });
    expect(months[months.length - 1]).toEqual({
      kind: 'month', startKey: '2026-12-01', endKey: '2026-12-22',
    });
    expect(months.some(period => period.startKey === '2025-12-01')).toBe(false);
    expect(buildCommunityReportPeriods('month', '2026-12-01', '2026-12-22')).toEqual([
      { kind: 'month', startKey: '2026-12-01', endKey: '2026-12-22' },
    ]);

    const weeks = buildCommunityReportPeriods('week', '2026-12-01', '2026-12-22');
    expect(weeks[weeks.length - 1]).toEqual({
      kind: 'week', startKey: '2026-12-14', endKey: '2026-12-20',
    });
    expect(weeks.every(period => period.endKey <= '2026-12-22')).toBe(true);
  });

  it('数据截止日恰逢月末时当前月份只出现一次', () => {
    expect(buildCommunityReportPeriods('month', '2026-11-01', '2026-12-31')).toEqual([
      { kind: 'month', startKey: '2026-11-01', endKey: '2026-11-30' },
      { kind: 'month', startKey: '2026-12-01', endKey: '2026-12-31' },
    ]);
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
      { key: '2026-12-19', label: '12/19 周六', visits: 100, uses: 25, ariaLabel: '12/19 周六：新增访客 100 个，新增有效使用 25 个' },
      { key: '2026-12-20', label: '12/20 周日', visits: 20, uses: 5, ariaLabel: '12/20 周日：新增访客 20 个，新增有效使用 5 个' },
    ]);
  });

  it('图表在空数据时显示占位，有数据时输出无障碍标签与悬停明细', () => {
    expect(renderToStaticMarkup(<ComicLineChart points={[]} hint="h" />)).toContain('暂无足够数据绘图');
    expect(renderToStaticMarkup(<ComicBarChart items={[]} ariaLabel="a" />)).toContain('暂无足够数据绘图');

    const line = renderToStaticMarkup(
      <ComicLineChart points={buildSiteChartPoints(SITE_SNAPSHOTS)} hint="h" defaultHoveredIndex={0} />,
    );
    expect(line).toContain('tabindex="0"');
    expect(line).toContain('comic-chart-guide');
    expect(line).toContain('role="tooltip"');
    expect(line).toContain('2026-12-19 周六');
    expect(line).toContain('累计访客 100 个');
    expect(line).toContain('站点使用 25 个');
    expect(line).toContain('站点访问转使用率 25.0%');
    const areaGradientId = /<linearGradient[^>]*id="(dash-area-[^"]+)"/.exec(line)?.[1];
    expect(areaGradientId).toBeTruthy();
    expect(line).toContain(`fill="url(#${areaGradientId})"`);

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

    const autoScale = renderToStaticMarkup(
      <ComicHorizontalBarChart
        ariaLabel="自适应条形图"
        items={[{
          key: 'a',
          label: 'A',
          values: [{ value: 25, tone: 'ink' }],
        }]}
      />,
    );
    expect(autoScale).toContain('width:100%');
    const fixedScale = renderToStaticMarkup(
      <ComicHorizontalBarChart
        ariaLabel="占比条形图"
        axisMax={100}
        items={[{
          key: 'a',
          label: 'A',
          valueLabel: '25 · 25.0%',
          values: [{ value: 25, tone: 'ink' }],
        }]}
      />,
    );
    expect(fixedScale).toContain('width:25%');

    expect(renderToStaticMarkup(
      <ComicPieChart items={[]} ariaLabel="a" />,
    )).toContain('暂无足够数据绘图');
    const pie = renderToStaticMarkup(
      <ComicPieChart
        ariaLabel="操作系统占比图，总样本 28 次访问"
        defaultHoveredKey="windows"
        items={[
          {
            key: 'windows',
            label: 'Windows',
            valueLabel: '15 · 53.6%',
            share: 53.6,
            ariaLabel: 'Windows：次数 15，占比 53.6%，总样本 28 次访问',
            tooltip: {
              title: 'Windows',
              lines: ['次数 15', '占比 53.6%', '总样本 28 次访问'],
            },
          },
          {
            key: 'macos',
            label: 'macOS',
            valueLabel: '11 · 39.3%',
            share: 39.3,
            ariaLabel: 'macOS：次数 11，占比 39.3%，总样本 28 次访问',
            tooltip: {
              title: 'macOS',
              lines: ['次数 11', '占比 39.3%', '总样本 28 次访问'],
            },
          },
        ]}
      />,
    );
    expect(pie).toContain('data-comic-pie-chart');
    expect(pie).toContain('comic-pie-slice');
    expect(pie).not.toContain('comic-donut');
    expect(pie).toContain('Windows');
    expect(pie).toContain('15 · 53.6%');
    expect(pie).toContain('role="tooltip"');
    expect(pie).toContain('次数 15');
    expect(pie).toContain('占比 53.6%');
    expect(pie).toContain('总样本 28 次访问');
    const fullPie = renderToStaticMarkup(
      <ComicPieChart
        ariaLabel="来源饼图，总样本 30 次访问"
        items={[{
          key: 'direct',
          label: '直接或未知',
          valueLabel: '30 · 100.0%',
          share: 100,
          ariaLabel: '直接或未知：次数 30，占比 100.0%，总样本 30 次访问',
        }]}
      />,
    );
    expect(fullPie).toContain('<circle');
    expect(fullPie).toContain('comic-pie-slice');
  });

  it('柱状图浮层贴近鼠标并限制在图表容器内', () => {
    expect(placeChartTooltip(400, 200, 100, 100, 120, 60)).toEqual({ left: 112, top: 70 });
    expect(placeChartTooltip(400, 200, 350, 10, 120, 60)).toEqual({ left: 218, top: 4 });
    expect(placeChartTooltip(400, 200, 10, 190, 120, 60)).toEqual({ left: 22, top: 136 });
    expect(placeChartTooltip(180, 120, 90, 60, 200, 80)).toEqual({ left: 4, top: 20 });
  });

  it('看板文字字号不小于 12px', () => {
    const css = readFileSync(new URL('../dashboard/dashboard.css', import.meta.url), 'utf8');
    const sizes = [...css.matchAll(/font-size:\s*(\d+(?:\.\d+)?)px/g)].map(match => Number(match[1]));
    expect(sizes.length).toBeGreaterThan(0);
    expect(Math.min(...sizes)).toBeGreaterThanOrEqual(12);
  });

  it('月报多柱状图均分宽度且不产生横向滚动条', () => {
    const css = readFileSync(new URL('../dashboard/dashboard.css', import.meta.url), 'utf8');
    expect(css).toMatch(/\.comic-shell\s*\{[^}]*grid-template-columns:\s*minmax\(0,\s*1fr\)/);
    expect(css).toMatch(/\.comic-panel\s*\{[^}]*min-width:\s*0/);
    expect(css).toMatch(/\.comic-bars-wrap\s*\{[^}]*min-width:\s*0/);
    expect(css).toMatch(/\.comic-bars\.comic-bars--compact\s*\{[^}]*overflow-x:\s*hidden/);
    expect(css).toMatch(/\.comic-bars--compact \.comic-bar-item\s*\{[^}]*flex:\s*1 1 0[^}]*min-width:\s*0/);

    expect(css).toMatch(/\.comic-bar-tooltip,\s*\.comic-hbar-tooltip,\s*\.comic-pie-tooltip\s*\{[^}]*transform:\s*none/);

    const items = Array.from({ length: 31 }, (_, index) => ({
      key: `2026-12-${String(index + 1).padStart(2, '0')}`,
      label: String(index + 1),
      valueLabel: String(index + 1),
      values: [{ value: index + 1, tone: 'ink' as const }],
    }));
    const html = renderToStaticMarkup(
      <ComicBarChart items={items} ariaLabel="月报每日练习" compact />,
    );
    expect(html).toContain('comic-bars comic-bars--compact');
    expect(html).not.toContain('comic-bar-value');
    expect(html.match(/aria-hidden="true"/g)).toHaveLength(24);
    expect(html).toContain('>31</span>');
  });

});

describe('看板指标说明', () => {
  const richReport: ProductAnalyticsReport = {
    version: 1,
    startDate: '2026-12-01',
    endDate: '2026-12-20',
    generatedAt: '2026-12-23T05:40:00.000Z',
    hasFullWindow: true,
    hasPriorWindow: true,
    hasActivationWindow: true,
    hasRetentionWindow: true,
    active: { current: 40, previous: 30, returning: 10 },
    activation: { total: 20, completed: 10 },
    retention: { total: 20, completed: 5 },
    previous: {
      activation: { total: 20, completed: 8 },
      retention: { total: 20, completed: 4 },
      tasks: [],
    },
    retentionWeeks: [{ key: '2026-12-01', total: 20, completed: 10 }],
    firstTasks: [{ key: 'play', total: 20, completed: 15 }],
    acquisition: {
      source: [{ key: 'search', total: 50, entered: 40, completed: 20 }],
      entry: [{ key: 'editor', total: 30, entered: 30, completed: 15 }],
      device: [{ key: 'mobile', total: 25, entered: 20, completed: 10 }],
    },
    tasks: [
      { key: 'play', total: 25, completed: 20, failed: 2, cancelled: 1, missing: 2 },
      { key: 'save', total: 25, completed: 20, failed: 2, cancelled: 1, missing: 2 },
      { key: 'recognition', total: 25, completed: 20, failed: 2, cancelled: 1, missing: 2, applied: 8 },
      { key: 'export', total: 25, completed: 20, failed: 2, cancelled: 1, missing: 2, print_opened: 5 },
    ],
    taskDevices: {
      play: [{ key: 'mobile', total: 25, completed: 20 }],
      export: [{ key: 'desktop', total: 25, completed: 20 }],
    },
    reasons: {
      play: [{ key: 'audio', total: 25 }],
      export: [{ key: 'generation', total: 25 }],
    },
    durations: {
      warm: [{ key: 'lt2', total: 25 }],
      cold: [{ key: '5to15', total: 25 }],
    },
    features: [{ key: 'play', total: 25 }],
  };

  it('所有指标都有非空的解释与计算方式', () => {
    const entries = Object.entries(dashboardMetricInfo);
    expect(entries.length).toBeGreaterThan(50);
    for (const [key, info] of entries) {
      expect(info.label.trim(), key).not.toBe('');
      expect(info.explanation.trim(), key).not.toBe('');
      expect(info.calculation.trim(), key).not.toBe('');
      expect('source' in info, key).toBe(false);
    }
    expect(dashboardMetricInfo.productActive?.calculation).toContain('7 个自然日');
    expect(dashboardMetricInfo.siteUsed?.calculation).toContain('主动成功播放或手动保存');
    expect(dashboardMetricInfo.communityPracticeCount?.calculation).toContain('练习遍数之和');
  });

  it('看板渲染的所有指标说明 key 都已在注册表中定义', () => {
    const html = renderToStaticMarkup(
      <>
        <DashboardApp initialState={POPULATED_STATE} onlineConfig={null} />
        <ProductReport report={richReport} />
      </>,
    );
    const keys = [...html.matchAll(/data-metric-help="([^"]+)"/g)].map(match => match[1]!);
    expect(keys.length).toBeGreaterThan(25);
    for (const key of keys) {
      expect(dashboardMetricInfo[key], key).toBeDefined();
    }
    for (const expected of [
      'productActive', 'productRetentionRate', 'productTaskRecognition', 'productFeatureCoverage',
      'siteVisited', 'siteUsed', 'siteUsedToday', 'siteUsageRatio',
      'sitePageviews', 'siteVisits', 'siteBounceRate', 'siteVitalLCP', 'siteDimensionLanguages',
      'communityPracticeCount', 'communityRecordedDays', 'communityMultiDays', 'communityDuration',
      'communityTrendPractice', 'communityMilestones',
    ]) {
      expect(keys, expected).toContain(expected);
    }
    expect(html).toContain('data-metric-help="siteVisited"');
    expect(html).toContain('aria-label="累计访客：查看解释与计算方式"');
    expect(html).toContain('aria-label="站点累计使用（起播/保存）：查看解释与计算方式"');
    expect(html).not.toContain('数据来源');
  });

  it('行内指标标签输出可聚焦按钮与提示标记', () => {
    const html = renderToStaticMarkup(<MetricHelp metric="siteUsed">站点累计使用（起播/保存）</MetricHelp>);
    expect(html).toContain('<button');
    expect(html).toContain('data-metric-help="siteUsed"');
    expect(html).toContain('type="button"');
    expect(html).toContain('comic-metric-help-mark');
    expect(html).toContain('站点累计使用（起播/保存）');
  });

  it('产品统计未满 7 天时显示早期近 7 日有效使用访客并保留结算留存口径', () => {
    const early = renderToStaticMarkup(<ProductReport report={{
      ...richReport,
      hasFullWindow: false,
      active: { current: 0, previous: 0, returning: 0 },
      earlyActive: { current: 10 },
    }} />);
    expect(early).toContain('<dt>近 7 日有效使用访客</dt><dd>10</dd>');
    expect(early).toContain('早期数据 · 观察未满 7 天');
    expect(early).toContain('<dt>留存率</dt><dd>—</dd>');

    const settled = renderToStaticMarkup(<ProductReport report={{
      ...richReport,
      hasFullWindow: true,
      active: { current: 40, previous: 30, returning: 10 },
      earlyActive: { current: 10 },
    }} />);
    expect(settled).toContain('<dt>近 7 日有效使用访客</dt><dd>40</dd>');
    expect(settled).not.toContain('早期数据 · 观察未满 7 天');
  });

  it('产品统计未满 7 天时显示早期首次使用率与提示', () => {
    const base: ProductAnalyticsReport = {
      ...richReport,
      hasActivationWindow: false,
      earlyActivation: { total: 25, completed: 10 },
    };
    const ready = renderToStaticMarkup(<ProductReport report={base} />);
    expect(ready).toContain('40.0%（10/25）');
    expect(ready).toContain('早期数据 · 观察未满 7 天');

    const small = renderToStaticMarkup(
      <ProductReport report={{ ...base, earlyActivation: { total: 10, completed: 3 } }} />,
    );
    expect(small).toContain('30.0%（3/10）');
    expect(small).not.toContain('样本不足');
    expect(small).not.toContain('data-metric-shortfall');

    const empty = renderToStaticMarkup(
      <ProductReport report={{ ...base, earlyActivation: { total: 0, completed: 0 } }} />,
    );
    expect(empty).not.toContain('采集中');
    expect(empty).toContain('<dd>—</dd>');
  });

  it('产品统计未满 7 天按缺失为 0 显示且不出现采集中', () => {
    const zeroReport: ProductAnalyticsReport = {
      ...richReport,
      startDate: '2026-12-23',
      endDate: '2026-12-21',
      hasFullWindow: false,
      hasPriorWindow: false,
      hasActivationWindow: false,
      hasRetentionWindow: false,
      active: { current: 0, previous: 0, returning: 0 },
      activation: { total: 0, completed: 0 },
      retention: { total: 0, completed: 0 },
      earlyActivation: { total: 0, completed: 0 },
      previous: null,
    };
    const html = renderToStaticMarkup(<ProductReport report={zeroReport} />);
    expect(html).not.toContain('采集中');
    expect(html).toContain('<dt>近 7 日有效使用访客</dt><dd>0</dd>');
    expect(html).toContain('<dt>回访访客</dt><dd>0</dd>');
    expect(html).toContain('<dt>留存率</dt><dd>—</dd>');
    expect(html).toContain('<dt>次周留存率</dt><dd>—</dd>');
    expect(html).not.toContain('—（0/0）');
  });

  it('产品使用缺失数据时显示占位符而不是样本不足', () => {
    const report: ProductAnalyticsReport = {
      ...richReport,
      activation: null,
      retention: null,
      firstTasks: null,
      acquisition: { ...richReport.acquisition, source: null },
      tasks: [{ key: 'play' }, { key: 'recognition', total: 25, completed: 20 }],
      taskDevices: { recognition: null },
      reasons: { recognition: null },
      durations: { warm: null },
      features: [{ key: 'play' }],
      retentionWeeks: [{ key: '2026-12-01' }],
      shortfalls: {
        activation: 5,
        retention: 7,
        acquisition: { source: 6 },
        tasks: { play: 8 },
        taskDevices: { recognition: 9 },
        reasons: { recognition: 10 },
        durations: { warm: 11 },
        features: { play: 12 },
        firstTasks: 13,
        retentionWeeks: { '2026-12-01': 14 },
      },
    };
    const html = renderToStaticMarkup(<ProductReport report={report} />);
    expect(html).not.toContain('样本不足');
    expect(html).not.toContain('data-metric-shortfall');
    expect(html).toContain('—');
    const legacy = renderToStaticMarkup(
      <ProductReport report={{ ...report, shortfalls: undefined }} />,
    );
    expect(legacy).not.toContain('样本不足');
  });

  it('站点分组以图形展示小样本次数与占比，悬停明细与标题带总样本数', () => {
    const insights: SiteUsageInsights = {
      ...SITE_INSIGHTS,
      summary: {
        ...SITE_INSIGHTS.summary,
        pageviews: 100,
        visits: 40,
        pages: [{ key: 'home', total: 99 }, { key: 'labs', total: 1 }],
        devices: [{ key: 'desktop', total: 39 }, { key: 'tablet', total: 1 }],
        browsers: [{ key: 'chrome', total: 38 }, { key: 'safari', total: 2 }],
        os: [{ key: 'windows', total: 35 }, { key: 'macos', total: 3 }, { key: 'ios', total: 2 }],
        screens: [{ key: 'gt1024', total: 36 }, { key: '360to430', total: 4 }],
        languages: [{ key: 'zh', total: 39 }, { key: 'en', total: 1 }],
      },
    };
    const html = renderToStaticMarkup(<SiteTrafficInsights insights={insights} />);
    expect(html).toContain('data-comic-hbar-chart');
    expect(html).toContain('data-comic-pie-chart');
    expect(html).toContain('data-echart=""');
    expect(html).toContain('近 7 日浏览量与访问次数折线图');
    expect(html).not.toContain('<table');
    // 页面浏览使用横向条形图，页面浏览占比按总浏览量计算。
    expect(html).toContain('首页');
    expect(html).toContain('99 · 99.0%');
    expect(html).toContain('实验室');
    expect(html).toContain('1 · 1.0%');
    expect(html).toContain('aria-label="首页：次数 99，占比 99.0%，总样本 100 次浏览"');
    // 操作系统使用饼图，图例显示各分类次数与占比；悬停明细包含总样本。
    expect(html).toContain('Windows');
    expect(html).toContain('35 · 87.5%');
    expect(html).toContain('macOS');
    expect(html).toContain('3 · 7.5%');
    expect(html).toContain('iOS');
    expect(html).toContain('2 · 5.0%');
    expect(html).toContain('aria-label="Windows：次数 35，占比 87.5%，总样本 40 次访问"');
    expect(html).not.toContain('comic-donut');
    expect(html).toContain('data-metric-help="siteDimensionOs"');
    expect(html).toContain('data-metric-sample="40 次访问"');
    expect(html).toContain('data-metric-sample="100 次浏览"');
    expect(html).not.toContain('样本不足');
    // 页面浏览在前，更多访问构成包含 UTM 与访问环境。
    expect(html).toContain('comic-site-charts--utm');
    const order = [
      'siteDimensionPages',
      'siteDimensionUtmSources',
      'siteDimensionUtmMediums',
      'siteDimensionUtmCampaigns',
    ].map(metric => html.indexOf(`data-metric-help="${metric}"`));
    expect(order.every(index => index >= 0)).toBe(true);
    expect([...order].sort((left, right) => left - right)).toEqual(order);
  });

  it('占比格式化处理零值、小占比与零分母', () => {
    expect(formatSharePercent(35, 40)).toBe('87.5%');
    expect(formatSharePercent(0, 40)).toBe('0.0%');
    expect(formatSharePercent(1, 2000)).toBe('0.1%');
    expect(formatSharePercent(1, 2001)).toBe('<0.1%');
    expect(formatSharePercent(3, 0)).toBe('—');
  });

  it('站点访问概览缺失数据时显示占位符而不是样本不足', () => {
    const insights: SiteUsageInsights = {
      ...SITE_INSIGHTS,
      summary: {
        ...SITE_INSIGHTS.summary,
        visits: 12,
        bounceRate: null,
        averageDurationSeconds: null,
        pages: null,
        shortfalls: { pages: 3 },
      },
      vitals: {
        ...SITE_INSIGHTS.vitals,
        LCP: { samples: 7, p75: null },
      },
    };
    const html = renderToStaticMarkup(<SiteTrafficInsights insights={insights} />);
    expect(html).not.toContain('样本不足');
    expect(html).not.toContain('data-metric-shortfall');
    expect(html).toContain('—');
    const legacy = renderToStaticMarkup(
      <SiteTrafficInsights
        insights={{ ...insights, summary: { ...insights.summary, shortfalls: undefined } }}
      />,
    );
    expect(legacy).not.toContain('样本不足');
  });

  it('指标浮层按触发元素定位并在视口边缘内避让', () => {
    expect(placeMetricTooltip(
      { left: 100, top: 100, width: 80, height: 24 },
      { width: 200, height: 120 },
      { width: 800, height: 600 },
    )).toEqual({ left: 40, top: 132, placement: 'bottom' });
    expect(placeMetricTooltip(
      { left: 700, top: 100, width: 80, height: 24 },
      { width: 200, height: 120 },
      { width: 800, height: 600 },
    )).toEqual({ left: 592, top: 132, placement: 'bottom' });
    expect(placeMetricTooltip(
      { left: 100, top: 550, width: 80, height: 24 },
      { width: 200, height: 120 },
      { width: 800, height: 600 },
    )).toEqual({ left: 40, top: 422, placement: 'top' });
    expect(placeMetricTooltip(
      { left: 10, top: 10, width: 60, height: 24 },
      { width: 500, height: 400 },
      { width: 390, height: 300 },
    )).toEqual({ left: 8, top: 8, placement: 'bottom' });
  });
});

describe('看板悬浮目录', () => {
  it('按是否配置在线统计过滤目录项，并为在线模式提供二级详细导航', () => {
    expect(getDashboardTocItems(false).map(item => item.id)).toEqual([
      'developer-site-heading',
      'developer-community-heading',
    ]);
    const online = getDashboardTocItems(true);
    expect(online.filter(item => !item.parentId).map(item => item.id)).toEqual([
      'developer-overview-heading',
      'developer-site-heading',
      'product-analytics-heading',
      'developer-community-heading',
    ]);
    expect(online.filter(item => item.parentId).map(item => item.id)).toEqual(expect.arrayContaining([
      'site-trends', 'site-traffic', 'site-breakdowns', 'site-vitals',
      'product-overview', 'product-trend', 'product-acquisition', 'product-tasks',
      'product-reuse', 'product-retention', 'product-practice',
      'community-report', 'community-trends', 'community-milestones', 'community-accounts',
      'community-practice-retention', 'community-supply', 'community-supply-detail',
    ]));
  });

  it('按滚动位置高亮当前区块并在页面底部选中最后一项', () => {
    const entries = [
      { id: 'a', top: -200 },
      { id: 'b', top: 80 },
      { id: 'c', top: 500 },
    ];
    expect(resolveActiveTocItem([], 200, false)).toBeNull();
    expect(resolveActiveTocItem(entries, 200, false)).toBe('b');
    expect(resolveActiveTocItem(entries, 40, false)).toBe('a');
    expect(resolveActiveTocItem(entries, 200, true)).toBe('c');
  });

  it('目录默认展开，宽屏作为独立侧栏不遮挡主区域，窄屏内联折叠', () => {
    const html = renderToStaticMarkup(<DashboardApp onlineConfig={null} />);
    expect(html).toContain('comic-toc is-open');
    expect(html).toContain('aria-expanded="true"');
    const css = readFileSync(new URL('../dashboard/dashboard.css', import.meta.url), 'utf8');
    expect(css).toMatch(/@media \(min-width: 1080px\)\s*\{[\s\S]*?\.comic-dashboard\s*\{[^}]*display:\s*grid/);
    expect(css).toMatch(/@media \(min-width: 1080px\)\s*\{[\s\S]*?\.comic-toc\s*\{[^}]*position:\s*sticky/);
    expect(css).toMatch(/@media \(min-width: 1080px\)\s*\{[\s\S]*?\.comic-toc-toggle\s*\{[^}]*display:\s*none/);
    expect(css).toMatch(/@media \(min-width: 1080px\)\s*\{[\s\S]*?\.comic-toc-panel[\s\S]*?display:\s*block/);
    expect(css).not.toMatch(/\.comic-toc\s*\{[^}]*position:\s*fixed/);
  });
});


describe('运营统计第一批：增长、留存、练习与社区账号', () => {
  const opsBaseReport: ProductAnalyticsReport = {
    version: 1,
    startDate: '2026-12-01',
    endDate: '2026-12-20',
    generatedAt: '2026-12-23T05:40:00.000Z',
    hasFullWindow: true,
    hasPriorWindow: true,
    hasActivationWindow: true,
    hasRetentionWindow: true,
    active: { current: 40, previous: 30, returning: 10 },
    activation: { total: 20, completed: 10 },
    retention: { total: 20, completed: 5 },
    previous: null,
    retentionWeeks: [],
    firstTasks: [],
    acquisition: { source: [], entry: [], device: [] },
    tasks: [],
    taskDevices: {},
    reasons: {},
    durations: {},
    features: [],
  };
  const opsReport: ProductAnalyticsReport = {
    ...opsBaseReport,
    history: [
      { endDate: '2026-11-20', active: { current: 25, previous: 20, returning: 10 }, retention: { total: 25, completed: 10 }, activation: { total: 25, completed: 12 } },
      { endDate: '2026-12-18', active: { current: 40, previous: 30, returning: 15 }, retention: { total: 40, completed: 20 }, activation: { total: 40, completed: 25 } },
    ],
    growth: { current: 100, previous: 80, new: 30, retained: 50, resurrected: 20, churned: 30, quickRatio: 1.67 },
    activity: {
      sevenDays: { total: 40, buckets: [{ key: '1', total: 20 }, { key: '2', total: 20 }] },
      twentyEightDays: { total: 40, buckets: [{ key: '1to3', total: 20 }, { key: '4to7', total: 20 }] },
    },
    cohorts: [
      { key: '2026-12-01', total: 40, cells: [{ offset: 1, active: 20 }, { offset: 2, active: null }] },
      { key: '2026-11-24' },
    ],
    firstValue: {
      total: 40,
      buckets: [{ key: 'lt1h', total: 20 }, { key: '1to24h', total: 20 }],
    },
    firstSources: [{ key: 'search', total: 50, entered: 40, completed: 20 }],
    versions: [{ key: 'v0.51.5', total: 50, entered: 40, completed: 20 }],
    featureUsage: [{ key: 'transpose', total: 25 }, { key: 'loop' }],
    practice: {
      active: 30,
      sevenDays: { total: 30, buckets: [{ key: '1', total: 30 }] },
      twentyEightDays: { total: 30, buckets: [{ key: '1to3', total: 30 }] },
      streaks: { total: 30, buckets: [{ key: '2to3', total: 30 }] },
      minutes: { total: 30, buckets: [{ key: '5to15', total: 30 }] },
    },
  };

  const insights = normalizeCommunityPracticeInsights({
    version: 1,
    startDate: '2026-12-07',
    endDate: '2026-12-27',
    currentWeekStart: '2026-12-21',
    weeks: [
      { key: '2026-12-14', weekEnd: '2026-12-20', activeAccounts: 25, newAccounts: 5, returningAccounts: 20, practiceDays: 4, practiceCount: 30, durationSeconds: 3600 },
      { key: '2026-12-21', weekEnd: '2026-12-27', activeAccounts: 20, newAccounts: 0, returningAccounts: 20, practiceDays: 2, practiceCount: 24, durationSeconds: 2400 },
      { key: '2026-12-07', weekEnd: '2026-12-13' },
    ],
    cohorts: [
      { key: '2026-12-14', total: 25, cells: [{ offset: 1, active: 10 }] },
      { key: '2026-12-07' },
    ],
    activity: {
      sevenDays: { weekStart: '2026-12-14', total: 25, buckets: [{ key: '1', total: 25 }] },
      streaks: { total: 25, buckets: [{ key: '1', total: 25 }] },
    },
    supply: {
      weeks: [
        { key: '2026-12-14', weekEnd: '2026-12-20', newScores: 25, activeCreators: 25, newCreators: 25, practicedScores: 25, totalScores: 25 },
      ],
      creatorCohorts: [{ key: '2026-12-14', total: 25, cells: [{ offset: 1, active: null }] }],
    },
  });

  it('渲染增长账本、活跃分布、留存队列、首次价值、功能采用、练习深度与版本分布', () => {
    const html = renderToStaticMarkup(<ProductReport report={opsReport} />);
    expect(html).toContain('增长账本（近 7 日）');
    expect(html).toContain('Quick Ratio');
    expect(html).toContain('活跃天数分布');
    expect(html).toContain('练习深度');
    expect(html).toContain('首次价值时长');
    expect(html).toContain('留存队列');
    expect(html).toContain('新访客来源（首次触达）');
    expect(html).toContain('功能采用');
    expect(html).toContain('版本分布');
    expect(html).toContain('近 90 个已结算日趋势');
    expect(html).toContain('未到期');
    expect(html).toContain('5–15 分钟');
    const keys = [...html.matchAll(/data-metric-help="([^"]+)"/g)].map(match => match[1]!);
    for (const key of keys) expect(dashboardMetricInfo[key], key).toBeDefined();
  });

  it('来源、首次来源、版本与设备使用站点/产品并列表格，不再分两处重复展示', () => {
    const html = renderToStaticMarkup(
      <ProductReport report={opsReport} siteInsights={{ ...SITE_INSIGHTS, summary: { ...SITE_INSIGHTS.summary, devices: [{ key: 'desktop', total: 18 }, { key: 'tablet', total: 3 }] } }} />,
    );
    expect(html).toContain('站点访问（实时 7 日）');
    expect(html).toContain('产品到访（结算 7 日）');
    expect(html).toContain('data-echart=""');
    expect(html).toContain('平板');
    expect(html).toContain('data-metric-help="siteDimensionDevices"');
    expect(html).toContain('data-metric-help="productDimensionDevice"');
    expect(html).toContain('data-metric-help="siteDimensionSources"');
    expect(html).toContain('data-metric-help="siteDimensionFirstSources"');
    expect(html).toContain('data-metric-help="siteDimensionVersions"');
    expect(html.match(/<table aria-label="访问来源（每次访问）"/g)?.length).toBe(1);
    expect(html).toContain('核心任务覆盖');
    expect(html).toContain('辅助功能采用');
    expect(html).not.toContain('各周首次使用后的回用');
  });

  it('缺失字段显示占位符并兼容旧响应', () => {
    const hidden = renderToStaticMarkup(<ProductReport report={{
      ...opsReport,
      growth: null,
      activity: { sevenDays: null, twentyEightDays: null },
      firstValue: null,
      practice: { active: null, sevenDays: null, twentyEightDays: null, streaks: null, minutes: null },
      cohorts: [{ key: '2026-12-07' }],
      firstSources: null,
      versions: null,
    }} />);
    expect(hidden).not.toContain('样本不足');
    expect(hidden).toContain('—');
    const old = renderToStaticMarkup(<ProductReport report={opsBaseReport} />);
    expect(old).not.toContain('增长账本（近 7 日）');
  });

  it('展示社区账号周活跃、练习分布、留存队列与供给指标', () => {
    const html = renderToStaticMarkup(
      <DashboardApp initialState={{ ...POPULATED_STATE, communityInsights: insights }} onlineConfig={null} />,
    );
    expect(html).toContain('社区账号');
    expect(html).toContain('周活跃练习账号');
    expect(html).toContain('周新增练习账号');
    expect(html).toContain('社区供给');
    expect(html).toContain('创作者留存队列');
    const keys = [...html.matchAll(/data-metric-help="([^"]+)"/g)].map(match => match[1]!);
    for (const expected of [
      'communityWeeklyActive', 'communityTrendActive', 'communityActivityDays',
      'communityStreaks', 'communityCohorts', 'communitySupplyNewScores',
      'communityCreatorCohorts',
    ]) {
      expect(keys, expected).toContain(expected);
    }
  });

  it('新增指标对 1–19 小样本显示实际值，不显示样本不足', () => {
    const hiddenProduct = renderToStaticMarkup(<ProductReport report={{
      ...opsReport,
      growth: { ...opsReport.growth!, new: 3 },
      activity: {
        sevenDays: { total: 40, buckets: [{ key: '1', total: 3 }, { key: '2', total: 37 }] },
        twentyEightDays: opsReport.activity!.twentyEightDays,
      },
      cohorts: [{ key: '2026-12-14', total: 40, cells: [{ offset: 1, active: 3 }] }],
      firstSources: [{ key: 'share', total: 3, entered: 3, completed: 1 }],
      versions: [{ key: 'v0.51.5', total: 25, entered: 20, completed: 10 }],
      featureUsage: [{ key: 'transpose', total: 3 }, { key: 'loop', total: 25 }],
      practice: { ...opsReport.practice!, active: 3 },
    }} />);
    expect(hiddenProduct).not.toContain('样本不足');
    expect(hiddenProduct).toContain('Quick Ratio');
    expect(hiddenProduct).toContain('3');
    expect(hiddenProduct).toContain('外部分享');
    expect(hiddenProduct).toContain('7.5%');

    const hiddenCommunity = normalizeCommunityPracticeInsights({
      version: 1,
      startDate: '2026-12-07',
      endDate: '2026-12-27',
      currentWeekStart: '2026-12-21',
      weeks: [
        { key: '2026-12-21', weekEnd: '2026-12-27', activeAccounts: 3, newAccounts: 1, returningAccounts: 2, practiceDays: 1, practiceCount: 3, durationSeconds: 100 },
      ],
      cohorts: [{ key: '2026-12-14', total: 25, cells: [{ offset: 1, active: 3 }] }],
      activity: {
        sevenDays: { weekStart: '2026-12-14', total: 25, buckets: [{ key: '1', total: 3 }, { key: '2', total: 22 }] },
        streaks: { total: 25, buckets: [{ key: '1', total: 3 }, { key: '2to3', total: 22 }] },
      },
      supply: {
        weeks: [
          { key: '2026-12-21', weekEnd: '2026-12-27', newScores: 3, activeCreators: 4, newCreators: 1, practicedScores: 3, totalScores: 5 },
        ],
        creatorCohorts: [{ key: '2026-12-14', total: 25, cells: [{ offset: 1, active: 3 }] }],
      },
    });
    const html = renderToStaticMarkup(
      <DashboardApp initialState={{ ...POPULATED_STATE, communityInsights: hiddenCommunity }} onlineConfig={null} />,
    );
    expect(html).not.toContain('样本不足');
    expect(html).toContain('>3</dd>');
    expect(html).toContain('>4</dd>');
    expect(html).toContain('>5</dd>');
    expect(html).toContain('12.0%');
  });

  it('社区洞察结构非法时拒绝解析', () => {
    expect(() => normalizeCommunityPracticeInsights({ version: 2 })).toThrow(/version/);
    expect(() => normalizeCommunityPracticeInsights({ version: 1, startDate: 'x', endDate: 'y', currentWeekStart: 'z', weeks: [] })).toThrow(/activity/);
  });
});
