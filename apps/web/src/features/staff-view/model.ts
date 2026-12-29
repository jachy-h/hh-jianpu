import {
  durationInBeats, getMeasureTimeSignatures, KEY_SEMITONE_OFFSET, noteToAbsoluteMidi, parse,
} from '@hh-jianpu/core';
import type { KeyName, Measure, Note, Score, TimeSignature } from '@hh-jianpu/core';

const LETTERS = ['c', 'd', 'e', 'f', 'g', 'a', 'b'];
const NATURAL_SEMITONES = [0, 2, 4, 5, 7, 9, 11];
const ACCIDENTALS = ['bb', 'b', 'n', '#', '##'] as const;
// These major keys require double sharps in their signatures. Spell each note
// at its written scale degree and show its accidentals directly instead.
const KEYS_WITHOUT_SIGNATURE = new Set<KeyName>(['D#', 'G#', 'A#']);

const DURATIONS = [
  { ticks: 48, vex: 'w', dotted: true }, { ticks: 32, vex: 'w', dotted: false },
  { ticks: 24, vex: 'h', dotted: true }, { ticks: 16, vex: 'h', dotted: false },
  { ticks: 12, vex: 'q', dotted: true }, { ticks: 8, vex: 'q', dotted: false },
  { ticks: 6, vex: '8', dotted: true }, { ticks: 4, vex: '8', dotted: false },
  { ticks: 3, vex: '16', dotted: true }, { ticks: 2, vex: '16', dotted: false },
  { ticks: 1, vex: '32', dotted: false },
] as const;

export interface StaffPitch {
  readonly key: string;
  readonly position: string;
  readonly alteration: number;
  readonly signatureAlteration: number;
  readonly midi: number;
}

export function spellStaffPitch(note: Note, key: KeyName): StaffPitch {
  const tonic = LETTERS.indexOf(key[0].toLowerCase());
  const degree = note.pitch - 1;
  const letterIndex = (tonic + degree) % 7;
  const letter = LETTERS[letterIndex];
  const octave = 4 + note.octave + Math.floor((tonic + degree) / 7);
  const keyOffset = KEY_SEMITONE_OFFSET[key];
  const midi = noteToAbsoluteMidi(note, keyOffset);
  const naturalMidi = (octave + 1) * 12 + NATURAL_SEMITONES[letterIndex];
  const alteration = midi - naturalMidi;
  const signatureAlteration = KEYS_WITHOUT_SIGNATURE.has(key) ? 0
    : noteToAbsoluteMidi({ ...note, accidental: undefined }, keyOffset) - naturalMidi;
  const accidental = alteration === 0 ? '' : ACCIDENTALS[alteration + 2];
  return { key: `${letter}${accidental ?? ''}/${octave}`, position: `${letter}/${octave}`,
    alteration, signatureAlteration, midi };
}

export interface StaffNote {
  readonly id: number;
  readonly duration: typeof DURATIONS[number];
  readonly pitch: StaffPitch | null;
  readonly accidental?: typeof ACCIDENTALS[number];
  readonly sourceIndices: readonly number[];
  readonly label?: string;
  readonly degreeNote?: Note;
  readonly beamGroup?: number;
  readonly slurGroup?: number;
  readonly tieGroup?: number;
  readonly tieFrom?: number;
  readonly short: boolean;
}

export interface StaffMeasure {
  readonly original: Measure;
  readonly meter: TimeSignature;
  readonly notes: StaffNote[];
  readonly breaths: { side?: 'start' | 'end'; after?: number }[];
}

export interface StaffModel {
  readonly score: Score;
  readonly measures: StaffMeasure[];
  readonly signature: KeyName | 'C';
}

type StaffResult = { model: StaffModel; problem?: never } | { model?: never; problem: string };

interface Segment {
  readonly measure: StaffMeasure;
  readonly parts: { index: number; ticks: number }[];
  readonly note: Note | null;
  readonly beamGroup?: number;
  readonly continuation?: boolean;
  breathAfter?: boolean;
}

export function readStaffSource(source: string): StaffResult {
  if (!source.trim()) return { problem: '粘贴一段简谱，即可在这里查看五线谱。' };
  const { score, errors } = parse(source);
  if (errors.length > 0) {
    const error = errors[0];
    return { problem: `第 ${error.position.line} 行 · ${error.message}` };
  }
  if (!score) return { problem: '谱文中还没有可显示的小节。' };
  return readStaffModel(score);
}

