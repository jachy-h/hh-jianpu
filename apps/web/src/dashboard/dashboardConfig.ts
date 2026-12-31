/**
 * 开发者看板的固定文案与图表标签。
 *
 * 所有面向用户的固定文案集中在此，组件只负责读取与渲染。
 */

export const dashboardText = {
  title: '开发者看板',
  overviewHeading: '总览',
  overviewSubtitle: '跨数据域核心指标 · 各卡片标注数据源与窗口',
  overviewSiteUse: '站点累计使用（起播/保存）',
  overviewProductUse: '近 7 日有效使用',
  overviewCommunityUse: '本周活跃练习账号',
  kicker: 'Supabase 公开统计',
  subtitle: '站点使用与社区练习数据概览',
  onlineLoading: '加载中',
  onlineUnavailable: '未配置在线统计（缺少 VITE_SUPABASE_URL 或 VITE_SUPABASE_PUBLISHABLE_KEY）。',
  onlineReady: (time: string) => `更新于 ${time}（北京时间）`,
  onlineError: (message: string) => `读取失败：${message}。已保留当前视图，每 5 分钟自动重试。`,
  sectionLoading: '加载中',
  siteHeading: '站点使用',
  siteSource: '',
  siteEmptyTitle: '暂无站点使用数据',
  siteEmptyDescription: '页面打开时会自动读取公开站点使用历史。',
  communityHeading: '社区练习',
  communitySource: '',
  communityEmptyTitle: '暂无社区公开汇总',
  communityEmptyDescription: '页面打开时会自动读取公开社区练习记录。',
  milestoneHeading: '里程碑',
  milestoneEmpty: '暂无达成的里程碑。',
  milestoneRange: (start: string, end: string, achieved: string) => (
    `区间 ${start} 至 ${end} · 达成 ${achieved}`
  ),
  visitedBrowsers: '累计访客',
  usedBrowsers: '站点累计使用（起播/保存）',
  usedToday: '当日新增站点使用',
  usageRatio: '站点访问转使用率',
  browserDedupNote: '以上指标按浏览器去重，同一浏览器只计一次。',
  ratioHidden: '访客为 0，不显示转换率',
  historyEmpty: '',
  changeLine: (change: {
    readonly intervalStart: string;
    readonly intervalEnd: string;
    readonly intervalDays: number;
    readonly visitedBrowsers: number;
    readonly usedBrowsers: number;
  }) => `区间 ${change.intervalStart} 至 ${change.intervalEnd}（${change.intervalDays} 天）访客 +${change.visitedBrowsers} 个 · 有效使用 +${change.usedBrowsers} 个`,
  breakdown: '无法比较：',
  trendCumulativeTitle: '累计访客与有效使用',
  trendCumulativeHint: (days: number) => `近 ${days} 天每日快照`,
  trendCumulativeAriaLabel: (summary: string) => `站点使用累计趋势折线图：${summary}`,
  trendDailyTitle: '每日新增访客与有效使用',
  trendDailyHint: '近 14 天',
  trendDailyAriaLabel: (summary: string) => `每日新增访客与有效使用柱状图：${summary}`,
  legendVisited: '累计访客',
  legendUsed: '站点使用',
  dailyVisited: '新增访客',
  dailyUsed: '新增有效使用',
  tooltipVisited: (count: number) => `累计访客 ${count} 个`,
  tooltipUsed: (count: number) => `站点使用 ${count} 个`,
  tooltipRatio: (value: string) => `站点访问转使用率 ${value}`,
  tooltipDailyVisits: (count: number) => `新增访客 ${count} 个`,
  tooltipDailyUses: (count: number) => `新增有效使用 ${count} 个`,
  tooltipPractice: (count: number) => `练习 ${count} 遍`,
  tooltipRecordedDays: (days: number) => `有记录 ${days} 天`,
  tooltipMultiDays: (days: number) => `多人练习 ${days} 天`,
  tooltipParticipants: (count: number) => `${count} 人练习`,
  tooltipDuration: (value: string) => `已记录 ${value}`,
  tooltipDurationMissing: '时长未记录',
  chartNoData: '暂无足够数据绘图',
  trendPeak: (count: number) => `单期最高 ${count} 遍`,
  communityScope: (start: string, end: string, exportedAt: string) => (
    `${start} 至 ${end} · 导出 ${exportedAt}（北京时间）`
  ),
  reportWeek: '周报',
  reportMonth: '月报',
  reportTabsAriaLabel: '切换周报或月报',
  reportPrevious: '上一个周期',
  reportNext: '下一个周期',
  viewDaily: '查看每天',
  hideDaily: '收起每天',
  dailyHeading: '每日明细',
  dailyNoRecord: '暂无公开记录',
  durationMissing: '时长未记录',
  noCompletePeriod: '该范围内暂无完整周或月。',
  latestRecorded: '最近记录：',
  jumpLatest: '回看',
  trendWeek: '各周练习趋势与练习天数',
  trendMonth: '各月练习趋势与练习天数',
  trendEmpty: '暂无完整周期趋势。',
  trendAriaLabel: '社区练习遍数与练习天数双轴折线图',
  trendPracticeLegend: '练习遍数',
  trendPracticeAxis: '遍',
  trendDaysAxis: '天',
  trendBarAriaLabel: (range: string, days: number, count: number) => `${range}：${days} 天有记录，共 ${count} 遍`,
  trendValue: (count: number) => `${count} 遍`,
  trendCaption: (count: number) => `近 ${count} 个周期`,
  trendDaysTitle: '各周期练习天数',
  trendDaysAriaLabel: '社区有记录天数与多人练习天数条形图',
  trendDaysBarAriaLabel: (range: string, days: number, multiDays: number) => (
    `${range}：有记录 ${days} 天，其中多人练习 ${multiDays} 天`
  ),
  trendDaysValue: (days: number) => `${days} 天`,
  legendRecordedDays: '有记录天数',
  legendMultiDays: '多人练习天数',
  reportDailyTitle: '每日练习遍数',
  reportDailyAriaLabel: (range: string) => `${range}每日练习遍数柱状图`,
  reportDailyBarAriaLabel: (date: string, count: number) => `${date}：${count} 遍`,
  stretchDaily: '每日账号数只按日展示，不代表周去重人数。',
  tocAriaLabel: '看板目录',
  tocTitle: '目录',
  tocToggle: '目录',
} as const;

