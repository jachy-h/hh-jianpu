import { createNoteMetrics, folkLayout, getMeasureTimeSignatures, timeXAt } from '@hh-jianpu/core';
import type { MeasureLayout, NoteElement, NotePosition, PlaybackPosition, Score, ScoreLayout } from '@hh-jianpu/core';

import { SOLFEGE_ACCIDENTALS, SOLFEGE_SYLLABLES } from './syllables';
export const SOLFEGE_LIFT = 0;
export const SOLFEGE_FONT_SIZE = 16;
const SOLFEGE_SPACE = 14;

/** 全谱统一唱名到数字中心的距离，为最高的音点与装饰音留白。 */
export function solfegeDistance(notes: readonly NotePosition[], fontSize: number) {
  const normal = createNoteMetrics(fontSize);
  const grace = createNoteMetrics(Math.max(10, fontSize - 6));
  let distance = normal.glyphTop;
  for (const { note, compact } of notes) {
    if (note.type !== 'note') continue;
    const metrics = note.isGrace ? grace : compact ? createNoteMetrics(compact.fontSize) : normal;
    const octave = metrics.octaveDot;
    const top = Math.max(metrics.glyphTop,
      note.octave > 0 ? octave.upOffset + (note.octave - 1) * octave.step + octave.radius : 0,
      note.trillType ? metrics.trill.topOffset : 0,
      note.articulation === 'staccatissimo' ? metrics.articulation.topOffset : 0);
    distance = Math.max(distance, top - (note.isGrace ? normal.grace.offsetY : 0));
  }
  return distance + 3 + SOLFEGE_LIFT;
}

export function solfegeBaseline(row: MeasureLayout[], distance: number) {
  const first = row.find(measure => measure.notes.length)?.notes[0];
  return first ? first.y - distance : Infinity;
}

export const SOLFEGE_ROW_STEP = 24;
export const RHYTHM_SPACE = 39;
export const RHYTHM_DEPTH = 18;
export const RHYTHM_TOP_GAP = 12;
const BEAT_EPSILON = 1e-8;

export function solfegeLabel(note: NoteElement): string | undefined {
  if (note.type !== 'note') return undefined;
  const syllable = SOLFEGE_SYLLABLES[note.pitch - 1];
  return syllable && (note.accidental ? syllable + SOLFEGE_ACCIDENTALS[note.accidental] : syllable);
}

/** 在每个声部上方预留唱名空间，并在整行下方预留节奏线空间。 */
export function spaceAnnotations(base: ScoreLayout, solfege: boolean, rhythm: boolean, rhythmCursorSpace = 0, score?: Score, fontSize = 24): ScoreLayout {
  if (!solfege && !rhythm) return base;

  const noteMap = new Map<number, NotePosition>();
  const folkOffsets = new Map<number, number>();
  const distance = solfege ? solfegeDistance(base.allNotes, fontSize) : 0;
  const headroom = (row: MeasureLayout[]) => {
    if (!solfege) return 0;
    const raised = row.some(m => m.notes.some(n => n.compact?.raisedLabel)) ? SOLFEGE_ROW_STEP : 0;
    const bottom = solfegeBaseline(row, distance) - raised - SOLFEGE_FONT_SIZE - 4;
    let extra = (row[0]?.y ?? 0) - bottom;
    for (const measure of row) {
      for (const { note, index, y, compact } of measure.notes) {
        if (note.type !== 'note' || !note.folk?.length) continue;
        const size = note.isGrace ? Math.max(10, fontSize - 6) : compact?.fontSize ?? fontSize;
        const marks = folkLayout(note, size);
        // 按旋转后的文字外沿整体移动，保留指法、弓法的相对位置。
        const bounds = marks.map(mark => {
          const angle = mark.angle * Math.PI / 180;
          const half = mark.size * (Math.abs(Math.cos(angle)) + mark.name.length * Math.abs(Math.sin(angle))) / 2;
          return { top: mark.y - half, bottom: mark.y + half };
        });
        const shift = bottom - y - Math.max(...bounds.map(b => b.bottom));
        folkOffsets.set(index, shift);
        extra = Math.max(extra, ...bounds.map(b => measure.y - y - shift - b.top + 4));
      }
    }
    return Math.max(raised, extra - SOLFEGE_SPACE);
  };
  const shiftRow = (measures: MeasureLayout[], offset: number, labelHeadroom: number): MeasureLayout[] => measures.map(measure => ({
    ...measure,
    y: measure.y + offset,
    ...(labelHeadroom > 0 && { labelHeadroom }),
    notes: measure.notes.map(note => {
      const shifted = { ...note, y: note.y + offset, folkOffsetY: folkOffsets.get(note.index) };
      noteMap.set(note.index, shifted);
      return shifted;
    }),
    lyrics: measure.lyrics?.map(lyric => ({ ...lyric, y: lyric.y + offset })),
  }));

  let offset = 0;
  const labelSpace = solfege ? SOLFEGE_SPACE : 0;
  const initial = score?.metadata.timeSignature;
  const signatures = score && initial ? getMeasureTimeSignatures(score.measures, initial) : [];
  const byNumber = new Map(score?.measures.map((m, i) => [m.number, signatures[i]]));
  const lines = base.lines.map((line, index) => {
    const first = line.measures[0];
    const meter = first && byNumber.get(first.measure.number);
    const changed = line.measures.some(m => m.measure.timeSignatureChange)
      || (meter && initial && (meter.beats !== initial.beats || meter.beatValue !== initial.beatValue));
    // 唱名上方另留一行拍号，不能占用上一行的数字或节奏线区域。
    const meterSpace = solfege && changed ? 24 + Math.ceil(fontSize * 0.5) : 0;
    const upperHeadroom = headroom(line.measures);
    const lowerHeadroom = line.secondaryMeasures ? headroom(line.secondaryMeasures) : 0;
    const upperOffset = offset + labelSpace + meterSpace + upperHeadroom;
    const extraVoiceSpace = line.secondaryMeasures ? labelSpace + lowerHeadroom : 0;
    offset = upperOffset + extraVoiceSpace + (rhythm ? RHYTHM_SPACE : 0);
    if (rhythm && index < base.lines.length - 1) offset += rhythmCursorSpace;
    return {
      ...line,
      y: line.y + upperOffset,
      height: line.height + extraVoiceSpace,
      measures: shiftRow(line.measures, upperOffset, upperHeadroom),
      secondaryMeasures: line.secondaryMeasures && shiftRow(line.secondaryMeasures, upperOffset + extraVoiceSpace, lowerHeadroom),
    };
  });
  return {
    ...base,
    lines,
    height: base.height + offset,
    allNotes: base.allNotes.map(note => noteMap.get(note.index) ?? note),
  };
}

