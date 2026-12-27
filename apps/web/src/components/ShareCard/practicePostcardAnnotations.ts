import { createNoteMetrics, durationInBeats, getMeasureTimeSignatures, timeXAt } from '@hh-jianpu/core';
import type { Measure, MeasureLayout, NotePosition, Score, ScoreLayout, TimeSignature } from '@hh-jianpu/core';
import { createRhythmBeats, rhythmBeatDrawing, solfegeLabel } from '../../features/time-score/annotations';
import { postcardStaffBounds } from '../Player/result-templates/postcardLyrics';

export const PRACTICE_SOLFEGE_FONT_SIZE = 18;
export const PRACTICE_SOLFEGE_SPACE = 24;
const PRACTICE_RHYTHM_DEPTH = 14;
export const PRACTICE_RHYTHM_SPACE = 18;
const PRACTICE_RHYTHM_LIFT = 4;
export const PRACTICE_RHYTHM_STROKE_WIDTH = 2.4;
export const PRACTICE_RHYTHM_REST_STROKE_WIDTH = 1.8;

export const PRACTICE_ANNOTATION_OPTIONS = [
  { key: 'showSolfege', label: '唱名' },
  { key: 'showRhythm', label: '节奏线' },
] as const;

export interface PracticeAnnotationOptions {
  readonly showSolfege?: boolean;
  readonly showRhythm?: boolean;
}

export interface PracticeRhythmContinuation {
  readonly upper: boolean;
  readonly lower: boolean;
}

export function practiceRhythmContinuation(score: Score, measureIndex: number): PracticeRhythmContinuation {
  const startsWithTie = (measure: Measure | undefined) =>
    measure?.notes.find(note => durationInBeats(note) > 0)?.type === 'tie';
  return {
    upper: startsWithTie(score.measures[measureIndex]),
    lower: startsWithTie(score.secondaryVoice?.measures[measureIndex]),
  };
}

function timedNotes(measure: MeasureLayout, continues: boolean) {
  const notes: NotePosition[] = [];
  let beat = 0;
  for (const position of measure.notes) {
    const durationBeats = durationInBeats(position.note);
    if (durationBeats <= 0) continue;
    notes.push({ ...position, startBeat: beat, durationBeats });
    beat += durationBeats;
  }
  return { notes, duration: beat, continues };
}

function drawMeasureRhythm(
  measure: MeasureLayout,
  lower: MeasureLayout | undefined,
  signature: TimeSignature,
  continuation: PracticeRhythmContinuation,
) {
  const voices = [timedNotes(measure, continuation.upper)];
  if (lower) voices.push(timedNotes(lower, continuation.lower));
  const duration = Math.max(...voices.map(voice => voice.duration));
  const positions = new Map<number, number>();
  for (const { notes } of voices) {
    for (const { startBeat, x } of notes) {
      if (startBeat !== undefined && !positions.has(startBeat)) positions.set(startBeat, x);
    }
  }
  if (!positions.size) return [];
  positions.set(duration, measure.x + measure.width);
  const anchors = [...positions].sort(([first], [second]) => first - second);

  // 跨拍长音或没有新音符的拍点，按相邻音符的拍位插值找到对应横坐标。
  const time = measure.timeGeometry;
  const xAt = (beat: number) => {
    if (time) return timeXAt(time, time.startBeat + beat);
    const right = anchors.findIndex(([anchor]) => anchor >= beat);
    if (right === 0) return anchors[0][1];
    if (right < 0) return anchors[anchors.length - 1][1];
    const [endBeat, endX] = anchors[right];
    const [startBeat, startX] = anchors[right - 1];
    return startX + (endX - startX) * (beat - startBeat) / (endBeat - startBeat);
  };
  const unit = 4 / signature.beatValue;

  // 拍首、拍尾及拍内箭头都使用明信片居中后的坐标。
  const beats = createRhythmBeats(voices, { startBeat: 0, endBeat: duration, unit, xAt });
  const anchorsAt = time ? time.anchors?.map(point => point.beat - time.startBeat) : anchors.map(([beat]) => beat);
  return beats.map(beat => ({
    start: beat.start,
    ...rhythmBeatDrawing({
      ...beat, xAt,
      anchorPhases: anchorsAt?.filter(point => point > beat.start && point < beat.end)
        .map(point => (point - beat.start) / unit),
    }, { depth: PRACTICE_RHYTHM_DEPTH, arrowSize: 10 }),
  }));
}

export function createPracticeRhythm(score: Score, layout: ScoreLayout, followingPage?: PracticeRhythmContinuation) {
  const signatures = getMeasureTimeSignatures(score.measures, score.metadata.timeSignature);
  const byNumber = new Map(score.measures.map((measure, index) => [measure.number, index]));
  return layout.lines.flatMap(line => line.measures.flatMap((measure, index) => {
    const number = measure.measure.number;
    const scoreIndex = byNumber.get(number);
    if (scoreIndex === undefined) return [];
    const followingIndex = scoreIndex + 1;
    const continuation = followingIndex === score.measures.length && followingPage
      ? followingPage : practiceRhythmContinuation(score, followingIndex);
    const beats = drawMeasureRhythm(measure, line.secondaryMeasures?.[index], signatures[scoreIndex], continuation);
    return [{ number, y: line.y + line.height - PRACTICE_RHYTHM_SPACE - PRACTICE_RHYTHM_LIFT, beats }];
  }));
}

export function createPracticeSolfege(layout: ScoreLayout, noteSize: number, slurHeadroom: number) {
  const { grace } = createNoteMetrics(noteSize);
  return layout.lines.flatMap(line =>
    [line.measures, ...(line.secondaryMeasures?.length ? [line.secondaryMeasures] : [])].flatMap(measures => {
      const y = postcardStaffBounds(measures, noteSize, slurHeadroom).top - 3;
      return measures.flatMap(measure => measure.notes.flatMap(position => {
        const label = solfegeLabel(position.note);
        if (!label) return [];
        const x = position.note.type === 'note' && position.note.isGrace ? position.x + grace.offsetX : position.x;
        return [{ index: position.index, label, x, y }];
      }));
    }));
}