export interface DashboardTocItem {
  readonly id: string;
  readonly label: string;
  readonly requiresOnlineConfig?: boolean;
  /** 一级区域标题或二级锚点。 */
  readonly level?: 1 | 2;
  /** 二级锚点所属一级区域 id。 */
  readonly parentId?: string;
}

export const dashboardTocItems: readonly DashboardTocItem[] = [
  { id: 'developer-overview-heading', label: '总览', level: 1, requiresOnlineConfig: true },
  { id: 'developer-site-heading', label: '站点使用', level: 1 },
  { id: 'site-trends', label: '累计与每日趋势', level: 2, parentId: 'developer-site-heading', requiresOnlineConfig: true },
  { id: 'site-traffic', label: '近 7 日访问概览', level: 2, parentId: 'developer-site-heading', requiresOnlineConfig: true },
  { id: 'site-breakdowns', label: '更多访问构成', level: 2, parentId: 'developer-site-heading', requiresOnlineConfig: true },
  { id: 'site-vitals', label: 'Web Vitals', level: 2, parentId: 'developer-site-heading', requiresOnlineConfig: true },
  { id: 'product-analytics-heading', label: '产品使用', level: 1, requiresOnlineConfig: true },
  { id: 'product-overview', label: '概览指标', level: 2, parentId: 'product-analytics-heading', requiresOnlineConfig: true },
  { id: 'product-trend', label: '90 天趋势', level: 2, parentId: 'product-analytics-heading', requiresOnlineConfig: true },
  { id: 'product-acquisition', label: '到访与承接', level: 2, parentId: 'product-analytics-heading', requiresOnlineConfig: true },
  { id: 'product-tasks', label: '任务漏斗', level: 2, parentId: 'product-analytics-heading', requiresOnlineConfig: true },
  { id: 'product-reuse', label: '核心任务覆盖与辅助功能', level: 2, parentId: 'product-analytics-heading', requiresOnlineConfig: true },
  { id: 'product-retention', label: '增长与留存', level: 2, parentId: 'product-analytics-heading', requiresOnlineConfig: true },
  { id: 'product-practice', label: '练习（本地浏览器）', level: 2, parentId: 'product-analytics-heading', requiresOnlineConfig: true },
  { id: 'developer-community-heading', label: '社区练习', level: 1 },
  { id: 'community-report', label: '周期报告', level: 2, parentId: 'developer-community-heading', requiresOnlineConfig: true },
  { id: 'community-trends', label: '练习趋势', level: 2, parentId: 'developer-community-heading', requiresOnlineConfig: true },
  { id: 'community-milestones', label: '里程碑', level: 2, parentId: 'developer-community-heading', requiresOnlineConfig: true },
  { id: 'community-accounts', label: '社区账号', level: 2, parentId: 'developer-community-heading', requiresOnlineConfig: true },
  { id: 'community-practice-retention', label: '练习分布与留存', level: 2, parentId: 'developer-community-heading', requiresOnlineConfig: true },
  { id: 'community-supply', label: '社区供给', level: 2, parentId: 'developer-community-heading', requiresOnlineConfig: true },
  { id: 'community-supply-detail', label: '供给趋势与创作者留存', level: 2, parentId: 'developer-community-heading', requiresOnlineConfig: true },
];

export function getDashboardTocItems(hasOnlineConfig: boolean): readonly DashboardTocItem[] {
  return hasOnlineConfig
    ? dashboardTocItems
    : dashboardTocItems.filter(item => !item.requiresOnlineConfig);
}
