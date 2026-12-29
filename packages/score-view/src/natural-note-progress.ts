import {
  createNoteMetrics,
  durationInBeats,
  getScoreVoices,
  lineCountForBase,
  lineOffset,
  lowOctaveOffset,
} from '@hh-jianpu/core';
import type { MeasureLayout, NoteElement, Score, ScoreLayout, VoiceId } from '@hh-jianpu/core';

const PROGRESS_EPSILON = 1e-6;
/** NoteView 当前音符高亮框顶边 y-16 与底边 y+12；合并后的进度框会向下延伸更多。 */
export const NOTE_HIGHLIGHT_TOP_OFFSET = -16;
export const NOTE_HIGHLIGHT_BOTTOM_OFFSET = 12;

export type NaturalProgressTone =
  | 'long'
  | 'half'
  | 'quarter'
  | 'eighth'
  | 'sixteenth'
  | 'thirty-second';

/** 按时值选择进度框色系：长音冷色、四分锚点、短音暖色。 */
export function naturalProgressToneForBeats(beats: number): NaturalProgressTone {
  if (beats >= 4 - PROGRESS_EPSILON) return 'long';
  if (beats >= 2 - PROGRESS_EPSILON) return 'half';
  if (beats >= 1 - PROGRESS_EPSILON) return 'quarter';
  if (beats >= 0.5 - PROGRESS_EPSILON) return 'eighth';
  if (beats >= 0.25 - PROGRESS_EPSILON) return 'sixteenth';
  return 'thirty-second';
}

/** 自然排版中单个音符元素的合并高亮进度框几何与时间区间。 */
export interface NaturalProgressItem {
  readonly id: string;
  readonly index: number;
  readonly voiceId: VoiceId;
  readonly x: number;
  /** 合并进度框顶边相对 SVG 画布的 y 坐标。 */
  readonly top: number;
  readonly width: number;
  readonly height: number;
  readonly rx: number;
  readonly startBeat: number;
  readonly endBeat: number;
  readonly measureNumber: number;
  /** 由实际时值（含延音线合并）决定的色系。 */
  readonly tone: NaturalProgressTone;
}

export interface NaturalProgressBarGeometry {
  /** 合并进度框宽度（以音符中心对称）。 */
  readonly width: number;
  readonly height: number;
  /** 相对音符中心 y 的顶部偏移（负值，框从音符上方开始）。 */
  readonly offsetY: number;
  /** 圆角半径。 */
  readonly rx: number;
}

export interface NaturalProgressWaitingItem {
  readonly id: string;
  readonly opacity: number;
}

/** 当前元素之后展示的等待框数量与依次透明度。 */
export const NATURAL_PROGRESS_WAITING_OPACITIES = [0.6, 0.4, 0.2] as const;

export interface NaturalProgressFrame {
  /** 当前正在播放的元素及其填充比例。 */
  readonly active: readonly { readonly id: string; readonly progress: number }[];
  /** 每个当前元素后面的最多 3 个等待元素及其透明度（60%、40%、20%）。 */
  readonly waiting: readonly NaturalProgressWaitingItem[];
}

function progressBoxHorizontal(noteFontSize: number): { width: number; rx: number } {
  return {
    width: Math.min(38, Math.max(28, noteFontSize * 1.2)),
    rx: Math.min(10, Math.max(6, noteFontSize * 0.32)),
  };
}

function progressBoxTopOffset(noteFontSize: number): number {
  return Math.min(NOTE_HIGHLIGHT_TOP_OFFSET, -noteFontSize * 0.66);
}

function progressBoxBottomOffset(note: NoteElement, noteFontSize: number): number {
  const metrics = createNoteMetrics(noteFontSize);
  const lineCount = note.type === 'note' || note.type === 'rest'
    ? lineCountForBase(note.duration.base)
    : 0;
  const underlineBottom = lineCount > 0
    ? lineOffset(metrics, lineCount) + metrics.line.strokeWidth / 2
    : 0;
  const octaveCount = note.type === 'note' && note.octave < 0 ? Math.abs(note.octave) : 0;
  const octaveBottom = octaveCount > 0
    ? lowOctaveOffset(metrics, lineCount) + (octaveCount - 1) * metrics.octaveDot.step + metrics.octaveDot.radius
    : 0;
  const lowest = Math.max(NOTE_HIGHLIGHT_BOTTOM_OFFSET, metrics.glyphBottom, underlineBottom, octaveBottom);
  const bottomPadding = Math.max(8, noteFontSize * 0.34);
  return lowest + bottomPadding;
}

/**
 * 计算单个音符的合并进度框几何；整个布局实际渲染时会按所有音符的最高底边取统一高度。
 */
export function naturalProgressBarGeometry(note: NoteElement, noteFontSize: number): NaturalProgressBarGeometry {
  const topOffset = progressBoxTopOffset(noteFontSize);
  const bottomOffset = progressBoxBottomOffset(note, noteFontSize);
  const { width, rx } = progressBoxHorizontal(noteFontSize);
  return {
    width,
    height: bottomOffset - topOffset,
    offsetY: topOffset,
    rx,
  };
}

