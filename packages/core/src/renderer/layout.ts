// ============================================================
// Layout Engine — 将 Score AST 计算为可渲染的布局信息
// ============================================================

import type {
  Score,
  ScoreLayout,
  LineLayout,
  MeasureLayout,
  NotePosition,
  LyricsPosition,
  Measure,
  NoteElement,
} from '../types/index.js';
import { alignScoreLayout } from './aligned-layout.js';
import { groupMeasures } from './line-groups.js';
import { durationInBeats, isLyricNote } from '../music.js';
import { createTimeLayout } from './time-layout.js';
import { createDuetLayout } from './duet-layout.js';
import { calculateDynamicSpacing } from './dynamic-spacing.js';
import { calculateNoteBoundingBox } from './bounding-box.js';
import { LAYOUT_TUNING, type LayoutTuning } from './layout-tuning.js';

/** 布局配置 */
export interface LayoutConfig {
  /** 总宽度（px） */
  width: number;
  /** 可选的每行小节数上限；省略时遵循源码换行，仅在宽度不足时拆行。 */
  measuresPerLine?: number;
  /** 是否遵循源码中的显式换行，默认 true。 */
  respectSourceLineBreaks: boolean;
  /** 排版模式：自然间距或按小节列和拍点对齐。 */
  layoutMode: 'natural' | 'aligned' | 'time';
  /** 时值排版的横向间距策略，默认全曲使用统一比例。 */
  timeSpacing?: 'elastic' | 'uniform-compact';
  /** 时值排版的音符上方标签宽度。 */
  timeNoteLabelWidth?: (note: NoteElement) => number;
  /** 紧凑时值排版按单行唱名所需的最小净距计算拍宽。 */
  timeLabelGap?: number;
  /** 音符间距（px） */
  noteSpacing: number;
  /** 音符字号（px） */
  noteFontSize: number;
  /** 行高（px） */
  lineHeight: number;
  /** 行间距（px） */
  lineGap: number;
  /** 左边距（px） */
  marginLeft: number;
  /** 顶部边距（px），用于标题和元信息 */
  marginTop: number;
  /** 歌词 Y 偏移（相对行底）（px） */
  lyricsOffset: number;
  /** 歌词字号比例（相对音符） */
  lyricsFontSizeRatio: number;
  /** 可选的排版参数覆盖；省略时使用生产配置 LAYOUT_TUNING。 */
  tuning?: LayoutTuning;
}

/** 默认布局配置；可调比例与上下限以 LAYOUT_TUNING 为准。 */
export const DEFAULT_LAYOUT_CONFIG: LayoutConfig = {
  width: 800,
  layoutMode: 'natural',
  respectSourceLineBreaks: true,
  noteSpacing: 40,
  noteFontSize: 18,
  lineHeight: LAYOUT_TUNING.natural.minLineHeight,
  lineGap: LAYOUT_TUNING.natural.minLineGap,
  marginLeft: LAYOUT_TUNING.shared.marginLeft,
  marginTop: LAYOUT_TUNING.shared.marginTop,  // 增加顶部边距以容纳扩展元信息
  lyricsOffset: 18 * LAYOUT_TUNING.shared.lyricOffsetRatio,
  lyricsFontSizeRatio: LAYOUT_TUNING.shared.lyricsFontSizeRatio,
};

/**
 * 计算曲谱布局
 */
