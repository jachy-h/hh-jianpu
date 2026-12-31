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
    '近 7 日有过有效使用的浏览器数；产品口径含识谱导入与导出，与站点累计使用（起播/保存）口径不同。',
    '7 个自然日内播放/保存成功、识谱应用或非打印导出至少一次的浏览器去重数；按结算快照统计，与站点实时数据的截止日可能不同；未满 7 天时显示最近 7 个自然日（含今天）的早期初步值并标注。',
  ),
  productRetentionRate: metric(
    '留存率',
    '近 7 日有效访客中的回访占比。',
    '回访访客 ÷ 近 7 日有效使用访客；分母为 0 显示「—」。',
  ),
  productActivation: metric(
    '7 日首次使用率',
    '首次出现后 7 天内开始有效使用的比例。',
    '满 7 天后按截止日前 12–6 天首次出现的队列统计 7 天内有效使用人数 ÷ 队列人数；未满 7 天时显示已观测浏览器的早期初步值；0 样本显示「—」。',
  ),
  productRetention: metric(
    '次周留存率',
    '按首次有效使用自然周分组，后续第 1 个自然周再次有效使用的比例（取最新已成熟队列 W1）。',
    '首次有效使用自然周为队列周，W1 为该周次日起的下一个自然周内再次有效使用人数 ÷ 队列人数；与留存队列 W1 同一口径。',
  ),
  productReturning: metric(
    '回访访客',
    '近 7 日有效访客中此前已使用过的浏览器数。',
    '近 7 日有效使用且首次使用早于窗口起点的去重浏览器数。',
  ),

  // ===== 产品使用：来源统计 =====
  productSourceSummary: metric(
    '访问来源（每次访问）',
    '近 7 日各来源渠道的访问占比。',
    '按每次访问来源分组统计访问次数；占比 = 该来源访问数 ÷ 来源合计。',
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
    '到访次数=访问次数；进入工具=入口为编辑器/曲谱页或有工具事件；完成使用=进入且同次访问有效使用。',
  ),
  productDimensionEntry: metric(
    '产品入口类别',
    '按产品统计记录的首次落地页面类别查看承接情况（首页 / 编辑器 / 曲谱直达 / 内容页）。',
    '到访次数=访问次数；入口为编辑器/曲谱页或同次访问有工具事件算进入工具；进入且同次访问有效使用算完成使用。',
  ),
  productDimensionDevice: metric(
    '设备',
    '站点访问与产品承接共用的设备维度，分类为移动端 / 桌面端 / 平板。',
    '按共享 UA 分类统计站点访问与产品到访、进入工具、完成；站点列为实时近 7 日，产品列为结算 7 日窗口。',
  ),
  productTableTotal: metric(
    '到访次数 / 样本数',
    '该行总量。',
    '到访表为访问次数，任务表为任务尝试次数。',
  ),
  productTableEntered: metric(
    '进入工具',
    '进入工具的次数。',
    '入口为编辑器/曲谱页或有工具事件的访问次数。',
  ),
  productTableCompleted: metric(
    '完成使用 / 完成',
    '成功完成使用或任务的次数。',
    '到访表：进入工具且同次访问有效使用的访问数；任务表：成功终态尝试数。',
  ),

  // ===== 产品使用：任务漏斗 =====
  productTaskPlay: metric(
    '试听',
    '试听任务成功率。',
    '30 分钟内首个成功/失败/取消为终态；成功 ÷ 尝试数。',
  ),
  productTaskSave: metric(
    '写谱保存',
    '写谱保存任务成功率。',
    '30 分钟内首个成功/失败/取消为终态；成功 ÷ 尝试数。',
  ),
  productTaskRecognition: metric(
    '图片识谱',
    '图片识谱任务成功率。',
    '30 分钟内首个终态；成功 ÷ 尝试数，结果导入另计。',
  ),
  productTaskExport: metric(
    '导出',
    '导出任务成功率。',
    '30 分钟内首个终态；成功 ÷ 尝试数，打印成功也算成功并另列。',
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
    '失败尝试按原因分组计数。',
  ),
  productDimensionDuration: metric(
    '出稿耗时',
    '识谱成功耗时分布。',
    '成功的识谱尝试按耗时档位和 warm/cold 缓存分组。',
  ),

  // ===== 产品使用：功能、首次任务与回用 =====
  productFeatures: metric(
    '功能使用',
    '各功能的使用人数。',
    '近 7 日有效使用访客中使用该功能的去重浏览器数。',
  ),
  productFeatureCoverage: metric(
    '使用占比',
    '该功能使用人数占有效访客的比例。',
    '功能去重浏览器数 ÷ 近 7 日有效使用访客。',
  ),
  productFirstTask: metric(
    '首次完成的任务',
    '首次有效使用发生在哪个功能。',
    '截止日前 12–6 天首次出现且 7 天内有效使用的浏览器，按首个功能分组。',
  ),
  productRetentionWeeks: metric(
    '各周首次使用后的回用',
    '各周首次使用者在第 7–13 天的回用。',
    '按首次使用周分组，第 7–13 天再次使用人数 ÷ 该周首次使用人数。',
  ),

  // ===== 站点使用：累计指标 =====
  siteVisited: metric(
    '累计访客',
    '累计访问过的浏览器数。',
    '首次访问日期 ≤ 快照日的浏览器去重数。',
  ),
  siteUsed: metric(
    '站点累计使用（起播/保存）',
    '累计成功起播或手动保存过的浏览器数；站点口径不含识谱导入与导出。',
    '首次有效使用（主动成功播放或手动保存）≤ 快照日的浏览器去重数。',
  ),
  siteUsedToday: metric(
    '当日新增站点使用',
    '当天首次成功起播或手动保存的浏览器数。',
    '首次有效使用日期等于当日的浏览器数。',
  ),
  siteUsageRatio: metric(
    '站点访问转使用率',
    '累计访客中成功起播或保存过的比例。',
    '站点累计使用访客 ÷ 累计访客；访客为 0 时显示「—」。不含识谱导入与导出。',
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
    '仅 1 次页面浏览的访问数 ÷ 访问次数。',
  ),
  siteAverageDuration: metric(
    '平均停留时长',
    '每次访问的平均活跃时长。',
    '每次访问首末事件时间差之和 ÷ 访问次数。',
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
    '访问来源（每次访问）',
    '每次访问按落地时来源归类的访问次数与占比。',
    '近 7 日访问按本次访问来源分组计数；占比分母为总访问次数。',
  ),
  siteDimensionFirstSources: metric(
    '新访客来源（首次）',
    '按浏览器首次触达来源归类的访问次数与占比。',
    '近 7 日访问按首次来源分组计数（旧记录归入未记录）；占比分母为总访问次数。',
  ),
  siteDimensionVersions: metric(
    '站点版本',
    '各站点版本的访问次数与占比。',
    '近 7 日访问按站点版本分组计数（旧记录归入未记录）；占比分母为总访问次数。',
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
    '近 7 日样本取 p75。',
  ),
  siteVitalLCP: metric(
    'LCP',
    '最大内容绘制耗时，越小越好。',
    '近 7 日 LCP 样本的 p75。',
  ),
  siteVitalINP: metric(
    'INP',
    '交互响应延迟，越小越好。',
    '近 7 日 INP 样本的 p75。',
  ),
  siteVitalCLS: metric(
    'CLS',
    '布局偏移分数，越小越好。',
    '近 7 日 CLS 样本的 p75。',
  ),
  siteVitalFCP: metric(
    'FCP',
    '首次内容绘制耗时，越小越好。',
    '近 7 日 FCP 样本的 p75。',
  ),
  siteVitalTTFB: metric(
    'TTFB',
    '首字节响应耗时，越小越好。',
    '近 7 日 TTFB 样本的 p75。',
  ),

  // ===== 产品使用：运营洞察（第一批） =====
  productTrend: metric(
    '近 90 个已结算日趋势',
    '产品关键指标的滚动 7 日快照走势。',
    '取最近 90 个结算日的每日快照，图中每 7 个点取一个；展示有效使用、回访、留存率与首次使用率。',
  ),
  productGrowthNew: metric(
    '新增',
    '当前周期首次有效使用的浏览器数。',
    '当前 7 日窗口有效使用且首次有效使用落在当前窗口的浏览器去重数。',
  ),
  productGrowthRetained: metric(
    '留存',
    '上一周期与当前周期都有效使用的浏览器数。',
    '当前与上一 7 日窗口均有有效使用的浏览器交集。',
  ),
  productGrowthResurrected: metric(
    '复活',
    '更早用过、上一周期不活跃、当前周期回来的浏览器数。',
    '当前周期有效使用、上一周期未使用且首次有效使用早于当前周期的浏览器数。',
  ),
  productGrowthChurned: metric(
    '流失',
    '上一周期有效使用、当前周期未有效使用的浏览器数。',
    '上一 7 日窗口有效使用但当前 7 日窗口无有效使用的浏览器数。',
  ),
  productGrowthQuickRatio: metric(
    'Quick Ratio',
    '新增与复活合计相对于流失的倍数。',
    '（新增 + 复活）÷ 流失；流失为 0 时显示「—」。',
  ),
  productActivitySeven: metric(
    '近 7 日活跃天数',
    '近 7 日有效使用天数在浏览器间的分布。',
    '按浏览器统计近 7 日有效使用天数（1–7 天）并分档计数。',
  ),
  productActivityTwentyEight: metric(
    '近 28 日活跃天数',
    '近 28 日有效使用天数在浏览器间的分布。',
    '按浏览器统计近 28 日有效使用天数，按 1–3 / 4–7 / 8–14 / 15–21 / 22–28 天分档计数。',
  ),
  productCohorts: metric(
    '留存队列',
    '按首次有效使用所在自然周分组，观察后续各自然周回访。',
    '首次有效使用自然周为队列周，展示后续第 1–8 个自然周内再次有效使用的浏览器数；次周留存率取最新成熟队列 W1。',
  ),
  productFirstValue: metric(
    '首次价值时长',
    '首次观测到首次有效使用的时间分布。',
    '取首次观测在截止日前 12–6 天的浏览器，按首次有效使用距首次观测的时长分为 <1 小时 / 1–24 小时 / 1–7 天 / ≥7 天 / 未转化。',
  ),
  productDimensionFirstSource: metric(
    '首次触达来源',
    '按浏览器首次触达来源查看到访承接（产品结算窗口）。',
    '按 visit 的 first_source 分组（旧记录归入未知）；样本数=访问数，进入工具与完成口径同到访漏斗；与站点统计的实时窗口不直接可比。',
  ),
  productFeatureUsage: metric(
    '辅助功能采用',
    '移调、循环、变速等辅助功能的使用人数与覆盖率。',
    '近 7 日有效使用访客中使用该辅助功能的去重浏览器数 ÷ 近 7 日有效使用访客。',
  ),
  productPracticeActive: metric(
    '近 7 日练习浏览器',
    '近 7 日有练习摘要的浏览器数。',
    '近 7 日存在 practice 每日摘要事件的浏览器去重数。',
  ),
  productPracticeDays: metric(
    '练习天数',
    '近 7 日或近 28 日有练习摘要的天数分布。',
    '按浏览器统计 practice 事件覆盖的本地自然日天数，再按分档计数。',
  ),
  productPracticeStreaks: metric(
    '最长连续练习',
    '近 28 天每个练习浏览器的最长连续练习天数分布。',
    '在近 28 天内按本地自然日计算最长连续练习天数，按 1 / 2–3 / 4–6 / 7–13 / 14+ 天分档。',
  ),
  productPracticeMinutes: metric(
    '练习时长',
    '近 7 日练习摘要时长档的分布。',
    '按 practice 摘要事件的每日总时长分档计数（<5 / 5–15 / 15–30 / 30–60 / ≥60 分钟）。',
  ),
  productDimensionVersion: metric(
    '版本',
    '按站点版本查看产品结算窗口内的访问承接。',
    '近 7 日产品结算窗口访问按 version 分组统计样本数、进入工具与完成；与站点统计近 7 日实时窗口不直接可比。',
  ),
  productTaskShare: metric(
    '分享',
    '分享任务成功率。',
    '30 分钟内首个成功/失败/取消为终态；成功 ÷ 尝试数；分享不计入有效使用。',
  ),

  // ===== 社区练习：账号洞察 =====
  communityWeeklyActive: metric(
    '周活跃练习账号',
    '自然周内有公开练习记录的社区账号去重数。',
    '按 practice_date 所在自然周（周一至周日）去重 user_id；跨日跨设备只计一次。',
  ),
  communityWeeklyNew: metric(
    '周新增练习账号',
    '该周首次公开练习的账号数。',
    '首次公开练习日期落在该周的账号数。',
  ),
  communityWeeklyReturning: metric(
    '周回访练习账号',
    '该周活跃且此前已练习过的账号数。',
    '该周活跃且首次练习日期早于该周起始日的账号数。',
  ),
  communityTrendActive: metric(
    '周活跃练习账号趋势',
    '最近 12 个自然周的活跃练习账号数。',
    '按自然周统计活跃练习账号去重数。',
  ),
  communityActivityDays: metric(
    '上周练习天数分布',
    '上周每个活跃账号练习天数（1–7 天）的分布。',
    '取最近一个完整自然周，按账号统计练习天数并分档。',
  ),
  communityStreaks: metric(
    '近 28 天连续练习天数',
    '近 28 天每个练习账号最长连续练习天数的分布。',
    '按 practice_date 计算最长连续天数，按 1 / 2–3 / 4–6 / 7–13 / 14+ 天分档。',
  ),
  communityCohorts: metric(
    '练习留存队列',
    '按首次公开练习所在自然周分组，观察后续各周仍练习的账号比例。',
    '首次练习周为队列周，展示后续第 1–8 周至少练习一次的账号数，未满观察期显示未到期。',
  ),
  communitySupplyNewScores: metric(
    '周新增曲谱',
    '该周新发布的公开社区曲谱数。',
    '按 community_scores 创建日期落在该自然周且未隐藏的曲谱去重数。',
  ),
  communitySupplyActiveCreators: metric(
    '周活跃创作者',
    '该周有新发布或更新的社区曲谱的账号数。',
    '该周创建或更新过公开曲谱的 owner 去重数。',
  ),
  communitySupplyNewCreators: metric(
    '周新增创作者',
    '该周首次发布公开曲谱的账号数。',
    '首次发布周落在该周的 owner 数。',
  ),
  communitySupplyPracticedScores: metric(
    '周被练习曲谱',
    '该周被公开练习记录的曲谱数。',
    '该周练习事件关联到未隐藏社区曲谱的 score_id 去重数。',
  ),
  communitySupplyTotalScores: metric(
    '公开曲谱累计',
    '截至该周末未隐藏的公开社区曲谱数。',
    '创建日期不晚于该周末且未隐藏的社区曲谱数。',
  ),
  communityCreatorCohorts: metric(
    '创作者留存队列',
    '按首次发布周分组，观察后续各周再次发布曲谱的创作者数。',
    '首次发布周为队列周，展示后续第 1–8 周再次创建曲谱的 owner 去重数。',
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
    '各周/月练习趋势与练习天数',
    '最近最多 12 个周期的练习遍数、有记录天数与多人练习天数，双轴折线展示。',
    '左轴为练习遍数之和；右轴为有记录天数及 ≥2 账号练习天数。月报含当前截止月。',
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
