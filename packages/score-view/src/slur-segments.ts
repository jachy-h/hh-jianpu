import { createNoteMetrics } from '@hh-jianpu/core';
import type { ScoreLayout, NotePosition } from '@hh-jianpu/core';

export interface SlurSegment {
  readonly voiceId?: 'upper' | 'lower';
  readonly group: number;
  readonly line: number;
  readonly notes: readonly NotePosition[];
  readonly path: string;
}

function createSegments(
  layout: ScoreLayout,
  fontSize: number,
  groups: ReadonlyMap<string, NotePosition[]>,
  groupOf: (note: NotePosition) => number,
): SlurSegment[] {
  const metrics = createNoteMetrics(fontSize);
  const segments: SlurSegment[] = [];
  for (const notes of groups.values()) {
    if (notes.length < 2) continue;
    for (const [lineIndex, line] of layout.lines.entries()) {
      const row = notes[0].voiceId === 'lower' ? line.secondaryMeasures ?? [] : line.measures;
      const lineNotes = notes.filter((note) => row.some((measure) => measure.measure.number === note.measureNumber));
      if (lineNotes.length === 0) continue;
      const first = lineNotes[0];
      const last = lineNotes[lineNotes.length - 1];
      const firstMeasure = row[0];
      const lastMeasure = row[row.length - 1];
      const startX = first === notes[0] ? first.x : firstMeasure.x + fontSize * 0.2;
      const endX = last === notes[notes.length - 1] ? last.x : lastMeasure.x + lastMeasure.width - fontSize * 0.2;
      // 连线贴在音符/装饰符号上方，弧高按跨度决定，而不是固定抬高 1.4em。
      const symbolTop = lineNotes.reduce((clearance, position) => {
        const note = position.note;
        if (note.type !== 'note') return clearance;
        const noteMetrics = position.compact ? createNoteMetrics(position.compact.fontSize) : metrics;
        return Math.max(
          clearance,
          note.accidental === 'sharp' || note.accidental === 'flat' ? noteMetrics.accidental.topExtent : 0,
          note.trillType ? metrics.trill.topOffset + metrics.trill.strokeWidth / 2 : 0,
          note.articulation === 'staccatissimo' ? metrics.articulation.topOffset : 0,
          note.octave > 0
            ? metrics.octaveDot.upOffset
              + (note.octave - 1) * metrics.octaveDot.step
              + metrics.octaveDot.radius
            : 0,
        );
      }, metrics.glyphTop);
      const chordY = first.y - symbolTop - metrics.slur.clearance;
      const span = Math.abs(endX - startX);
      const arcHeight = Math.min(
        metrics.slur.maxHeight,
        Math.max(metrics.slur.minHeight, span * metrics.slur.spanRatio),
      );
      segments.push({
        group: groupOf(first),
        voiceId: first.voiceId,
        line: lineIndex,
        notes: lineNotes,
        path: `M ${startX},${chordY} Q ${(startX + endX) / 2},${chordY - arcHeight * 2} ${endX},${chordY}`,
      });
    }
  }
  return segments;
}

/** 跨行圆滑线在行尾/行首延伸，避免从一行末尾斜穿到下一行。 */
export function createSlurSegments(layout: ScoreLayout, fontSize: number): SlurSegment[] {
  const groups = new Map<string, NotePosition[]>();
  for (const note of layout.allNotes) {
    if (note.slurGroup === undefined) continue;
    const key = `${note.voiceId ?? 'upper'}:${note.slurGroup}`;
    const notes = groups.get(key) ?? [];
    notes.push(note);
    groups.set(key, notes);
  }
  // 整组都已转换为同音连线时，不再在上方重复绘制圆滑线。
  for (const [key, notes] of groups) {
    if (notes.every(note => note.tieGroup !== undefined)) groups.delete(key);
  }
  return createSegments(layout, fontSize, groups, note => note.slurGroup!);
}

/** 同音连线弧段；单个括号音延续前音时也会连接两个音符。 */
export function createTieSegments(layout: ScoreLayout, fontSize: number): SlurSegment[] {
  const groups = new Map<string, NotePosition[]>();
  for (const note of layout.allNotes) {
    if (note.tieGroup === undefined) continue;
    const key = `${note.voiceId ?? 'upper'}:${note.tieGroup}`;
    const notes = groups.get(key) ?? [];
    notes.push(note);
    groups.set(key, notes);
  }
  return createSegments(layout, fontSize, groups, note => note.tieGroup!);
}
