/**
 * 开发者看板指标的口径说明。
 *
 * 每个指标只写明简短的「解释」和「计算方式」，组件按 key 读取。
 */

export interface DashboardMetricInfo {
  readonly label: string;
  readonly explanation: string;
  readonly calculation: string;
}

function metric(
  label: string,
  explanation: string,
  calculation: string,
): DashboardMetricInfo {
  return { label, explanation, calculation };
}

export const dashboardMetricInfo: Readonly<Record<string, DashboardMetricInfo>> = {
  // ===== 产品使用：概览 =====
  productActive: metric(
    '近 7 日有效使用访客',
    '近 7 日有过有效使用的浏览器数。',
    '7 个自然日内播放/保存成功、识谱应用或非打印导出至少一次的浏览器去重数；满 7 天后按结算快照统计，未满 7 天时显示最近 7 个自然日（含今天）的早期初步值并标注。',
  ),
  productRetentionRate: metric(
    '留存率',
    '近 7 日有效访客中的回访占比。',
    '回访访客 ÷ 近 7 日有效使用访客；分母为 0 显示「—」。',
  ),
  productActivation: metric(
    '7 日首次使用率',
    '首次出现后 7 天内开始有效使用的比例。',
    '满 7 天后按截止日前 12–6 天首次出现的队列统计 7 天内有效使用人数 ÷ 队列人数；未满 7 天时显示已观测浏览器的早期初步值；0 样本显示「—」，1–19 显示样本不足。',
  ),
  productRetention: metric(
    '次周留存率',
    '首次使用后第 7–13 天再次有效使用的比例。',
    '首次使用于截止日前 19–13 天的队列中，第 7–13 天再次使用人数 ÷ 队列人数；队列为 0 显示「—」，1–19 显示样本不足。',
  ),
  productReturning: metric(
    '回访访客',
    '近 7 日有效访客中此前已使用过的浏览器数。',
    '近 7 日有效使用且首次使用早于窗口起点的去重浏览器数。',
  ),

  // ===== 产品使用：来源统计 =====
  productSourceSummary: metric(
    '来源统计',
    '近 7 日各来源渠道的访问占比。',
    '按来源分组统计访问次数；占比 = 该来源访问数 ÷ 来源合计。',
  ),
  productSourceSearch: metric(
    '搜索',
    '从搜索引擎进入的访问。',
    '来源为 search 的访问次数；占比 = 本次数 ÷ 来源合计。',
  ),
  productSourceShare: metric(
    '外部分享',
    '从站外分享链接进入的访问。',
    '来源为 share 的访问次数；占比 = 本次数 ÷ 来源合计。',
  ),
  productSourceExternal: metric(
    '其他外部来源',
    '其他外部引荐的访问。',
    '来源为 external 的访问次数；占比 = 本次数 ÷ 来源合计。',
  ),
  productSourceDirect: metric(
    '直接或未知',
    '直接打开或来源无法归类的访问。',
    '来源为 direct 的访问次数；占比 = 本次数 ÷ 来源合计。',
  ),

  // ===== 产品使用：到访与承接 =====
  productDimensionSource: metric(
    '来源',
    '按来源查看访问是否进入工具并完成使用。',
    '样本数=访问数；进入工具=入口为编辑器/曲谱页或有工具事件；完成=进入且同次访问有效使用（任一行 1–19 隐藏）。',
  ),
  productDimensionEntry: metric(
    '入口',
    '按首次落地页面查看承接情况。',
    '样本数=访问数；入口为编辑器/曲谱页或同次访问有工具事件算进入工具；进入且同次访问有效使用算完成（1–19 隐藏）。',
  ),
  productDimensionDevice: metric(
    '设备',
    '按设备类型统计访问或任务。',
    '按访问设备或任务所在访问设备分组计数（任一行 1–19 隐藏）。',
  ),
  productTableTotal: metric(
    '样本数',
    '该行总量。',
    '到访表为访问次数，任务表为任务尝试次数。',
  ),
  productTableEntered: metric(
    '进入工具',
    '进入工具的次数。',
    '入口为编辑器/曲谱页或有工具事件的访问次数。',
  ),
  productTableCompleted: metric(
    '完成',
    '成功完成使用或任务的次数。',
    '到访表：进入工具且同次访问有效使用的访问数；任务表：成功终态尝试数。',
  ),

  // ===== 产品使用：任务漏斗 =====
  productTaskPlay: metric(
    '试听',
    '试听任务成功率。',
    '30 分钟内首个成功/失败/取消为终态；成功 ÷ 尝试数（少于 20 隐藏）。',
  ),
  productTaskSave: metric(
    '写谱保存',
    '写谱保存任务成功率。',
    '30 分钟内首个成功/失败/取消为终态；成功 ÷ 尝试数（少于 20 隐藏）。',
  ),
  productTaskRecognition: metric(
    '图片识谱',
    '图片识谱任务成功率。',
    '30 分钟内首个终态；成功 ÷ 尝试数，结果导入另计（少于 20 隐藏）。',
  ),
  productTaskExport: metric(
    '导出',
    '导出任务成功率。',
    '30 分钟内首个终态；成功 ÷ 尝试数，打印成功也算成功并另列（少于 20 隐藏）。',
  ),
  productTaskFailed: metric(
    '失败',
    '失败结束的任务次数。',
    '30 分钟内首个终态为失败的次数。',
  ),
  productTaskCancelled: metric(
    '取消',
    '取消结束的任务次数。',
    '30 分钟内首个终态为取消的次数。',
  ),
  productTaskMissing: metric(
    '未收到结果',
    '开始后 30 分钟内没有结果的次数。',
    '30 分钟内无终态的任务尝试数。',
  ),
  productTaskApplied: metric(
    '已导入',
    '识谱后被导入的次数。',
    '识谱终态后 30 分钟内出现 applied 的次数。',
  ),
  productTaskPrintOpened: metric(
    '打开打印',
    '导出时打开打印的次数。',
    '导出成功且格式为 print 的次数。',
  ),
  productDimensionFailure: metric(
    '失败类别',
    '失败原因分布。',
    '失败尝试按原因分组计数（任一行 1–19 隐藏）。',
  ),
  productDimensionDuration: metric(
    '出稿耗时',
    '识谱成功耗时分布。',
    '成功的识谱尝试按耗时档位和 warm/cold 缓存分组（1–19 隐藏）。',
  ),

  // ===== 产品使用：功能、首次任务与回用 =====
  productFeatures: metric(
    '功能使用',
    '各功能的使用人数。',
    '近 7 日各功能有效使用的去重浏览器数（少于 20 隐藏）。',
  ),
  productFeatureCoverage: metric(
    '使用占比',
    '该功能使用人数占有效访客的比例。',
    '功能去重浏览器数 ÷ 近 7 日有效使用访客。',
  ),
  productFirstTask: metric(
    '首次完成的任务',
    '首次有效使用发生在哪个功能。',
    '截止日前 12–6 天首次出现且 7 天内有效使用的浏览器，按首个功能分组（1–19 隐藏）。',
  ),
  productRetentionWeeks: metric(
    '各周首次使用后的回用',
    '各周首次使用者在第 7–13 天的回用。',
    '按首次使用周分组，第 7–13 天再次使用人数 ÷ 该周首次使用人数（少于 20 隐藏数值）。',
  ),

  // ===== 站点使用：累计指标 =====
  siteVisited: metric(
    '累计访客',
    '累计访问过的浏览器数。',
    '首次访问日期 ≤ 快照日的浏览器去重数。',
  ),
  siteUsed: metric(
    '有效使用访客',
    '累计有效使用过的浏览器数。',
    '首次有效使用 ≤ 快照日的浏览器去重数；有效使用=主动成功播放或手动保存。',
  ),
  siteUsedToday: metric(
    '当日新增有效使用访客',
    '当天首次有效使用的浏览器数。',
    '首次有效使用日期等于当日的浏览器数。',
  ),
  siteUsageRatio: metric(
    '访问转使用率',
    '累计访客中产生有效使用的比例。',
    '有效使用访客 ÷ 累计访客；访客为 0 时隐藏。',
  ),
  siteTrendCumulative: metric(
    '累计访客与有效使用',
    '累计访客与有效使用走势。',
    '每日快照的累计去重浏览器数。',
  ),
  siteTrendDaily: metric(
    '每日新增访客与有效使用',
    '每日新增访客与有效使用。',
    '当日累计 − 上一快照累计；首日取累计值。',
  ),
  siteDailyVisited: metric(
    '新增访客',
    '每日新增访问浏览器数。',
    '当日累计访客 − 上一快照累计访客。',
  ),
  siteDailyUsed: metric(
    '新增有效使用',
    '每日新增有效使用浏览器数。',
    '当日累计有效使用 − 上一快照累计有效使用。',
  ),

  // ===== 站点使用：近 7 日访问概览 =====
  sitePageviews: metric(
    '浏览量',
    '页面被浏览的次数。',
    '近 7 日 pageview 事件总数。',
  ),
  siteVisits: metric(
    '访问次数',
    '连续访问会话次数。',
    '近 7 日访问事件数；同浏览器 30 分钟内活动算同一访问。',
  ),
  siteVisitors: metric(
    '访客',
    '访问过的浏览器去重数。',
    '近 7 日访问事件按浏览器去重计数。',
  ),
  siteBounceRate: metric(
    '跳出率',
    '只看 1 页就结束的访问占比。',
    '仅 1 次页面浏览的访问数 ÷ 访问次数（少于 20 显示样本不足）。',
  ),
  siteAverageDuration: metric(
    '平均停留时长',
    '每次访问的平均活跃时长。',
    '每次访问首末事件时间差之和 ÷ 访问次数（少于 20 显示样本不足）。',
  ),
  siteTrend: metric(
    '浏览与访问趋势',
    '近 7 日浏览与访问走势。',
    '按自然日汇总浏览量与访问次数。',
  ),
  siteDimensionPages: metric(
    '页面浏览',
    '各页面类别的浏览次数与占比。',
    '近 7 日 pageview 按页面类别计数；占比分母为总浏览量。',
  ),
  siteDimensionSources: metric(
    '来源',
    '各来源渠道的访问次数与占比。',
    '近 7 日访问按来源分组计数；占比分母为总访问次数。',
  ),
  siteDimensionUtmSources: metric(
    'UTM 来源',
    '各 utm_source 的访问次数与占比。',
    '近 7 日带该参数的访问按值计数；占比分母为总访问次数。',
  ),
  siteDimensionUtmMediums: metric(
    'UTM 媒介',
    '各 utm_medium 的访问次数与占比。',
    '近 7 日带该参数的访问按值计数；占比分母为总访问次数。',
  ),
  siteDimensionUtmCampaigns: metric(
    'UTM 活动',
    '各 utm_campaign 的访问次数与占比。',
    '近 7 日带该参数的访问按值计数；占比分母为总访问次数。',
  ),
  siteDimensionDevices: metric(
    '设备',
    '各设备类型的访问次数与占比。',
    '近 7 日访问按设备类型计数；占比分母为总访问次数。',
  ),
  siteDimensionBrowsers: metric(
    '浏览器',
    '各浏览器家族的访问次数与占比。',
    '近 7 日访问按浏览器家族计数；占比分母为总访问次数。',
  ),
  siteDimensionOs: metric(
    '操作系统',
    '各操作系统的访问次数与占比。',
    '近 7 日访问按操作系统计数；占比分母为总访问次数。',
  ),
  siteDimensionScreens: metric(
    '屏幕宽度',
    '各屏幕宽度分档的访问次数与占比。',
    '近 7 日访问按宽度分档计数；占比分母为总访问次数。',
  ),
  siteDimensionLanguages: metric(
    '语言',
    '各语言类别的访问次数与占比。',
    '近 7 日访问按语言类别计数；占比分母为总访问次数。',
  ),
  siteVitals: metric(
    'Web Vitals',
    '性能指标 p75：约 75% 样本不超过该值。',
    '近 7 日样本取 p75；少于 20 隐藏。',
  ),
  siteVitalLCP: metric(
    'LCP',
    '最大内容绘制耗时，越小越好。',
    '近 7 日 LCP 样本的 p75（毫秒，少于 20 隐藏）。',
  ),
  siteVitalINP: metric(
    'INP',
    '交互响应延迟，越小越好。',
    '近 7 日 INP 样本的 p75（毫秒，少于 20 隐藏）。',
  ),
  siteVitalCLS: metric(
    'CLS',
    '布局偏移分数，越小越好。',
    '近 7 日 CLS 样本的 p75（无量纲，少于 20 隐藏）。',
  ),
  siteVitalFCP: metric(
    'FCP',
    '首次内容绘制耗时，越小越好。',
    '近 7 日 FCP 样本的 p75（毫秒，少于 20 隐藏）。',
  ),
  siteVitalTTFB: metric(
    'TTFB',
    '首字节响应耗时，越小越好。',
    '近 7 日 TTFB 样本的 p75（毫秒，少于 20 隐藏）。',
  ),

  // ===== 社区练习 =====
  communityPracticeCount: metric(
    '练习遍数',
    '公开练习遍数；播放开始计一遍。',
    '周期内各日练习遍数之和。',
  ),
  communityRecordedDays: metric(
    '有记录天数',
    '有公开练习记录的天数。',
    '周期内有练习记录的日期数。',
  ),
  communityMultiDays: metric(
    '多人练习天数',
    '至少 2 个账号练习的天数。',
    '周期内每日去重账号数 ≥ 2 的日期数。',
  ),
  communityParticipants: metric(
    '参与账号数',
    '当天练习的账号去重数。',
    '当日去重账号数。',
  ),
  communityDuration: metric(
    '已记录时长',
    '已记录的练习时长之和。',
    '各日记录时长相加；缺失不计。',
  ),
  communityTrendPractice: metric(
    '各周期练习遍数趋势',
    '各周/月练习遍数趋势。',
    '最近最多 12 个周期（月报含当前截止月）的练习遍数之和。',
  ),
  communityTrendDays: metric(
    '各周期练习天数',
    '各周/月有记录与多人练习天数。',
    '最近最多 12 个周期内有记录天数及 ≥2 账号天数。',
  ),
  communityMilestones: metric(
    '里程碑',
    '已达成的练习里程碑。',
    '连续多人周达 2/4/8/12 周，或整月遍数达 10/50/100/500、天数达 4/8/16/24。',
  ),
  communityMilestoneMultiWeek: metric(
    '连续多人练习周',
    '连续每周都有多人练习的周数。',
    '连续满足「每周至少一天 ≥2 账号练习」的完整周数。',
  ),
  communityMilestoneMonthPractice: metric(
    '月度练习遍数里程碑',
    '整月练习遍数达标。',
    '月份练习遍数达 10/50/100/500。',
  ),
  communityMilestoneMonthDays: metric(
    '月度练习天数里程碑',
    '整月练习天数达标。',
    '月份有练习天数达 4/8/16/24。',
  ),
};

export function getDashboardMetricInfo(key: string): DashboardMetricInfo | undefined {
  return dashboardMetricInfo[key];
}