function layoutProgressGeometry(layout: ScoreLayout, noteFontSize: number): NaturalProgressBarGeometry {
  let maxBottomOffset = NOTE_HIGHLIGHT_BOTTOM_OFFSET;
  layout.lines.forEach(line => {
    const rows = [...line.measures, ...(line.secondaryMeasures ?? [])];
    rows.forEach(measureLayout => {
      measureLayout.notes.forEach(position => {
        if (durationInBeats(position.note) <= 0) return;
        maxBottomOffset = Math.max(maxBottomOffset, progressBoxBottomOffset(position.note, noteFontSize));
      });
    });
  });
  const topOffset = progressBoxTopOffset(noteFontSize);
  const { width, rx } = progressBoxHorizontal(noteFontSize);
  return {
    width,
    height: maxBottomOffset - topOffset,
    offsetY: topOffset,
    rx,
  };
}

function writtenMeasureStarts(score: Score): Map<number, number> {
  const voices = getScoreVoices(score);
  const starts = new Map<number, number>();
  let writtenBeat = 0;
  score.measures.forEach((measure, index) => {
    starts.set(measure.number, writtenBeat);
    const duration = Math.max(...voices.map(voice =>
      (voice.measures[index]?.notes ?? []).reduce((sum, note) => sum + durationInBeats(note), 0)));
    writtenBeat += duration;
  });
  return starts;
}

/**
 * 为自然排版中的每个有时值音符/休止/延时线生成进度条。
 * 倚音与换气不占拍，不生成进度条；歌词不参与该几何。
 */
export function createNaturalProgressItems(
  layout: ScoreLayout,
  score: Score,
  noteFontSize: number,
): readonly NaturalProgressItem[] {
  const starts = writtenMeasureStarts(score);
  const geometry = layoutProgressGeometry(layout, noteFontSize);
  const drafts: (Omit<NaturalProgressItem, 'tone'> & { readonly isTie: boolean })[] = [];
  const seenTieGroups = new Set<string>();
  layout.lines.forEach(line => {
    const rows = [...line.measures, ...(line.secondaryMeasures ?? [])];
    rows.forEach(measureLayout => {
      const voiceId: VoiceId = measureLayout.voiceId ?? 'upper';
      let cursor = starts.get(measureLayout.measure.number) ?? 0;
      measureLayout.notes.forEach(position => {
        const duration = durationInBeats(position.note);
        if (duration <= 0) return;
        const startBeat = cursor;
        const endBeat = startBeat + duration;
        cursor = endBeat;
        let tieContinuation = false;
        if (position.note.type === 'note' && position.note.tieGroup !== undefined) {
          const key = `${voiceId}:${position.note.tieGroup}`;
          tieContinuation = seenTieGroups.has(key);
          seenTieGroups.add(key);
        }
        drafts.push({
          id: `natural-progress-${position.index}`,
          index: position.index,
          voiceId,
          x: position.x,
          top: position.y + geometry.offsetY,
          width: geometry.width,
          height: geometry.height,
          rx: geometry.rx,
          startBeat,
          endBeat,
          measureNumber: measureLayout.measure.number,
          isTie: position.note.type === 'tie' || tieContinuation,
        });
      });
    });
  });

  // 音符与其后的延音线视为同一持续时值，整组使用同一色系。
  const toneById = new Map<string, NaturalProgressTone>();
  const byVoice = new Map<VoiceId, typeof drafts>();
  drafts.forEach(draft => {
    const list = byVoice.get(draft.voiceId);
    if (list) list.push(draft);
    else byVoice.set(draft.voiceId, [draft]);
  });
  byVoice.forEach(voiceDrafts => {
    const sorted = [...voiceDrafts].sort((a, b) => a.startBeat - b.startBeat);
    let index = 0;
    while (index < sorted.length) {
      let total = sorted[index].endBeat - sorted[index].startBeat;
      let end = index + 1;
      while (
        end < sorted.length
        && sorted[end].isTie
        && Math.abs(sorted[end].startBeat - sorted[end - 1].endBeat) <= PROGRESS_EPSILON
      ) {
        total += sorted[end].endBeat - sorted[end].startBeat;
        end += 1;
      }
      const tone = naturalProgressToneForBeats(total);
      for (let cursor = index; cursor < end; cursor += 1) toneById.set(sorted[cursor].id, tone);
      index = end;
    }
  });

  return drafts.map(draft => ({
    id: draft.id,
    index: draft.index,
    voiceId: draft.voiceId,
    x: draft.x,
    top: draft.top,
    width: draft.width,
    height: draft.height,
    rx: draft.rx,
    startBeat: draft.startBeat,
    endBeat: draft.endBeat,
    measureNumber: draft.measureNumber,
    tone: toneById.get(draft.id) ?? naturalProgressToneForBeats(draft.endBeat - draft.startBeat),
  }));
}

