export const SCORE_COLORS = {
  ink: 'var(--hh-note)',
  muted: 'var(--hh-text-secondary)',
  active: 'var(--hh-note-active-foreground)',
  activeBackground: 'var(--hh-note-active)',
  played: 'var(--hh-played)',
  currentMeasure: 'var(--hh-measure-active)',
  beat: 'var(--hh-beat-active)',
  outline: 'var(--hh-focus)',
  noteOutline: 'var(--hh-note-outline)',
  barline: 'var(--hh-barline)',
} as const;

/** 把 CSS token 解析为独立 SVG 和 Canvas 都能使用的颜色。 */
export function readDesignColor(name: string, style = getComputedStyle(document.documentElement)): string {
  const channels = style.getPropertyValue(`--hh-rgb-${name}`).trim();
  if (!channels) throw new Error(`缺少色彩变量 ${name}`);
  return `rgb(${channels})`;
}
