// ============================================================
// Layout Tuning — 曲谱排版的可调参数单一信源
//
// 所有比例值均以音符字号为基准；标注 ×18 的值以 18px 为基准，
// 与既有实现保持一致。修改这里的值会同步影响编辑页、实验室、
// 分享卡等所有使用 createLayout 的视图。
// ============================================================

export interface LayoutTuning {
  /** 各排版模式共用的页面与歌词参数。 */
  readonly shared: {
    readonly marginLeft: number;
    readonly marginTop: number;
    /** 歌词相对行底的偏移，按字号比例。 */
    readonly lyricOffsetRatio: number;
    /** 歌词字号相对音符字号的比率。 */
    readonly lyricsFontSizeRatio: number;
  };
  /** 自然排版。 */
  readonly natural: {
    readonly lineHeightRatio: number;
    readonly minLineHeight: number;
    readonly lineGapRatio: number;
    readonly minLineGap: number;
    /** 行与歌词之间额外保留的间隙。 */
    readonly lyricClearanceRatio: number;
    /** 多行歌词之间的行距。 */
    readonly lyricRowGapRatio: number;
    /** 小节左右内边距，×18。 */
    readonly measurePaddingRatio: number;
    /** 音符时值权重的间距系数，×18。 */
    readonly beatSpacingRatio: number;
    readonly minAvailableWidthRatio: number;
    /** 反复记号占用的额外边距。 */
    readonly repeatPaddingRatio: number;
  };
  /** 小节对齐在自然排版基础上的列参数。 */
  readonly aligned: {
    readonly minAvailableWidthRatio: number;
    /** 拍点之间的最小间隙，×18。 */
    readonly columnGapRatio: number;
    /** 拍点间距的时值系数，×18。 */
    readonly beatSpacingRatio: number;
    /** 列首尾内边距，按字号比例。 */
    readonly columnPaddingRatio: number;
    readonly minNoteMarginRatio: number;
    readonly minColumnWidthRatio: number;
    readonly graceStepRatio: number;
    readonly narrowLyricWidth: number;
    readonly repeatPaddingRatio: number;
    readonly repeatShiftRatio: number;
    readonly duetMarginRatio: number;
    readonly duetLineGapRatio: number;
  };
  /** 双声部联谱（自然/对齐排版下的 secondaryVoice）。 */
  readonly duet: {
    readonly minMarginRatio: number;
    readonly minAvailableWidthRatio: number;
    /** 相邻符号间隙，×18。 */
    readonly noteGapRatio: number;
    /** 小节左右内边距，px。 */
    readonly measurePadding: number;
    readonly graceStepRatio: number;
    readonly accidentalLeftRatio: number;
    readonly narrowLyricWidth: number;
    readonly minNoteMarginRatio: number;
    /** 拍点间距的时值系数，×18。 */
    readonly beatSpacingRatio: number;
    readonly repeatPaddingRatio: number;
    readonly topPaddingRatio: number;
    readonly bottomPaddingRatio: number;
    readonly notePaddingRatio: number;
    readonly slurHeadroomRatio: number;
    readonly lyricClearanceRatio: number;
    readonly lyricRowGapRatio: number;
    /** 上下两个声部之间的行距。 */
    readonly rowGapRatio: number;
    readonly minLineGap: number;
  };
  /** 时值排版。 */
  readonly time: {
    /** 行间距，需为播放跑动猫保留空间。 */
    readonly lineGap: number;
    readonly minLineGap: number;
    readonly minTopPaddingRatio: number;
    readonly minBottomPaddingRatio: number;
    readonly notePaddingRatio: number;
    readonly slurHeadroomRatio: number;
    readonly duetRowGapRatio: number;
    readonly lyricClearanceRatio: number;
    readonly lyricRowGapRatio: number;
    readonly spacing: {
      readonly minMargin: number;
      readonly minAvailableWidth: number;
      readonly noteGap: number;
      readonly graceStep: number;
      readonly accidentalLeft: number;
      readonly minInset: number;
      readonly insetPadding: number;
      /** 每拍宽度的基础下限，×字号。 */
      readonly minPixelsPerBeat: number;
      readonly measureEndPadding: number;
      readonly repeatPadding: number;
      readonly narrowLyricWidth: number;
    };
  };
}

/** 生产默认值；与引入配置文件前的硬编码常量一一对应。 */
export const LAYOUT_TUNING: LayoutTuning = {
  shared: {
    marginLeft: 20,
    marginTop: 100,
    lyricOffsetRatio: 16 / 18,
    lyricsFontSizeRatio: 0.85,
  },
  natural: {
    lineHeightRatio: 2.4,
    minLineHeight: 50,
    lineGapRatio: 1.6,
    minLineGap: 30,
    lyricClearanceRatio: 0.6,
    lyricRowGapRatio: 1.6,
    measurePaddingRatio: 0.8,
    beatSpacingRatio: 1.8,
    minAvailableWidthRatio: 2,
    repeatPaddingRatio: 1,
  },
  aligned: {
    minAvailableWidthRatio: 2,
    columnGapRatio: 0.4,
    beatSpacingRatio: 1.8,
    columnPaddingRatio: 0.8,
    minNoteMarginRatio: 0.4,
    minColumnWidthRatio: 2,
    graceStepRatio: 1.4,
    narrowLyricWidth: 0.65,
    repeatPaddingRatio: 2,
    repeatShiftRatio: 1,
    duetMarginRatio: 2.2,
    duetLineGapRatio: 2,
  },
  duet: {
    minMarginRatio: 2.2,
    minAvailableWidthRatio: 2,
    noteGapRatio: 0.7,
    measurePadding: 18,
    graceStepRatio: 1.4,
    accidentalLeftRatio: 0.625,
    narrowLyricWidth: 0.65,
    minNoteMarginRatio: 0.4,
    beatSpacingRatio: 2,
    repeatPaddingRatio: 1,
    topPaddingRatio: 1.7,
    bottomPaddingRatio: 1.5,
    notePaddingRatio: 0.5,
    slurHeadroomRatio: 1.6,
    lyricClearanceRatio: 0.6,
    lyricRowGapRatio: 1.6,
    rowGapRatio: 0.7,
    minLineGap: 36,
  },
  time: {
    lineGap: 10,
    minLineGap: 10,
    minTopPaddingRatio: 0.6,
    minBottomPaddingRatio: 0.6,
    notePaddingRatio: 0.5,
    slurHeadroomRatio: 1.6,
    duetRowGapRatio: 0.7,
    lyricClearanceRatio: 0.3,
    lyricRowGapRatio: 1.6,
    spacing: {
      minMargin: 1,
      minAvailableWidth: 2,
      noteGap: 0.2,
      graceStep: 1.4,
      accidentalLeft: 0.625,
      minInset: 0.6,
      insetPadding: 0.1,
      minPixelsPerBeat: 1.3,
      measureEndPadding: 0.05,
      repeatPadding: 0.8,
      narrowLyricWidth: 0.65,
    },
  },
};
