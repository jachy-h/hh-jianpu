import type { BeatNote } from './types';

/** 一拍内部的音符数；2/4、3/4、4/4 中分别对应四分、八分、三连音、十六分。默认每拍一个音符。 */
export const DEFAULT_BEAT_NOTES: readonly BeatNote[] = [1, 1, 1, 1, 1, 1];

export const createDefaultBeatNotes = (beatsPerBar: number): BeatNote[] =>
  Array.from({ length: Math.max(1, beatsPerBar) }, () => 1 as BeatNote);

export const normalizeBeatNote = (value: number): BeatNote =>
  value === 2 || value === 3 || value === 4 ? value : 1;

export const normalizeBeatNotes = (
  values: readonly number[],
  beatsPerBar: number,
): BeatNote[] =>
  Array.from({ length: Math.max(1, beatsPerBar) }, (_, index) =>
    normalizeBeatNote(values[index] ?? 1),
  );

const mod = (value: number, length: number): number => ((value % length) + length) % length;

export const noteCountForBeat = (
  beat: number,
  beatsPerBar: number,
  beatNotes: readonly BeatNote[],
): BeatNote => {
  if (beatsPerBar <= 0) return 1;
  return normalizeBeatNote(beatNotes[mod(beat, beatsPerBar)] ?? 1);
};

export const totalNotesInBar = (
  beatNotes: readonly BeatNote[],
  limit = beatNotes.length,
): number => {
  let sum = 0;
  for (let index = 0; index < limit && index < beatNotes.length; index += 1) {
    sum += normalizeBeatNote(beatNotes[index] ?? 1);
  }
  return sum;
};

export const notesBeforeBeat = (
  beatIndex: number,
  beatNotes: readonly BeatNote[],
): number => {
  let sum = 0;
  for (let index = 0; index < beatIndex && index < beatNotes.length; index += 1) {
    sum += normalizeBeatNote(beatNotes[index]);
  }
  return sum;
};

export interface NoteFrame {
  readonly positionBeats: number;
  readonly beat: number;
  readonly beatIndex: number;
  readonly barIndex: number;
  /** 当前拍内的连续相位，0–1。 */
  readonly phase: number;
  readonly beatNote: BeatNote;
  /** 当前拍内第几个音符，从 0 开始。 */
  readonly noteIndex: number;
  /** 当前音符内的相位，0–1。 */
  readonly notePhase: number;
  /** 从小节起点开始累计的绝对音符序号，用于逐音符触发落地反馈。 */
  readonly absoluteNote: number;
}

/** 把连续拍位置解析成“第几拍、拍内第几个音符、音符内相位”。 */
export const resolveNoteFrame = (
  positionBeats: number,
  beatsPerBar: number,
  beatNotes: readonly BeatNote[],
): NoteFrame => {
  const safeBars = Math.max(1, beatsPerBar);
  const q = Math.max(0, positionBeats);
  const beat = Math.floor(q);
  const beatIndex = mod(beat, safeBars);
  const beatNote = noteCountForBeat(beat, safeBars, beatNotes);
  const phase = q - beat;
  const rawNote = Math.floor(phase * beatNote);
  const noteIndex = Math.min(beatNote - 1, Math.max(0, rawNote));
  const notePhase = Math.max(0, phase * beatNote - noteIndex);
  const barIndex = Math.floor(beat / safeBars);
  const absoluteNote =
    barIndex * totalNotesInBar(beatNotes, safeBars) +
    notesBeforeBeat(beatIndex, beatNotes) +
    noteIndex;
  return {
    positionBeats: q,
    beat,
    beatIndex,
    barIndex,
    phase,
    beatNote,
    noteIndex,
    notePhase,
    absoluteNote,
  };
};
