/** 首页曲谱库标签页偏好：记住上次选择，首次进入默认展示示例曲谱。 */
export const ACTIVE_LIBRARY_TAB_KEY = 'hh-jianpu:active-library-tab';
export const MY_SCORES_TAB_ID = 'mine';
export const DEFAULT_LIBRARY_TAB_ID = 'examples';

/** 根据已保存的标签 ID 解析初始标签；首次进入或记录无效时回到示例曲谱。 */
export function resolveInitialLibraryTab(saved: string | null, validTabIds: readonly string[]): string {
  if (saved && validTabIds.includes(saved)) return saved;
  return DEFAULT_LIBRARY_TAB_ID;
}
