import { LAYOUT_TUNING, type LayoutConfig } from '@hh-jianpu/core';

export const DEFAULT_TIME_SCORE_FONT_SIZE = 24;
export const SOLFEGE_LIFT = 20;

export const TIME_SCORE_ANNOTATION_LABELS = {
  solfege: '唱名',
  rhythm: '节奏线',
} as const;

const COMPACT_TIME_SPACING = { ...LAYOUT_TUNING.time.spacing, minMargin: 0.6 };

const COMPACT_TIME_LAYOUT: Partial<LayoutConfig> = {
  marginLeft: 12,
  tuning: {
    ...LAYOUT_TUNING,
    time: { ...LAYOUT_TUNING.time, spacing: COMPACT_TIME_SPACING },
  },
};

const COMPACT_SOLFEGE_LAYOUT: Partial<LayoutConfig> = {
  ...COMPACT_TIME_LAYOUT,
  tuning: {
    ...LAYOUT_TUNING,
    time: { ...LAYOUT_TUNING.time, spacing: { ...COMPACT_TIME_SPACING, noteGap: 0.4 } },
  },
};

export function timeScoreLayout(showSolfege: boolean): Partial<LayoutConfig> {
  return showSolfege ? COMPACT_SOLFEGE_LAYOUT : COMPACT_TIME_LAYOUT;
}
