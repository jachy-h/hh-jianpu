import { getMeasureTimeSignatures } from '@hh-jianpu/core';
import type { MeasureLayout, NoteElement, NotePosition, PlaybackPosition, Score, ScoreLayout } from '@hh-jianpu/core';

const SOLFEGE = ['do', 're', 'mi', 'fa', 'sol', 'la', 'si'];
const ACCIDENTALS = { sharp: '♯', flat: '♭', natural: '♮' };
const SOLFEGE_SPACE = 24;
const RHYTHM_SPACE = 39;
export const RHYTHM_DEPTH = 18;
const BEAT_EPSILON = 1e-8;

export function solfegeLabel(note: NoteElement): string | undefined {
  if (note.type !== 'note') return undefined;
  const syllable = SOLFEGE[note.pitch - 1];
  return syllable && (note.accidental ? syllable + ACCIDENTALS[note.accidental] : syllable);
}

/** 在每个声部上方预留唱名空间，并在整行下方预留节奏线空间。 */
export function spaceAnnotations(base: ScoreLayout, solfege: boolean, rhythm: boolean): ScoreLayout {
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
  const lines = base.lines.map(line => {
    const upperOffset = offset + labelSpace;
    const extraVoiceSpace = line.secondaryMeasures ? labelSpace : 0;
    offset = upperOffset + extraVoiceSpace + (rhythm ? RHYTHM_SPACE : 0);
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

/** 每拍先落后抬，延音线合并到前音，只在整个时值末端画箭头。 */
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
    const xAt = (beat: number) => time.originX + (beat - time.startBeat) * time.pixelsPerBeat;
    const beats: RhythmBeat[] = Array.from({ length: Math.ceil((time.endBeat - time.startBeat) / unit) }, (_, index) => {
      const start = time.startBeat + index * unit;
      const end = Math.min(start + unit, time.endBeat);
      return { start, end, x1: xAt(start), x2: xAt(end), phase: (end - start) / unit, arrows: [] };
    });

    const lower = line.secondaryMeasures?.[index]?.notes ?? [];
    const events = [...rhythmEvents(measure.notes), ...rhythmEvents(lower)];
    const ends = new Map<number, boolean>();
    for (const { end, rest } of events) {
      // 联谱中发声音符与休止同时结束时，只保留实心箭头。
      ends.set(end, rest && ends.get(end) !== false);
    }
    for (const [end, rest] of [...ends].sort(([a], [b]) => a - b)) {
      const beat = beats[Math.ceil((end - time.startBeat) / unit - BEAT_EPSILON) - 1];
      if (beat) beat.arrows.push({ phase: Math.min(beat.phase, (end - beat.start) / unit), rest });
    }

    return [{ number, y: line.y + line.height + 12, beats }];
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

/** 箭尖的角度使用终点所在斜边，落在折点时沿进入折点的方向。 */
export function rhythmBeatDrawing(beat: RhythmBeat) {
  const x = beat.x1;
  const width = beat.x2 - x;
  const fullWidth = width / beat.phase;
  const peak = beat.phase > 0.5 ? ` L ${x + fullWidth / 2} ${RHYTHM_DEPTH}` : '';
  const path = `M ${x} 0${peak} L ${beat.x2} ${depthAt(beat.phase)}`;
  const arrows = beat.arrows.map(arrow => {
    const tipX = x + arrow.phase * fullWidth;
    const tipY = depthAt(arrow.phase);
    const direction = arrow.phase <= 0.5 + BEAT_EPSILON ? 1 : -1;
    const slope = direction * RHYTHM_DEPTH * 2;
    const length = Math.hypot(fullWidth, slope);
    const dx = fullWidth / length;
    const dy = slope / length;
    const size = Math.min(11, (arrow.phase > 0.5 ? 0.5 : arrow.phase) * length);
    const baseX = tipX - dx * size;
    const baseY = tipY - dy * size;
    const half = size * 0.43;
    return {
      ...arrow,
      points: `${tipX},${tipY} ${baseX - dy * half},${baseY + dx * half} ${baseX + dy * half},${baseY - dx * half}`,
    };
  });
  return { path, arrows };
}

export function activeRhythmBeat(measure: RhythmMeasure, position: PlaybackPosition | null): number {
  if (position?.measureNumber !== measure.number) return -1;
  return measure.beats.findIndex(beat => beat.start <= position.writtenBeat && position.writtenBeat < beat.end);
}
