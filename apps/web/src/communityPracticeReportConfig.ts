/**
 * 社区练习周报、月报与公开汇总导出的固定文案。
 */

export const communityPracticeReportText = {
  heading: '社区练习周报',
  weekTab: '周报',
  monthTab: '月报',
  periodTabsAriaLabel: '切换周报或月报',
  previousPeriod: '上一个周期',
  nextPeriod: '下一个周期',
  viewDaily: '查看每天',
  hideDaily: '收起每天',
  dailyHeading: '每日练习记录',
  dailyNoRecord: '暂无公开记录',
  dailyAriaLabel: (dateLabel: string, detail: string) => `${dateLabel}：${detail}`,
  durationMissing: '时长未记录',
  participants: (count: number) => `${count} 人`,
  practiceCount: (count: number) => `${count} 遍`,
  exportButton: '导出公开汇总',
  exportTip: '导出已加载的公开每日汇总（仅日期、人数、遍数与时长，不含头像、昵称或账号）',
  exporting: '正在准备导出…',
  exported: '已导出公开汇总 JSON，可自行归档保存。',
  exportError: '导出失败，请重试。',
  noCompletePeriod: '还没有完整的上周或上月可查看。',
  latestRecordedPrefix: '最近一次有记录的日期：',
  jumpLatest: '回看最近记录',
  milestoneReached: (date: string) => `达成日期：${date}`,
  periodLabel: '统计周期',
} as const;
