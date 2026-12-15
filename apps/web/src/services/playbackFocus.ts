/**
 * 播放区由 ScoreView 视口承担空格/回车快捷键。
 * 弹层关闭后把焦点交还给它，避免焦点停在播放条按钮上，按空格又触发同一个按钮。
 */
export const getPlaybackArea = (): HTMLElement | null => {
  if (typeof document === 'undefined') return null;
  return document.querySelector<HTMLElement>('[data-playback-area]');
};
