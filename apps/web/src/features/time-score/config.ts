import { LAYOUT_TUNING, type LayoutConfig } from '@hh-jianpu/core';
import { solfegeLabel } from './annotations';

export const DEFAULT_TIME_SCORE_FONT_SIZE = 24;
export const SOLFEGE_LIFT = 20;
export const SOLFEGE_FONT_SIZE = 16;
export const SOLFEGE_FONT_WEIGHT = 650;
export const SOLFEGE_ACTIVE_STROKE = 5;

export const TIME_SCORE_ANNOTATION_LABELS = {
  solfege: '唱名',
  rhythm: '节奏线',
} as const;

const COMPACT_TIME_SPACING = { ...LAYOUT_TUNING.time.spacing, minMargin: 0.6 };

const UNIFORM_TIME_LAYOUT: Partial<LayoutConfig> = {
  marginLeft: 12,
  timeSpacing: 'uniform-compact',
  tuning: {
    ...LAYOUT_TUNING,
    time: { ...LAYOUT_TUNING.time, spacing: COMPACT_TIME_SPACING },
  },
};

export function timeScoreLayout(showSolfege: boolean, measuredWidths?: ReadonlyMap<string, number>): Partial<LayoutConfig> {
  if (!showSolfege) return UNIFORM_TIME_LAYOUT;
  return {
    ...UNIFORM_TIME_LAYOUT,
    timeNoteLabelWidth: note => {
      const text = solfegeLabel(note);
      // 浏览器字体完成测量前使用保守估算，播放高亮时不用重新计算布局。
      return text ? measuredWidths?.get(text) ?? text.length * 11 + SOLFEGE_ACTIVE_STROKE : 0;
    },
  };
}
