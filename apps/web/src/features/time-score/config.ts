import { LAYOUT_TUNING, type LayoutConfig } from '@hh-jianpu/core';
import { solfegeLabel, SOLFEGE_FONT_SIZE } from './annotations';

export const DEFAULT_TIME_SCORE_FONT_SIZE = 24;
export { SOLFEGE_LIFT } from './annotations';
export { SOLFEGE_FONT_SIZE } from './annotations';
export const SOLFEGE_MIN_SIZE = 13;
export const SOLFEGE_GAP = 2;
export const SOLFEGE_FONT_WEIGHT = 650;
export const SOLFEGE_ACTIVE_STROKE = 4;

export const TIME_SCORE_ANNOTATION_LABELS = {
  solfege: '唱名',
  rhythm: '节奏线',
} as const;

const COMPACT_TIME_SPACING = { ...LAYOUT_TUNING.time.spacing, minMargin: 0.6, minInset: 0.5 };

const UNIFORM_TIME_LAYOUT: Partial<LayoutConfig> = {
  marginLeft: 12,
  timeSpacing: 'uniform-compact',
  timeBarlineGap: 16,
  tuning: {
    ...LAYOUT_TUNING,
    time: { ...LAYOUT_TUNING.time, spacing: COMPACT_TIME_SPACING },
  },
};

export function syllableInk(text: string, widths?: ReadonlyMap<string, number>) {
  const measured = widths?.get(text);
  return measured ? measured - SOLFEGE_ACTIVE_STROKE : text.length * 9;
}

export function timeScoreLayout(showSolfege: boolean, measuredWidths?: ReadonlyMap<string, number>): Partial<LayoutConfig> {
  if (!showSolfege) return UNIFORM_TIME_LAYOUT;
  return {
    ...UNIFORM_TIME_LAYOUT,
    timeLabelGap: SOLFEGE_GAP,
    timeNoteLabelWidth: note => {
      const text = solfegeLabel(note);
      // 浏览器字体完成测量前使用保守估算，播放高亮时不用重新计算布局。
      if (!text) return 0;
      return syllableInk(text, measuredWidths) * SOLFEGE_MIN_SIZE / SOLFEGE_FONT_SIZE + SOLFEGE_ACTIVE_STROKE;
    },
  };
}