export function createLayout(score: Score, config: Partial<LayoutConfig> = {}): ScoreLayout {
  const cfg = { ...DEFAULT_LAYOUT_CONFIG, ...config };
  const tuning = config.tuning ?? LAYOUT_TUNING;
  cfg.tuning = tuning;
  cfg.marginLeft = config.marginLeft ?? tuning.shared.marginLeft;
  // 给谱头备注与首行高音点、连音线之间留出空隙。
  const metadataGap = Object.keys(score.metadata.custom ?? {}).length ? 24 : 0;
  cfg.marginTop = config.marginTop ?? (tuning.shared.marginTop + metadataGap);
  cfg.lyricsFontSizeRatio = config.lyricsFontSizeRatio ?? tuning.shared.lyricsFontSizeRatio;
  if (cfg.layoutMode === 'time') {
    cfg.lineGap = config.lineGap ?? tuning.time.lineGap;
    return createTimeLayout(score, cfg);
  }
  if (score.secondaryVoice) {
    const layout = createDuetLayout(score, cfg);
    return cfg.layoutMode === 'aligned'
      ? alignScoreLayout(layout, cfg, tuning)
      : layout;
  }
  cfg.lineHeight = Math.max(config.lineHeight ?? 0, cfg.noteFontSize * tuning.natural.lineHeightRatio, tuning.natural.minLineHeight);
  cfg.lineGap = Math.max(config.lineGap ?? 0, cfg.noteFontSize * tuning.natural.lineGapRatio, tuning.natural.minLineGap);
  cfg.lyricsOffset = config.lyricsOffset ?? cfg.noteFontSize * tuning.shared.lyricOffsetRatio;
  const availableWidth = Math.max(cfg.noteFontSize * tuning.natural.minAvailableWidthRatio, cfg.width - cfg.marginLeft * 2);
  const maxMeasures = cfg.measuresPerLine === undefined ? Infinity : Math.max(1, Math.floor(cfg.measuresPerLine));
  const baseWidth = availableWidth / maxMeasures;
  const padding = 18 * tuning.natural.measurePaddingRatio;
  // 每个音符拥有独立的空间；长歌词组会扩展该音符的空间，避免与相邻歌词重叠。
  const metrics = score.measures.map((measure) => {
    const spacing = calculateDynamicSpacing(
      measure.notes.filter(note => note.type !== 'breath' || !note.barlineSide),
      18,
      200,
      tuning.natural,
    );
    let syllableIndex = 0;
    const slots = measure.notes.map((note) => {
      if (note.type === 'breath' && note.barlineSide) return 0;
      const box = calculateNoteBoundingBox(note, cfg.noteFontSize, 0, 0).horizontal;
      let lyricWidth = 0;
      if (isLyricNote(note)) {
        const syllables = (measure.lyricLines ?? (measure.lyrics ? [measure.lyrics] : [])).map(row => row.syllables[syllableIndex]);
        syllableIndex++;
        for (const syllable of syllables) if (syllable && !syllable.isPlaceholder) {
          // CJK 全角字占一格，ASCII 使用保守的 0.65 格估计。
          const units = Array.from(syllable.text).reduce((sum, char) => sum + (char.codePointAt(0)! > 255 ? 1 : 0.65), 0);
          lyricWidth = Math.max(lyricWidth, units * cfg.noteFontSize * cfg.lyricsFontSizeRatio);
        }
      }
      return Math.max(
        spacing,
        2 * Math.max(-box.left, box.right),
        note.type === 'note' && note.accidental ? cfg.noteFontSize * 1.25 : 0,
        lyricWidth + 18 * tuning.natural.lyricGapRatio,
      );
    });
    const leftPadding = padding + (measure.repeatStart ? cfg.noteFontSize * tuning.natural.repeatPaddingRatio : 0);
    const rightPadding = padding + (measure.repeatEnd ? cfg.noteFontSize * tuning.natural.repeatPaddingRatio : 0);
    const weights = measure.notes.map((note, index) => slots[index] === 0 ? 0 : Math.sqrt(Math.max(0.25, durationInBeats(note))) * 18 * tuning.natural.beatSpacingRatio);
    return { measure, slots, weights, leftPadding, rightPadding, width: Math.max(baseWidth, leftPadding + rightPadding + slots.reduce((sum, slot) => sum + slot, 0)) };
  });

  const groups = groupMeasures(metrics, availableWidth, maxMeasures, metric => metric.width,
    metric => cfg.respectSourceLineBreaks && Boolean(metric.measure.lineBreakBefore));

  const lines: LineLayout[] = [];
  const allNotes: NotePosition[] = [];
  let layoutWidth = cfg.width;
  let lineY = cfg.marginTop;
  const scales: number[] = [];
  for (const [lineIndex, lineGroup] of groups.entries()) {
    const rowCount = Math.max(1, ...lineGroup.map(({ measure }) => measure.lyricLines?.length ?? 1));
    const lineHeight = cfg.lineHeight + (rowCount - 1) * cfg.noteFontSize * cfg.lyricsFontSizeRatio * tuning.natural.lyricRowGapRatio;
    let currentX = cfg.marginLeft;
    const measures: MeasureLayout[] = [];
    const rowWidth = (scale: number): number => lineGroup.reduce((sum, metric) => sum + Math.max(metric.width,
      metric.leftPadding + metric.rightPadding + metric.slots.reduce((total, slot, i) => total + Math.max(slot, metric.weights[i] * scale), 0)), 0);
    let low = 0;
    let high = 1;
    while (rowWidth(high) < availableWidth && high < 1024) high *= 2;
    for (let i = 0; i < 40; i++) {
      const mid = (low + high) / 2;
      if (rowWidth(mid) <= availableWidth) low = mid; else high = mid;
    }
    let scale = tuning.natural.fillLines ? low : Math.min(low, 1.5);
    if (!tuning.natural.fillLines && (lineIndex === groups.length - 1 || lineGroup.length === 1)) {
      const sorted = [...scales].sort((a, b) => a - b);
      const reference = sorted.length ? sorted[Math.floor(sorted.length / 2)] : 1;
      if (rowWidth(reference) < availableWidth * 0.75) scale = Math.min(scale, reference);
    }
    scales.push(scale);
    for (const metric of lineGroup) {
      const { measure, leftPadding, rightPadding } = metric;
      const slots = metric.slots.map((slot, i) => Math.max(slot, metric.weights[i] * scale));
      const width = Math.max(metric.width, leftPadding + rightPadding + slots.reduce((sum, slot) => sum + slot, 0));
      let cursor = currentX + leftPadding;
      const notes = measure.notes.map((note, index): NotePosition => {
        const slot = slots[index];
        const position: NotePosition = {
          index: allNotes.length,
          x: cursor + slot / 2,
          y: lineY + cfg.lineHeight / 2,
          note,
          measureNumber: measure.number,
          beamGroup: note.type === 'note' || note.type === 'rest' ? note.beamGroup : undefined,
          slurGroup: note.type === 'note' ? note.slurGroup : undefined,
          tieGroup: note.type === 'note' ? note.tieGroup : undefined,
          introGroup: note.introGroup,
        };
        if (note.type === 'breath' && note.barlineSide) {
          position.x = note.barlineSide === 'start' ? currentX : currentX + width;
          position.y = lineY + 16 - cfg.noteFontSize * 0.65;
        }
        cursor += slot;
        allNotes.push(position);
        return position;
      });
      measures.push({ measure, x: currentX, y: lineY, height: lineHeight, width, notes, lyrics: calculateLyricsPositions(measure, notes, lineY, cfg) });
      currentX += width;
    }
    layoutWidth = Math.max(layoutWidth, currentX + cfg.marginLeft);
    lines.push({ measures, y: lineY, height: lineHeight });
    lineY += lineHeight + Math.max(cfg.lineGap, cfg.lyricsOffset + cfg.noteFontSize * tuning.natural.lyricClearanceRatio);
  }
  const layout = { width: layoutWidth, height: lineY, lines, allNotes };
  return cfg.layoutMode === 'aligned' ? alignScoreLayout(layout, cfg, tuning) : layout;
}

/**
 * 计算歌词位置
 * 
 * @param measure 小节 AST
 * @param notePositions 音符位置数组
 * @param lineY 行 Y 坐标
 * @param config 布局配置
 * @returns 歌词位置数组
 */
function calculateLyricsPositions(
  measure: Measure,
  notePositions: NotePosition[],
  lineY: number,
  config: LayoutConfig
): LyricsPosition[] | undefined {
  const rows = measure.lyricLines ?? (measure.lyrics ? [measure.lyrics] : []);
  const positions = rows.flatMap((row, rowIndex) => {
    let syllableIndex = 0;
    return notePositions.flatMap(notePos => {
      if (!isLyricNote(notePos.note)) return [];
      const syllable = row.syllables[syllableIndex++];
      const rowGap = config.tuning?.natural.lyricRowGapRatio ?? LAYOUT_TUNING.natural.lyricRowGapRatio;
      return syllable ? [{ ...syllable, x: notePos.x,
        y: lineY + config.lineHeight + config.lyricsOffset + rowIndex * config.noteFontSize * config.lyricsFontSizeRatio * rowGap,
        noteIndex: notePos.index }] : [];
    });
  });
  return positions.length ? positions : undefined;
}