interface RhythmArrow {
  readonly phase: number;
  readonly rest: boolean;
}

export interface RhythmBeat {
  readonly start: number;
  readonly end: number;
  readonly x1: number;
  readonly x2: number;
  readonly phase: number;
  readonly arrows: RhythmArrow[];
  readonly xAt?: (beat: number) => number;
  readonly anchorPhases?: readonly number[];
}

export interface RhythmMeasure {
  readonly number: number;
  readonly y: number;
  readonly beats: RhythmBeat[];
}

interface RhythmEvent {
  end: number;
  readonly rest: boolean;
}

function rhythmEvents(notes: readonly NotePosition[]): RhythmEvent[] {
  const events: RhythmEvent[] = [];
  for (const { note, startBeat, durationBeats } of notes) {
    if (startBeat === undefined || !durationBeats) continue;
    const end = startBeat + durationBeats;
    const previous = events[events.length - 1];
    if (note.type === 'tie' && previous?.end === startBeat) {
      previous.end = end;
    } else {
      events.push({ end, rest: note.type === 'rest' });
    }
  }
  return events;
}

interface RhythmScale {
  readonly startBeat: number;
  readonly endBeat: number;
  readonly unit: number;
  readonly xAt: (beat: number) => number;
}

interface RhythmVoice {
  readonly notes: readonly NotePosition[];
  readonly continues?: boolean;
}

/** 每拍先落后抬，延音线合并到前音，只在整个时值末端画箭头。 */
export function createRhythmBeats(voices: readonly RhythmVoice[], { startBeat, endBeat, unit, xAt }: RhythmScale): RhythmBeat[] {
  if (!Number.isFinite(unit) || unit <= 0 || endBeat <= startBeat) return [];
  const beats: RhythmBeat[] = Array.from({ length: Math.ceil((endBeat - startBeat) / unit) }, (_, index) => {
    const start = startBeat + index * unit;
    const end = Math.min(start + unit, endBeat);
    return { start, end, x1: xAt(start), x2: xAt(end), phase: (end - start) / unit, arrows: [] };
  });

  const ends = new Map<number, boolean>();
  for (const { notes, continues } of voices) {
    for (const { end, rest } of rhythmEvents(notes)) {
      if (continues && end === endBeat) continue;
      // 联谱中发声音符与休止同时结束时，只保留实心箭头。
      ends.set(end, rest && ends.get(end) !== false);
    }
  }
  for (const [end, rest] of [...ends].sort(([a], [b]) => a - b)) {
    const beat = beats[Math.ceil((end - startBeat) / unit - BEAT_EPSILON) - 1];
    if (beat) beat.arrows.push({ phase: Math.min(beat.phase, (end - beat.start) / unit), rest });
  }
  return beats;
}

