/**
 * 开发者看板的固定文案与图表标签。
 *
 * 所有面向用户的固定文案集中在此，组件只负责读取与渲染。
 */

export const dashboardText = {
  title: '开发者看板',
  kicker: 'Supabase 公开统计',
  subtitle: '站点使用与社区练习数据概览',
  onlineLoading: '正在读取 Supabase 公开统计数据…',
  onlineUnavailable: '未配置在线统计（缺少 VITE_SUPABASE_URL 或 VITE_SUPABASE_PUBLISHABLE_KEY）。',
  onlineReady: (time: string) => `更新于 ${time}（北京时间）`,
  onlineError: (message: string) => `读取失败：${message}。已保留当前视图，可重新打开页面重试。`,
  cutoffInline: (site: string | null, community: string | null) => (
    `截止：站点 ${site ?? '—'} · 社区 ${community ?? '—'}`
  ),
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
  visitedBrowsers: '累计访问人数',
  usedBrowsers: '累计使用人数',
  usedToday: '当天首次使用人数',
  usageRatio: '累计使用占比',
  ratioHidden: '访问人数为 0，不显示占比',
  siteScope: (asOf: string, enabled: string | null) => (
    `截至 ${asOf}（北京时间） · ${enabled ? `统计起点 ${enabled}` : '统计起点未记录'}`
  ),
  historyEmpty: '',
  changeLine: (change: {
    readonly intervalStart: string;
    readonly intervalEnd: string;
    readonly intervalDays: number;
    readonly visitedBrowsers: number;
    readonly usedBrowsers: number;
  }) => `区间 ${change.intervalStart} 至 ${change.intervalEnd}（${change.intervalDays} 天）访问 +${change.visitedBrowsers} 人 · 使用 +${change.usedBrowsers} 人`,
  breakdown: '无法比较：',
  trendCumulativeTitle: '累计访问与使用',
  trendCumulativeHint: (days: number) => `近 ${days} 天每日快照`,
  trendCumulativeAriaLabel: (summary: string) => `站点使用累计趋势折线图：${summary}`,
  trendDailyTitle: '每日新增访问与使用',
  trendDailyHint: '近 14 天',
  trendDailyAriaLabel: (summary: string) => `每日新增访问与使用柱状图：${summary}`,
  trendRatioTitle: '累计使用占比趋势',
  trendRatioHint: (days: number) => `近 ${days} 天`,
  trendRatioAriaLabel: (summary: string) => `累计使用占比趋势折线图：${summary}`,
  legendVisited: '累计访问',
  legendUsed: '累计使用',
  legendRatio: '使用占比',
  dailyVisited: '新增访问',
  dailyUsed: '新增使用',
  tooltipVisited: (count: number) => `累计访问 ${count} 人`,
  tooltipUsed: (count: number) => `累计使用 ${count} 人`,
  tooltipRatio: (value: string) => `累计使用占比 ${value}`,
  tooltipDailyVisits: (count: number) => `新增访问 ${count} 人`,
  tooltipDailyUses: (count: number) => `新增使用 ${count} 人`,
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
  trendWeek: '各周练习趋势',
  trendMonth: '各月练习趋势',
  trendEmpty: '暂无完整周期趋势。',
  trendAriaLabel: '社区练习遍数趋势条形图',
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
} as const;
