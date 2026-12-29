import type { MeasureLayout } from '@hh-jianpu/core';

/** 当前小节高亮背景高度：默认覆盖本小节高度，有歌词时延伸到歌词下方。 */
export function currentMeasureHighlightHeight(layout: MeasureLayout, noteFontSize: number): number {
  const measureHeight = layout.height ?? Math.max(60, noteFontSize * 3.3);
  return (layout.lyrics ?? []).reduce((height, lyric) => lyric.isPlaceholder
    ? height
    : Math.max(height, lyric.y - layout.y + noteFontSize * 0.5 + 3), measureHeight);
}
