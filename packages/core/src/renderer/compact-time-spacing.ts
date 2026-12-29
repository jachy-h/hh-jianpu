import type { LyricsPosition, LyricsSyllable, Measure, NotePosition } from '../types/index.js';
import { calculateNoteBoundingBox } from './bounding-box.js';
import { groupMeasures } from './line-groups.js';
import type { LayoutConfig } from './layout.js';
import { createNoteMetrics, lineCountForBase } from './note-metrics.js';

export interface TimedNote {
  readonly position: NotePosition;
  readonly beat: number;
  readonly offset: number;
  readonly lyrics: (LyricsSyllable | undefined)[];
}

export interface TimedMeasure {
  readonly index: number;
  readonly startBeat: number;
  readonly duration: number;
  readonly rows: readonly { readonly measure: Measure; readonly notes: readonly TimedNote[] }[];
}

interface Interval {
  readonly start: number;
  readonly end: number;
  readonly left: number;
  readonly right: number;
  readonly gap: number;
}

interface Label {
  readonly index: number;
  readonly beat: number;
  readonly offset: number;
  readonly width: number;
}

const EPSILON = 1e-7;
const MIN_FONT_RATIO = 5 / 6;
const MIN_FONT_SIZE = 16;
const FONT_STEPS = 2;
const LABEL_GAP = 2;
const DIGIT_GAP = 2;
const LYRIC_GAP = 2.5;
const PUNCTUATION_ADVANCE = 0.4;
const COMPACT_PUNCTUATION = /[，。、]$/u;

export function compactLyricWidth(text: string, font: number, ratio: number, narrowWidth: number) {
  const compact = text.length > 1 && COMPACT_PUNCTUATION.test(text);
  const body = compact ? text.slice(0, -1) : text;
  const measure = (value: string) => Array.from(value, char => char.codePointAt(0)! > 255 ? 1 : narrowWidth)
    .reduce((sum, advance) => sum + advance, 0) * font * ratio;
  const bodyWidth = measure(body);
  const markWidth = compact ? font * ratio * PUNCTUATION_ADVANCE : 0;
  const punctuationSpacing: LyricsPosition['punctuationSpacing'] = compact ? { bodyWidth, markWidth } : undefined;
  return { width: bodyWidth + markWidth, punctuationSpacing };
}

/** 共梁保持原高度，缩短端部，给不同的减时线留出间隔。 */
export function compactBeamOverhang(fontSize: number, standalone = false): number {
  return fontSize * (standalone ? 0.325 : 0.28);
}

function noteLineCount({ position }: TimedNote): number {
  const { note } = position;
  if (note.type === 'rest' || (note.type === 'note' && !note.isGrace)) return lineCountForBase(note.duration.base);
  return 0;
}

function rowIntervals(
  notes: readonly TimedNote[],
  fontSize: (entry: TimedNote) => number,
  baseFont: number,
  lyricScale: number,
  narrowLyricWidth: number,
  endBeat: number,
  endOffset: number,
): Interval[][] {
  const glyphs: Interval[] = [];
  const lyrics: Interval[][] = [];
  const beams: Interval[][] = [[], [], []];
  const entries = notes.filter(({ position }) => position.note.type !== 'breath' || !position.note.barlineSide);
  const offset = (entry: TimedNote) => entry.offset - (entry.beat === endBeat ? endOffset : 0);
  entries.forEach((entry, index) => {
    const size = fontSize(entry);
    const { note, beamGroup } = entry.position;
    const box = calculateNoteBoundingBox(note, size, offset(entry), 0, true).horizontal;
    const breathHalf = note.type === 'breath' ? (size + 2) * 0.325 : 0;
    glyphs.push({
      start: entry.beat, end: entry.beat, gap: DIGIT_GAP,
      left: Math.min(box.left, offset(entry) - breathHalf),
      right: Math.max(box.right, offset(entry) + breathHalf),
    });

    const levels = noteLineCount(entry);
    if (levels) {
      const previous = entries[index - 1];
      for (let level = 1; level <= levels; level++) {
        if (beamGroup !== undefined && previous?.position.beamGroup === beamGroup && noteLineCount(previous) >= level) continue;
        let last = entry;
        if (beamGroup !== undefined) {
          for (let i = index + 1; i < entries.length; i++) {
            if (entries[i].position.beamGroup !== beamGroup || noteLineCount(entries[i]) < level) break;
            last = entries[i];
          }
        }
        const overhang = (item: TimedNote) => compactBeamOverhang(fontSize(item), beamGroup === undefined);
        beams[level - 1].push({
          start: entry.beat, end: last.beat, left: -overhang(entry), right: overhang(last), gap: DIGIT_GAP,
        });
      }
    }

    entry.lyrics.forEach((lyric, verse) => {
      if (!lyric || lyric.isPlaceholder) return;
      const { width } = compactLyricWidth(lyric.text, baseFont, lyricScale, narrowLyricWidth);
      (lyrics[verse] ??= []).push({ start: entry.beat, end: entry.beat, left: -width / 2,
        right: width / 2, gap: LYRIC_GAP });
    });
  });
  return [glyphs, ...beams, ...lyrics.filter(Boolean)];
}

