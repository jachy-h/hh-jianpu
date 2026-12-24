// ============================================================
// practicePanelConfig.ts — 列表页底部练习记录卡片的显示规则
// ============================================================

import { formatPracticeDuration } from './communityScoresConfig';
import {
  formatPracticeCalendarDayLabel,
  type PracticeCalendarDayBase,
} from './services/practiceCalendar';

/** 不显示个人练习记录的公共曲谱分类：示例曲谱、竹笛入门。 */
const HIDDEN_PRACTICE_PANEL_TABS: ReadonlySet<string> = new Set(['examples', 'bamboo']);

/** 示例曲谱、竹笛入门下不显示底部练习记录；其他分类按是否社区分类选择对应卡片。 */
export function shouldShowPracticePanel(libraryTab: string): boolean {
  return !HIDDEN_PRACTICE_PANEL_TABS.has(libraryTab);
}

export interface PracticeHeatmapDaySummaryInput extends Pick<PracticeCalendarDayBase, 'date' | 'isToday'> {
  readonly count: number;
  readonly durationSec?: number;
}

export const practiceHeatmapText = {
  noPractice: '没有练习',
  durationUnrecorded: '时长未记录',
} as const;

/** 个人练习热力图 hover 摘要：日期 + 练习次数 + 时长（缺失时写明未记录）。 */
export function formatPracticeHeatmapDaySummary(
  day: PracticeHeatmapDaySummaryInput,
  reference = new Date(),
): string {
  const label = formatPracticeCalendarDayLabel(day, reference);
  if (!Number.isFinite(day.count) || day.count <= 0) {
    return `${label}\u3000${practiceHeatmapText.noPractice}`;
  }
  const duration = typeof day.durationSec === 'number' && Number.isFinite(day.durationSec) && day.durationSec > 0
    ? formatPracticeDuration(day.durationSec)
    : practiceHeatmapText.durationUnrecorded;
  return `${label}\u3000练习 ${Math.floor(day.count)} 遍 · ${duration}`;
}
