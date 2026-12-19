// ============================================================
// practicePanelConfig.ts — 列表页底部练习记录卡片的显示规则
// ============================================================

/** 不显示个人练习记录的公共曲谱分类：示例曲谱、竹笛入门。 */
const HIDDEN_PRACTICE_PANEL_TABS: ReadonlySet<string> = new Set(['examples', 'bamboo']);

/** 示例曲谱、竹笛入门下不显示底部练习记录；其他分类按是否社区分类选择对应卡片。 */
export function shouldShowPracticePanel(libraryTab: string): boolean {
  return !HIDDEN_PRACTICE_PANEL_TABS.has(libraryTab);
}