function requiredRatio(bands: readonly Interval[][], duration: number, inset: number, beforeBarline: number): number {
  let ratio = 0;
  for (const band of bands) {
    let previous: Interval | undefined;
    for (const interval of band) {
      if (interval.start > 0) ratio = Math.max(ratio, (-inset - interval.left) / interval.start);
      if (interval.end < duration) ratio = Math.max(ratio, (interval.right + beforeBarline) / (duration - interval.end));
      // 各轨道按谱面顺序排列。所有相邻边缘分开时，非相邻图形也分开。
      if (previous && interval.start > previous.end) {
        ratio = Math.max(ratio, (previous.right - interval.left + interval.gap) / (interval.start - previous.end));
      }
      previous = interval;
    }
  }
  return ratio;
}

function labelPlacement(labelsByVoice: readonly Label[][], pixelsPerBeat: number): Set<number> | undefined {
  const raised = new Set<number>();
  for (const labels of labelsByVoice) {
    const intervals = labels.map(label => {
      const x = label.beat * pixelsPerBeat + label.offset;
      return { index: label.index, left: x - label.width / 2, right: x + label.width / 2 + LABEL_GAP };
    }).sort((a, b) => a.left - b.left);
    let floor = -Infinity;
    let ceiling = -Infinity;
    for (const label of intervals) {
      if (label.left >= floor - EPSILON) floor = label.right;
      else if (label.left >= ceiling - EPSILON) {
        ceiling = label.right;
        raised.add(label.index);
      } else return undefined;
    }
  }
  return raised;
}

function joinAdjacentCollisions(groups: TimedNote[][], ratio: number, font: number): TimedNote[][] {
  const runs: TimedNote[][] = [];
  for (const group of groups) {
    const run = runs[runs.length - 1];
    const last = run?.[run.length - 1];
    const next = group[0];
    if (last && group.length === 1 && last.position.beamGroup === undefined
      && last.position.voiceId === next.position.voiceId && next.beat > last.beat) {
      const left = calculateNoteBoundingBox(last.position.note, font, last.offset, 0, true).horizontal;
      const right = calculateNoteBoundingBox(next.position.note, font, next.offset, 0, true).horizontal;
      if (left.right - right.left + DIGIT_GAP > (next.beat - last.beat) * ratio + EPSILON) {
        run.push(next);
        continue;
      }
    }
    runs.push([...group]);
  }
  return runs;
}