/** 把已解析的单声部曲谱转换为五线谱模型；正式播放页与实验室共用。 */
export function readStaffModel(score: Score): StaffResult {
  if (!score.measures.length) return { problem: '谱文中还没有可显示的小节。' };
  if (score.secondaryVoice) return { problem: '五线谱暂不支持双声部曲谱，请继续使用简谱。' };

  const key = score.metadata.key;
  const meters = getMeasureTimeSignatures(score.measures, score.metadata.timeSignature);
  const measures: StaffMeasure[] = score.measures.map((original, index) => ({
    original, meter: meters[index], notes: [], breaths: [],
  }));
  const segments: Segment[] = [];
  let sustained: Note | null = null;
  let segment: Segment | undefined;
  let sourceIndex = 0;

  for (const measure of measures) {
    for (const item of measure.original.notes) {
      const index = sourceIndex++;
      if (item.type === 'note' && (item.isGrace || item.trillType)) {
        return { problem: `第 ${measure.original.number} 小节含倚音或波音，五线谱暂不支持。` };
      }
      if (item.type === 'breath') {
        if (item.barlineSide || !segment || segment.measure !== measure) {
          measure.breaths.push({ side: item.barlineSide ?? 'start' });
        } else segment.breathAfter = true;
        continue;
      }
      const part = { index, ticks: durationInBeats(item) * 8 };
      if (item.type === 'tie') {
        if (!sustained || (segment?.measure !== measure && measure.original.repeatStart)) {
          return { problem: `第 ${measure.original.number} 小节的延长线没有明确的起音。` };
        }
        if (segment?.measure === measure && !segment.breathAfter) segment.parts.push(part);
        else {
          segment = { measure, parts: [part], note: sustained, continuation: true };
          segments.push(segment);
        }
      } else {
        sustained = item.type === 'note' ? item : null;
        segment = { measure, parts: [part], note: sustained, beamGroup: item.beamGroup };
        segments.push(segment);
      }
    }
  }

  let id = 0;
  let previous: StaffNote | undefined;
  let previousWasExtended = false;
  let currentMeasure: StaffMeasure | undefined;
  const accidentals = new Map<string, number>();
  for (const entry of segments) {
    if (entry.measure !== currentMeasure) {
      currentMeasure = entry.measure;
      accidentals.clear();
    }
    const pitch = entry.note ? spellStaffPitch(entry.note, key) : null;
    if (pitch && Math.abs(pitch.alteration) > 2) {
      return { problem: `第 ${entry.measure.original.number} 小节需要三重变音记号，请换一个较常用的调号。` };
    }
    const total = entry.parts.reduce((sum, part) => sum + part.ticks, 0);
    let offset = 0;
    while (offset < total) {
      const duration = DURATIONS.find(value => value.ticks <= total - offset)!;
      const tied = pitch && (offset > 0 || entry.continuation);
      const onset = offset === 0 && !entry.continuation;
      const slurGroup = entry.note?.slurGroup;
      const tieGroup = entry.note?.tieGroup;
      const samePitchTie = pitch && onset && !previousWasExtended && tieGroup !== undefined
        && previous?.tieGroup === tieGroup && previous.pitch?.midi === pitch.midi
        && previous.pitch.key === pitch.key;
      const samePitchSlur = pitch && onset && !previousWasExtended && slurGroup !== undefined
        && previous?.slurGroup === slurGroup && previous.pitch?.midi === pitch.midi
        && previous.pitch.key === pitch.key;
      let accidental: StaffNote['accidental'];
      if (pitch && !tied && !samePitchTie && !samePitchSlur) {
        const current = accidentals.get(pitch.position) ?? pitch.signatureAlteration;
        if (current !== pitch.alteration) accidental = ACCIDENTALS[pitch.alteration + 2];
        accidentals.set(pitch.position, pitch.alteration);
      }

      let partEnd = 0;
      const sourceIndices = entry.parts.filter(part => {
        const partStart = partEnd;
        partEnd += part.ticks;
        return partEnd > offset && partStart < offset + duration.ticks;
      }).map(part => part.index);
      previous = {
        id: id++, duration, pitch, accidental, sourceIndices,
        label: onset ? (entry.note ? String(entry.note.pitch) : '0') : undefined,
        degreeNote: onset ? entry.note ?? undefined : undefined,
        beamGroup: offset === 0 && duration.ticks === total ? entry.beamGroup : undefined,
        slurGroup, tieGroup, tieFrom: tied || samePitchTie || samePitchSlur ? previous?.id : undefined,
        short: onset && entry.note?.articulation === 'staccatissimo',
      };
      entry.measure.notes.push(previous);
      offset += duration.ticks;
    }
    previousWasExtended = Boolean(entry.continuation || entry.parts.length > 1);
    if (entry.breathAfter) entry.measure.breaths.push({ after: previous?.id });
  }
  return { model: { score, measures, signature: KEYS_WITHOUT_SIGNATURE.has(key) ? 'C' : key } };
}
