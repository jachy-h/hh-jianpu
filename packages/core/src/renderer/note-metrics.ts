// ============================================================
// Note Metrics — 音符数字与装饰符号的统一度量
//
// 所有比例以 18px 字号为基准校准：
// - 18px 下保持现有观感；
// - 24 / 30 / 36px 等字号下，装饰符号随数字同步缩放。
//
// 排版（layout / bounding-box）与渲染（NoteView / MeasureView /
// slur-segments）必须共用这里的值，避免出现两套几何常量。
// ============================================================

/** 减时线 / 连音线（符杠）的纵向度量。 */
export interface NoteLineMetrics {
  /** 第一条线相对音符中心的偏移 */
  readonly firstOffset: number;
  /** 相邻两条线之间的间距 */
  readonly step: number;
  /** 线段半长 */
  readonly halfWidth: number;
  readonly strokeWidth: number;
}

/** 音符及装饰符号的完整度量。 */
export interface NoteMetrics {
  readonly fontSize: number;
  /** 相对 18px 基准的缩放系数。 */
  readonly scale: number;
  /** 数字视觉顶部到音符中心的距离（数字无下伸部）。 */
  readonly glyphTop: number;
  /** 数字视觉底部到音符中心的距离。 */
  readonly glyphBottom: number;
  readonly accidental: {
    readonly fontSize: number;
    readonly offsetX: number;
    readonly offsetY: number;
    readonly leftExtent: number;
    readonly topExtent: number;
  };
  /** 减时线与连音线共用同一组线度量。 */
  readonly line: NoteLineMetrics;
  readonly underline: NoteLineMetrics;
  readonly beam: NoteLineMetrics;
  readonly octaveDot: {
    readonly radius: number;
    /** 多个八度点之间的间距 */
    readonly step: number;
    /** 高八度点首个点的偏移 */
    readonly upOffset: number;
    /** 无减时线时低八度点首个点的偏移 */
    readonly downOffset: number;
    /** 最后一个减时线到低八度点的间距 */
    readonly lineGap: number;
  };
  readonly dot: {
    /** 附点中心相对音符中心的水平偏移 */
    readonly offsetX: number;
    readonly radius: number;
  };
  readonly trill: {
    /** 波音折线的基准高度 */
    readonly baseOffset: number;
    /** 波音折线的纵向振幅 */
    readonly amplitude: number;
    /** 波音最高点（含下波音的竖线） */
    readonly topOffset: number;
    /** 单 / 复波音半宽 */
    readonly halfWidth: number;
    readonly doubleHalfWidth: number;
    /** 下波音竖线的上下端 */
    readonly lowerLineTop: number;
    readonly lowerLineBottom: number;
    readonly strokeWidth: number;
  };
  readonly grace: {
    /** 倚音相对主音符中心的偏移 */
    readonly offsetX: number;
    readonly offsetY: number;
  };
  readonly articulation: {
    /** 短顿音三角形顶部相对音符中心的偏移 */
    readonly topOffset: number;
  };
  readonly slur: {
    /** 圆滑线在最高符号之上的留白 */
    readonly clearance: number;
    /** 弧高下限 */
    readonly minHeight: number;
    /** 弧高相对跨度的比例 */
    readonly spanRatio: number;
    /** 弧高上限 */
    readonly maxHeight: number;
    readonly strokeWidth: number;
  };
}

const BASE_FONT_SIZE = 18;

/** 以 18px 为基准，按当前字号生成音符装饰度量。 */
export function createNoteMetrics(fontSize: number): NoteMetrics {
  const size = Number.isFinite(fontSize) && fontSize > 0 ? fontSize : BASE_FONT_SIZE;
  const em = (ratio: number): number => size * ratio;
  const accidentalFontSize = em(0.66);
  const accidentalOffsetX = em(0.35);
  const accidentalOffsetY = em(0.40);
  // 18px 时：首线 y+12、线距 4、半长 8、粗细 1.5。
  const line: NoteLineMetrics = {
    firstOffset: em(12 / 18),
    step: em(4 / 18),
    halfWidth: em(8 / 18),
    strokeWidth: em(1.5 / 18),
  };

  return {
    fontSize: size,
    scale: size / BASE_FONT_SIZE,
    glyphTop: em(0.36),
    glyphBottom: em(0.36),
    accidental: {
      fontSize: accidentalFontSize,
      offsetX: accidentalOffsetX,
      offsetY: accidentalOffsetY,
      leftExtent: accidentalOffsetX + accidentalFontSize * 0.65,
      topExtent: accidentalOffsetY + accidentalFontSize / 2,
    },
    line,
    underline: line,
    beam: line,
    octaveDot: {
      radius: em(2 / 18),
      step: em(4 / 18),
      upOffset: em(18 / 18),
      downOffset: em(16 / 18),
      lineGap: em(5 / 18),
    },
    dot: {
      offsetX: em(12 / 18),
      radius: em(2 / 18),
    },
    trill: {
      baseOffset: em(22 / 18),
      amplitude: em(4 / 18),
      topOffset: em(26 / 18),
      halfWidth: em(10 / 18),
      doubleHalfWidth: em(12 / 18),
      lowerLineTop: em(26 / 18),
      lowerLineBottom: em(18 / 18),
      strokeWidth: em(1.5 / 18),
    },
    grace: {
      offsetX: em(-12 / 18),
      offsetY: em(-10 / 18),
    },
    articulation: {
      topOffset: em(1.75),
    },
    slur: {
      clearance: em(0.30),
      minHeight: em(0.30),
      spanRatio: 0.05,
      maxHeight: em(0.80),
      strokeWidth: em(1.5 / 18),
    },
  };
}

/** 相邻两个符头附点的水平间距（与字号一起缩放）。 */
export function dotSpacing(metrics: NoteMetrics): number {
  return metrics.dot.radius * 3;
}

/** 减时线 / 符杠数量：八分 1、十六分 2、三十二分 3。 */
export function lineCountForBase(base: number): number {
  if (base >= 32) return 3;
  if (base >= 16) return 2;
  if (base >= 8) return 1;
  return 0;
}

/** 最后一条减时线相对音符中心的偏移；没有减时线时为 0。 */
export function lineOffset(metrics: NoteMetrics, count: number): number {
  return count > 0 ? metrics.line.firstOffset + (count - 1) * metrics.line.step : 0;
}

/**
 * 低八度点的起始偏移。
 *
 * 有减时线时放在最后一条线下方，避免音符更大时八度点压到线上。
 */
export function lowOctaveOffset(metrics: NoteMetrics, lineCount: number): number {
  return lineCount > 0
    ? lineOffset(metrics, lineCount) + metrics.octaveDot.lineGap
    : metrics.octaveDot.downOffset;
}