/** 将各轨道所需净距换算成全曲同一个拍宽，再恢复能放得下的原字号。 */
export function createCompactTimeSpacing(
  measures: TimedMeasure[],
  cfg: LayoutConfig,
  spacing: NonNullable<LayoutConfig['tuning']>['time']['spacing'],
  available: number,
  maxMeasures: number,
) {
  const font = cfg.noteFontSize;
  const minimum = Math.min(font, Math.max(MIN_FONT_SIZE, font * MIN_FONT_RATIO));
  const sizes = new Map<number, number>();
  const displaySize = ({ position }: TimedNote) => sizes.get(position.index) ?? font;
  const lyricScale = cfg.lyricsFontSizeRatio;

  const labelsByVoice: Label[][] = [];
  const details = measures.map(metric => {
    const groups: TimedNote[][] = [];
    const start = metric.rows.map(({ notes, measure }, voiceIndex) => {
      const labels = labelsByVoice[voiceIndex] ??= [];
      const beams = new Map<number, TimedNote[]>();
      for (const entry of notes) {
        const { note, index, beamGroup } = entry.position;
        const width = cfg.timeNoteLabelWidth?.(note) ?? 0;
        if (width > 0) {
          labels.push({
            index, beat: metric.startBeat + entry.beat, width,
            offset: entry.offset + (note.type === 'note' && note.isGrace ? createNoteMetrics(font).grace.offsetX : 0),
          });
        }
        if (entry.position.durationBeats === 0) continue;
        if (beamGroup === undefined) groups.push([entry]);
        else if (beams.has(beamGroup)) beams.get(beamGroup)!.push(entry);
        else {
          const group = [entry];
          groups.push(group);
          beams.set(beamGroup, group);
        }
      }
      const bands = rowIntervals(notes, () => font, font, lyricScale, spacing.narrowLyricWidth, metric.duration, 0);
      const startPad = font * (measure.repeatStart || measures[metric.index - 1]?.rows[voiceIndex].measure.combinedRepeat
        ? spacing.repeatPadding : spacing.insetPadding);
      const left = Math.max(0, ...bands.flat().filter(interval => interval.start === 0).map(interval => -interval.left));
      const lastAttachment = Math.max(0, ...bands.flat().filter(interval => interval.start === metric.duration)
        .map(interval => interval.right));
      const endPad = Math.max(measure.finalBarline ? 1.5 : 0.5,
        font * (measure.repeatEnd || measure.combinedRepeat ? spacing.repeatPadding : spacing.measureEndPadding));
      return { inset: left + startPad, lastAttachment, endPad };
    });
    for (const group of groups) for (const entry of group) sizes.set(entry.position.index, minimum);
    const lineStartInset = Math.max(0, ...start.map(row => row.inset));
    return { metric, groups, start, lineStartInset, inset: Math.max(font * spacing.minInset, lineStartInset) };
  });

  // 零时值小节共用下一条有效时间线的起点。
  const defaultInset = font * spacing.minInset;
  const baseInsets = details.map(detail => detail.inset);
  const lineStartInsets = details.map(detail => detail.lineStartInset);
  for (let i = details.length - 1; i >= 0; i--) {
    if (details[i].metric.duration === 0) {
      baseInsets[i] = baseInsets[i + 1] ?? defaultInset;
      lineStartInsets[i] = lineStartInsets[i + 1] ?? defaultInset;
    }
  }
  const geometry = details.map(({ metric, start, groups }, index) => {
    const inset = baseInsets[index];
    const endInset = baseInsets[index + 1] ?? defaultInset;
    const hasEndAttachment = metric.duration > 0 && metric.rows.some(row => row.notes.some(entry =>
      entry.beat === metric.duration && (entry.position.note.type !== 'breath' || !entry.position.note.barlineSide)));
    const endAttachmentOffset = hasEndAttachment
      ? endInset + Math.max(...start.map(row => row.endPad + row.lastAttachment)) : 0;
    const ratio = () => metric.duration <= 0 ? 0 : Math.max(...metric.rows.map(({ notes }, voiceIndex) => {
      const bands = rowIntervals(notes, displaySize, font, lyricScale, spacing.narrowLyricWidth, metric.duration, endAttachmentOffset);
      return requiredRatio(bands, metric.duration, inset, endInset + start[voiceIndex].endPad);
    }));
    return { inset, endInset, endAttachmentOffset, ratio, groups, tailDelta: 0, lastBeat: 0 };
  });

  let pixelsPerBeat = Math.max(font * spacing.minPixelsPerBeat, ...geometry.map(item => item.ratio()));
  if (cfg.timeLabelGap !== undefined) {
    // 同拍倚音已由 offset 分开。异拍唱名直接求出满足单行净距的最小拍宽。
    for (const labels of labelsByVoice) {
      for (let i = 1; i < labels.length; i++) {
        const a = labels[i - 1];
        const b = labels[i];
        const beats = b.beat - a.beat;
        if (beats > EPSILON) {
          const distance = (a.width + b.width) / 2 + cfg.timeLabelGap + a.offset - b.offset;
          pixelsPerBeat = Math.max(pixelsPerBeat, distance / beats);
        }
      }
    }
  } else if (!labelPlacement(labelsByVoice, pixelsPerBeat)) {
    // 同拍唱名的水平偏移在度量阶段已经留足。增加拍宽只会分开不同时刻的唱名。
    let high = pixelsPerBeat;
    for (let attempt = 0; attempt < 32 && !labelPlacement(labelsByVoice, high); attempt++) high *= 2;
    let low = pixelsPerBeat;
    for (let step = 0; step < 32; step++) {
      const middle = (low + high) / 2;
      if (labelPlacement(labelsByVoice, middle)) high = middle;
      else low = middle;
    }
    pixelsPerBeat = high;
  }

  const widthAt = (metric: TimedMeasure, scale: number) => {
    const { inset, endInset } = geometry[metric.index];
    return metric.duration * scale + inset - endInset + geometry[metric.index].tailDelta;
  };
  const linesAt = (scale: number) => groupMeasures(measures, available, maxMeasures, metric => widthAt(metric, scale),
    metric => cfg.respectSourceLineBreaks && metric.rows.some(row => Boolean(row.measure.lineBreakBefore)),
    metric => geometry[metric.index].endInset - geometry[metric.index].tailDelta);
  const widest = (lines: TimedMeasure[][], scale: number) => Math.max(0, ...lines.map(line =>
    line.reduce((width, item) => width + widthAt(item, scale), 0) + geometry[line[line.length - 1].index].endInset));
  const compactRatio = pixelsPerBeat;
  const compactLines = linesAt(pixelsPerBeat);
  const widthBudget = Math.max(available, widest(compactLines, pixelsPerBeat));
  for (const item of geometry) {
    for (const group of item.groups) for (const entry of group) sizes.set(entry.position.index, font);
  }
  let high = Math.max(pixelsPerBeat, ...geometry.map(item => item.ratio()));
  let low = pixelsPerBeat;
  if (high > low) {
    const fits = (scale: number) => {
      const lines = linesAt(scale);
      return lines.length <= compactLines.length && widest(lines, scale) <= widthBudget + EPSILON
        && labelPlacement(labelsByVoice, scale) !== undefined;
    };
    if (fits(high)) low = high;
    else for (let step = 0; step < 24; step++) {
      const middle = (low + high) / 2;
      if (fits(middle)) low = middle;
      else high = middle;
    }
    pixelsPerBeat = low;
  }

  for (const item of geometry) {
    if (item.ratio() <= pixelsPerBeat + EPSILON) continue;
    for (const group of item.groups) for (const entry of group) sizes.set(entry.position.index, minimum);
    for (const group of joinAdjacentCollisions(item.groups, pixelsPerBeat, font)) {
      for (let step = FONT_STEPS; step >= 0; step--) {
        const size = minimum + (font - minimum) * step / FONT_STEPS;
        for (const entry of group) sizes.set(entry.position.index, size);
        if (item.ratio() <= pixelsPerBeat + EPSILON) break;
      }
    }
  }
  const restoredRatio = Math.max(compactRatio, ...geometry.map(item => item.ratio()));
  if (labelPlacement(labelsByVoice, restoredRatio)) pixelsPerBeat = restoredRatio;

  // 记录可见边缘，避免居中后小节线压住歌词或装饰音。
  const edges = measures.map(({ rows, duration }, i) => {
    const bands = rows.flatMap(({ notes }) => rowIntervals(notes, displaySize, font, lyricScale,
      spacing.narrowLyricWidth, duration, geometry[i].endAttachmentOffset).flat());
    return {
      lastBeat: Math.max(...rows.flatMap(row => row.notes.filter(n => (n.position.durationBeats ?? 0) > 0).map(n => n.beat))),
      left: Math.min(...bands.map(b => b.start * pixelsPerBeat + b.left)),
      right: Math.max(...bands.map(b => (b.end - duration) * pixelsPerBeat + b.right)),
    };
  });
  // 仅改变末音到下一小节起音的距离。断行时撤销行尾的跨小节补偿。
  const gap = cfg.timeBarlineGap;
  const ordinary = (i: number) => {
    const prev = measures[i - 1];
    const next = measures[i];
    return prev.duration > 0 && next.duration > 0 && !geometry[i - 1].endAttachmentOffset
      && !prev.rows.some(r => r.measure.repeatEnd || r.measure.finalBarline || r.measure.combinedRepeat)
      && !next.rows.some(r => r.measure.repeatStart);
  };
  const padding = font * spacing.insetPadding;
  const insets = new Map<number, number>();
  for (let i = 1; i < measures.length; i++) {
    if (!ordinary(i)) continue;
    const { lastBeat, right } = edges[i - 1];
    const left = edges[i].left;
    if (!Number.isFinite(lastBeat) || !Number.isFinite(left)) continue;
    if (gap === undefined) {
      const inset = -(right + left) / 2;
      if (inset + left >= padding) insets.set(i, inset);
      continue;
    }
    const tail = (measures[i - 1].duration - lastBeat) * pixelsPerBeat;
    // 歌词、倚音或大字号超出固定留白时，两边一起扩大以避免碰撞。
    const inset = Math.max(gap, padding - left, padding + right + tail);
    insets.set(i, inset);
    geometry[i - 1].lastBeat = lastBeat;
    geometry[i - 1].tailDelta = 2 * inset - tail;
  }
  // 行首小节只保留首拍符号所需的最小留白，贴近左侧小节线。行宽只由行首小节的内边距决定，
  // 因此按当前换行结果更新行首内边距后重新分行，直到两者一致。
  const applyInsets = (insets: readonly number[]) => {
    geometry.forEach((item, index) => {
      item.inset = insets[index];
      item.endInset = insets[index + 1] ?? defaultInset;
    });
  };
  let activeInsets = baseInsets;
  applyInsets(activeInsets);
  let lineStarts = new Set(linesAt(pixelsPerBeat).map(line => line[0].index));
  for (let attempt = 0; attempt <= measures.length; attempt++) {
    const nextInsets = measures.map((_, index) => lineStarts.has(index) ? lineStartInsets[index] : baseInsets[index]);
    if (nextInsets.every((inset, index) => inset === activeInsets[index])) break;
    activeInsets = nextInsets;
    applyInsets(activeInsets);
    lineStarts = new Set(linesAt(pixelsPerBeat).map(line => line[0].index));
  }

  const lines = linesAt(pixelsPerBeat);
  for (const line of lines) {
    const last = geometry[line[line.length - 1].index];
    last.tailDelta = 0;
    if (!last.endAttachmentOffset) last.endInset = defaultInset;
    for (const { index } of line.slice(1)) {
      const inset = insets.get(index);
      if (inset !== undefined) geometry[index].inset = geometry[index - 1].endInset = inset;
    }
  }
  const raisedLabels = new Set<number>();
  const labelsByIndex = labelsByVoice.map(labels => new Map(labels.map(label => [label.index, label])));
  for (const line of lines) {
    const labels = labelsByIndex.map((voice, voiceIndex) => line.flatMap(measure =>
      measure.rows[voiceIndex].notes.flatMap(entry => {
        const label = voice.get(entry.position.index);
        return label ? [label] : [];
      })));
    for (const index of labelPlacement(labels, pixelsPerBeat) ?? []) raisedLabels.add(index);
  }
  return {
    pixelsPerBeat,
    measures: geometry,
    lines,
    displaySize,
    raisedLabels,
    widthAt: (metric: TimedMeasure) => widthAt(metric, pixelsPerBeat),
  };
}