export function createRhythmMeasures(score: Score, layout: ScoreLayout): RhythmMeasure[] {
  const signatures = getMeasureTimeSignatures(score.measures, score.metadata.timeSignature);
  const signaturesByNumber = new Map(score.measures.map((measure, index) => [measure.number, signatures[index]]));

  return layout.lines.flatMap(line => line.measures.flatMap((measure, index) => {
    const number = measure.measure.number;
    const time = measure.timeGeometry;
    const signature = signaturesByNumber.get(number);
    if (!time || !signature || time.endBeat <= time.startBeat) return [];

    const unit = 4 / signature.beatValue;
    const beatWidth = time.pixelsPerBeat * unit;
    if (!Number.isFinite(beatWidth) || beatWidth < 1) return [];
    const lower = line.secondaryMeasures?.[index]?.notes ?? [];
    // 时值排版：每拍宽度等于实际时值对应的时值坐标宽度，相邻拍首尾相接。
    const xAt = (beat: number) => timeXAt(time, beat);
    const beats = createRhythmBeats([{ notes: measure.notes }, { notes: lower }], {
      startBeat: time.startBeat, endBeat: time.endBeat, unit, xAt,
    });
    const anchors = time.anchors;
    const mappedBeats = anchors ? beats.map(beat => ({
      ...beat,
      xAt,
      anchorPhases: anchors.filter(anchor => anchor.beat > beat.start && anchor.beat < beat.end)
        .map(anchor => (anchor.beat - beat.start) / unit),
    })) : beats;
    return [{ number, y: line.y + line.height + RHYTHM_TOP_GAP, beats: mappedBeats }];
  }));
}

const depthAt = (phase: number) => RHYTHM_DEPTH * (1 - Math.abs(2 * phase - 1));

/** 把连续播放拍点投到折线上，上下两条斜边使用相同的时值比例。 */
export function rhythmBallPosition(beat: RhythmBeat, writtenBeat: number) {
  const progress = Math.max(0, Math.min(1, (writtenBeat - beat.start) / (beat.end - beat.start)));
  return {
    x: beat.xAt ? beat.xAt(beat.start + (beat.end - beat.start) * progress) : beat.x1 + (beat.x2 - beat.x1) * progress,
    y: depthAt(progress * beat.phase),
  };
}

interface RhythmDrawingOptions {
  readonly xAt?: (writtenBeat: number) => number;
  readonly depth?: number;
  readonly arrowSize?: number;
}

/** 箭尖沿进入折点的方向。传入自然谱面的横坐标时，每个标记仍落在路径上。 */
export function rhythmBeatDrawing(beat: RhythmBeat, options: RhythmDrawingOptions = {}) {
  const { xAt = beat.xAt, depth = RHYTHM_DEPTH, arrowSize = 11 } = options;
  const pointAt = (phase: number) => ({
    x: xAt ? xAt(beat.start + (beat.end - beat.start) * phase / beat.phase)
      : beat.x1 + (beat.x2 - beat.x1) * phase / beat.phase,
    y: depthAt(phase) * depth / RHYTHM_DEPTH,
  });
  const phases = [...new Set([0, Math.min(0.5, beat.phase), beat.phase, ...beat.arrows.map(arrow => arrow.phase), ...(beat.anchorPhases ?? [])])]
    .sort((a, b) => a - b);
  const points = phases.map(pointAt);
  const path = points.map(({ x, y }, index) => `${index === 0 ? 'M' : 'L'} ${x} ${y}`).join(' ');
  const fullSlopeLength = Math.hypot((beat.x2 - beat.x1) / beat.phase, depth * 2);
  const arrows = beat.arrows.flatMap(arrow => {
    const index = phases.indexOf(arrow.phase);
    if (index <= 0) return [];
    const tip = points[index];
    const previous = points[index - 1];
    const length = Math.hypot(tip.x - previous.x, tip.y - previous.y);
    if (length === 0) return [];
    const dx = (tip.x - previous.x) / length;
    const dy = (tip.y - previous.y) / length;
    const available = xAt ? length : (arrow.phase > 0.5 ? 0.5 : arrow.phase) * fullSlopeLength;
    const size = Math.min(arrowSize, available);
    const baseX = tip.x - dx * size;
    const baseY = tip.y - dy * size;
    const half = size * 0.43;
    return [{
      ...arrow,
      points: `${tip.x},${tip.y} ${baseX - dy * half},${baseY + dx * half} ${baseX + dy * half},${baseY - dx * half}`,
    }];
  });
  return { path, arrows };
}

export function activeRhythmBeat(measure: RhythmMeasure, position: PlaybackPosition | null): number {
  if (position?.measureNumber !== measure.number) return -1;
  return measure.beats.findIndex(beat => beat.start <= position.writtenBeat && position.writtenBeat < beat.end);
}