/** 同一声部中时间上紧随当前元素的下一个元素。 */
export function findFollowProgressItem(
  items: readonly NaturalProgressItem[],
  item: NaturalProgressItem,
  excludedIds?: ReadonlySet<string>,
): NaturalProgressItem | undefined {
  let next: NaturalProgressItem | undefined;
  for (const candidate of items) {
    if (candidate.voiceId !== item.voiceId) continue;
    if (excludedIds?.has(candidate.id)) continue;
    if (candidate.startBeat < item.endBeat - PROGRESS_EPSILON) continue;
    if (!next || candidate.startBeat < next.startBeat - PROGRESS_EPSILON) next = candidate;
  }
  return next;
}

/**
 * 当前播放元素与它后面的最多 3 个等待元素：
 * - 当前元素按 writtenBeat 计算填充比例；
 * - 每个声部向后取最多 3 个等待元素，依次使用 60%、40%、20% 透明度；
 * - 无播放位置时全部隐藏；曲末停在最后一个元素上且无等待元素。
 */
export function resolveNaturalProgressFrame(
  items: readonly NaturalProgressItem[],
  writtenBeat: number | null,
): NaturalProgressFrame {
  if (writtenBeat === null || items.length === 0) {
    return { active: [], waiting: [] };
  }
  let activeItems = items.filter(item => (
    writtenBeat >= item.startBeat - PROGRESS_EPSILON
    && writtenBeat < item.endBeat - PROGRESS_EPSILON
  ));
  if (activeItems.length === 0) {
    const last = items[items.length - 1];
    if (last && writtenBeat >= last.endBeat - PROGRESS_EPSILON) activeItems = [last];
    else return { active: [], waiting: [] };
  }
  const activeIds = new Set(activeItems.map(item => item.id));
  const waiting = new Map<string, number>();
  activeItems.forEach(item => {
    let cursor = item;
    for (let depth = 0; depth < NATURAL_PROGRESS_WAITING_OPACITIES.length; depth += 1) {
      const next = findFollowProgressItem(items, cursor, activeIds);
      if (!next) break;
      if (!waiting.has(next.id)) waiting.set(next.id, NATURAL_PROGRESS_WAITING_OPACITIES[depth]);
      cursor = next;
    }
  });
  return {
    active: activeItems.map(item => {
      const span = item.endBeat - item.startBeat;
      const progress = span > 0
        ? Math.min(1, Math.max(0, (writtenBeat - item.startBeat) / span))
        : 0;
      return { id: item.id, progress };
    }),
    waiting: [...waiting].map(([id, opacity]) => ({ id, opacity })),
  };
}

/**
 * 自然排版开启音符进度条时，为有歌词的谱行补足进度条与歌词之间的垂直间距。
 * 只调整歌词 y 坐标与画布高度；音符坐标保持不变。
 */
export function spaceNaturalNoteProgressLayout(layout: ScoreLayout, noteFontSize: number): ScoreLayout {
  const lyricFontSize = noteFontSize * 0.85;
  const geometry = layoutProgressGeometry(layout, noteFontSize);
  let changed = false;
  let maxShift = 0;
  const lines = layout.lines.map((line, lineIndex) => {
    const allMeasures = [...line.measures, ...(line.secondaryMeasures ?? [])];
    let maxBarBottom = -Infinity;
    allMeasures.forEach(measureLayout => {
      measureLayout.notes.forEach(position => {
        if (durationInBeats(position.note) <= 0) return;
        maxBarBottom = Math.max(maxBarBottom, position.y + geometry.offsetY + geometry.height);
      });
    });
    if (!Number.isFinite(maxBarBottom)) return line;
    const lyricPositions = allMeasures.flatMap(measureLayout => measureLayout.lyrics ?? [])
      .filter(lyric => !lyric.isPlaceholder);
    if (lyricPositions.length === 0) return line;
    const minLyricTop = Math.min(...lyricPositions.map(lyric => lyric.y - lyricFontSize * 0.95));
    const requiredShift = Math.max(0, Math.ceil(maxBarBottom + 2 - minLyricTop));
    if (requiredShift <= 0) return line;
    // 非末行不把歌词推入下一行；末行没有下一行限制，位移后由画布高度补足。
    const nextLineTop = layout.lines[lineIndex + 1]?.y;
    const maxLyricBottom = Math.max(...lyricPositions.map(lyric => lyric.y));
    const availableShift = nextLineTop === undefined
      ? requiredShift
      : Math.max(0, Math.floor(nextLineTop - lyricFontSize * 0.45 - maxLyricBottom));
    const shift = Math.min(requiredShift, availableShift);
    if (shift <= 0) return line;
    changed = true;
    maxShift = Math.max(maxShift, shift);
    const shiftMeasures = (measures: readonly MeasureLayout[]) => measures.map(measureLayout => (
      measureLayout.lyrics
        ? {
          ...measureLayout,
          lyrics: measureLayout.lyrics.map(lyric => (
            lyric.isPlaceholder ? lyric : { ...lyric, y: lyric.y + shift }
          )),
        }
        : measureLayout
    ));
    return {
      ...line,
      measures: shiftMeasures(line.measures),
      ...(line.secondaryMeasures ? { secondaryMeasures: shiftMeasures(line.secondaryMeasures) } : {}),
    };
  });
  return changed ? { ...layout, lines, height: layout.height + maxShift } : layout;
}
