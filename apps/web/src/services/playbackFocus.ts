/**
 * 播放区由 ScoreView 视口承担空格/回车快捷键。
 * 弹层关闭后把焦点交还给它，避免焦点停在播放条按钮上，按空格又触发同一个按钮。
 */
export const getPlaybackArea = (): HTMLElement | null => {
  if (typeof document === 'undefined') return null;
  return document.querySelector<HTMLElement>('[data-playback-area]');
};

/** 聚焦播放区且不触发页面滚动；播放区未渲染时返回 false。 */
export const focusPlaybackArea = (): boolean => {
  const area = getPlaybackArea();
  if (!area) return false;
  area.focus({ preventScroll: true });
  return true;
};

export type EntryFocusTarget = 'editor' | 'playback';

/** 进入 /score 后的默认焦点：编辑区折叠时聚焦播放区，否则聚焦编辑区。 */
export const entryFocusTarget = (editorCollapsed: boolean): EntryFocusTarget => (
  editorCollapsed ? 'playback' : 'editor'
);

/** 编辑区从展开变为折叠（点击折叠按钮或拖动收起）后，需要把焦点交给播放区。 */
export const shouldFocusPlaybackAfterCollapse = (
  wasCollapsed: boolean | null,
  isCollapsed: boolean | null,
): boolean => wasCollapsed === false && isCollapsed === true;
