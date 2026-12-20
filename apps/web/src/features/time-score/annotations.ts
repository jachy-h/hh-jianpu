import { getMeasureTimeSignatures } from '@hh-jianpu/core';
import type { MeasureLayout, NoteElement, NotePosition, PlaybackPosition, Score, ScoreLayout } from '@hh-jianpu/core';

const SOLFEGE = ['do', 're', 'mi', 'fa', 'sol', 'la', 'si'];
const ACCIDENTALS = { sharp: '♯', flat: '♭', natural: '♮' };
const SOLFEGE_SPACE = 14;
export const RHYTHM_SPACE = 39;
export const RHYTHM_DEPTH = 18;
export const RHYTHM_TOP_GAP = 12;
const BEAT_EPSILON = 1e-8;

export function solfegeLabel(note: NoteElement): string | undefined {
  if (note.type !== 'note') return undefined;
  const syllable = SOLFEGE[note.pitch - 1];
  return syllable && (note.accidental ? syllable + ACCIDENTALS[note.accidental] : syllable);
}

/** 在每个声部上方预留唱名空间，并在整行下方预留节奏线空间。 */
export function spaceAnnotations(base: ScoreLayout, solfege: boolean, rhythm: boolean, rhythmCursorSpace = 0, score?: Score, fontSize = 24): ScoreLayout {
  if (!solfege && !rhythm) return base;

  const noteMap = new Map<number, NotePosition>();
  const shiftRow = (measures: MeasureLayout[], offset: number): MeasureLayout[] => measures.map(measure => ({
    ...measure,
    y: measure.y + offset,
    notes: measure.notes.map(note => {
      const shifted = { ...note, y: note.y + offset };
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
    const upperOffset = offset + labelSpace + meterSpace;
    const extraVoiceSpace = line.secondaryMeasures ? labelSpace : 0;
    offset = upperOffset + extraVoiceSpace + (rhythm ? RHYTHM_SPACE : 0);
    if (rhythm && index < base.lines.length - 1) offset += rhythmCursorSpace;
    return {
      ...line,
      y: line.y + upperOffset,
      height: line.height + extraVoiceSpace,
      measures: shiftRow(line.measures, upperOffset),
      secondaryMeasures: line.secondaryMeasures && shiftRow(line.secondaryMeasures, upperOffset + extraVoiceSpace),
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

export function createRhythmMeasures(score: Score, layout: ScoreLayout, fontSize = 18): RhythmMeasure[] {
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
    const notes = [...measure.notes, ...lower].filter(note => note.startBeat !== undefined && (note.durationBeats ?? 0) > 0);
    const beats = createRhythmBeats([{ notes: measure.notes }, { notes: lower }], {
      startBeat: time.startBeat, endBeat: time.endBeat, unit, xAt: beat => beat,
    });
    // 独立拍之间留空。附点、切分或延音跨过拍界时，整组共用一条连续折线。
    let first = 0;
    for (let i = 0; i < beats.length; i++) {
      const end = beats[i].end;
      if (i + 1 < beats.length && notes.some(({ startBeat = 0, durationBeats = 0, note }) =>
        (startBeat < end - BEAT_EPSILON && startBeat + durationBeats > end + BEAT_EPSILON)
        || (note.type === 'tie' && Math.abs(startBeat - end) < BEAT_EPSILON))) continue;
      const start = beats[first].start;
      const xs = notes.filter(({ startBeat = 0 }) => startBeat >= start - BEAT_EPSILON && startBeat < end - BEAT_EPSILON)
        .map(note => note.x);
      if (!xs.length) xs.push(time.originX + (start - time.startBeat) * time.pixelsPerBeat);
      const padding = Math.min(fontSize * 0.3, beatWidth * 0.4);
      const left = Math.max(measure.x, Math.min(...xs) - padding);
      const right = Math.min(measure.x + measure.width, Math.max(...xs) + padding);
      const xAt = (beat: number) => left + (right - left) * (beat - start) / (end - start);
      for (let j = first; j <= i; j++) {
        beats[j] = { ...beats[j], x1: xAt(beats[j].start), x2: xAt(beats[j].end) };
      }
      first = i + 1;
    }
    return [{ number, y: line.y + line.height + RHYTHM_TOP_GAP, beats }];
  }));
}

const depthAt = (phase: number) => RHYTHM_DEPTH * (1 - Math.abs(2 * phase - 1));

/** 把连续播放拍点投到折线上，上下两条斜边使用相同的时值比例。 */
export function rhythmBallPosition(beat: RhythmBeat, writtenBeat: number) {
  const progress = Math.max(0, Math.min(1, (writtenBeat - beat.start) / (beat.end - beat.start)));
  return {
    x: beat.x1 + (beat.x2 - beat.x1) * progress,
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
  const { xAt, depth = RHYTHM_DEPTH, arrowSize = 11 } = options;
  const pointAt = (phase: number) => ({
    x: xAt ? xAt(beat.start + (beat.end - beat.start) * phase / beat.phase)
      : beat.x1 + (beat.x2 - beat.x1) * phase / beat.phase,
    y: depthAt(phase) * depth / RHYTHM_DEPTH,
  });
  const phases = [...new Set([0, Math.min(0.5, beat.phase), beat.phase, ...beat.arrows.map(arrow => arrow.phase)])]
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
