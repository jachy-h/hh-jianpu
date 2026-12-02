import type { ScoreLayout, NotePosition } from '@hh-jianpu/core';

export interface IntroSegment {
  readonly voiceId?: 'upper' | 'lower';
  readonly group: number;
  readonly line: number;
  readonly notes: readonly NotePosition[];
  /** 左括号路径。 */
  readonly openPath: string;
  /** 右括号路径。 */
  readonly closePath: string;
}

/**
 * 按行生成前奏小括号。
 *
 * 源码用方括号 `[]` 分组，谱面渲染为圆括号。跨行的前奏在每一行独立成对，
 * 避免从行尾斜穿到下一行。
 */
export function createIntroSegments(layout: ScoreLayout, fontSize: number): IntroSegment[] {
  const groups = new Map<string, NotePosition[]>();
  for (const note of layout.allNotes) {
    if (note.introGroup === undefined) continue;
    const key = `${note.voiceId ?? 'upper'}:${note.introGroup}`;
    const notes = groups.get(key) ?? [];
    notes.push(note);
    groups.set(key, notes);
  }

  const segments: IntroSegment[] = [];
  for (const notes of groups.values()) {
    for (const [lineIndex, line] of layout.lines.entries()) {
      const row = notes[0].voiceId === 'lower' ? line.secondaryMeasures ?? [] : line.measures;
      const lineNotes = notes.filter((note) => row.some((measure) => measure.measure.number === note.measureNumber));
      if (lineNotes.length === 0) continue;
      const first = lineNotes[0];
      const last = lineNotes[lineNotes.length - 1];
      const octaveExtent = Math.min(2, lineNotes.reduce((extent, position) => {
        const note = position.note;
        return note.type === 'note' ? Math.max(extent, Math.abs(note.octave)) : extent;
      }, 0));
      const half = fontSize * (1.1 + octaveExtent * 0.3);
      const top = first.y - half;
      const bottom = first.y + half;
      const middle = (top + bottom) / 2;
      const width = fontSize * 0.28;
      const openX = first.x - fontSize * 1.15;
      const closeX = last.x + fontSize * 1.15;
      segments.push({
        group: first.introGroup!,
        voiceId: first.voiceId,
        line: lineIndex,
        notes: lineNotes,
        openPath: `M ${openX + width},${top} Q ${openX - width},${middle} ${openX + width},${bottom}`,
        closePath: `M ${closeX - width},${top} Q ${closeX + width},${middle} ${closeX - width},${bottom}`,
      });
    }
  }
  return segments;
}
