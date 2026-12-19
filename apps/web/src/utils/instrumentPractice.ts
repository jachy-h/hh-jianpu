import type { KeyName } from '@hh-jianpu/core';
import { followNotation, followOctaveLabel, type FollowPitch } from './instrumentFollow';
import { getHarmonicaFingering, HARMONICA_PRACTICE_NOTES } from './harmonicaFingering';
import { getXiaoFingering, XIAO_MIN_PRACTICE_MIDI, XIAO_EXTENDED_PRACTICE_MIDI, XIAO_MAX_PRACTICE_MIDI } from './xiaoFingering';

export type PracticeInstrument = 'harmonica' | 'xiao';
export const PRACTICE_IN_TUNE_CENTS = 20;
const FINE_METER_LIMIT = 50;
const METER_LIMITS = [FINE_METER_LIMIT, 200, 600, 1200, 2400, 4800];
export type PracticeGrade = 'accurate' | 'detuned' | 'wrong';
export interface PracticeResult {
  readonly grade: PracticeGrade;
  readonly cents: number;
}

export type PracticeResults = Readonly<Partial<Record<number, PracticeResult>>>;

export const PRACTICE_GRADE_LABELS: Record<PracticeGrade, string> = {
  accurate: '音准',
  detuned: '音偏',
  wrong: '错音',
};

export interface PracticeGroup {
  readonly label: string;
  readonly notes: readonly FollowPitch[];
  readonly extended: boolean;
}

function createPracticeInstrument(key: KeyName, midis: readonly number[], extendedFrom = Infinity) {
  const notes = midis.map(midi => ({
    midi,
    notation: key === 'G' && (midi - 70) % 12 === 0
      ? { ...followNotation(midi, key), pitch: 3, accidental: 'flat' as const }
      : followNotation(midi, key),
  }));
  const groups: (Omit<PracticeGroup, 'notes'> & { notes: FollowPitch[] })[] = [];
  for (const note of notes) {
    const extended = note.midi >= extendedFrom;
    const label = extended ? '扩展高音' : followOctaveLabel(note.notation.octave);
    const group = groups[groups.length - 1];
    if (group?.label === label) {
      group.notes.push(note);
    } else {
      groups.push({ label, notes: [note], extended });
    }
  }
  return { key, notes, groups };
}

export const INSTRUMENT_PRACTICE = {
  harmonica: createPracticeInstrument('C', HARMONICA_PRACTICE_NOTES),
  xiao: createPracticeInstrument('G',
    Array.from({ length: XIAO_MAX_PRACTICE_MIDI - XIAO_MIN_PRACTICE_MIDI + 1 }, (_, index) => XIAO_MIN_PRACTICE_MIDI + index),
    XIAO_EXTENDED_PRACTICE_MIDI),
};

export function getPracticeMeterLimit(cents: number): number {
  const absolute = Math.abs(cents);
  return METER_LIMITS.find(limit => absolute <= limit) ?? Math.ceil(absolute / 1200) * 1200;
}
export function getPracticeTileDeviation(cents: number) {
  const clipped = Math.min(FINE_METER_LIMIT, Math.max(-FINE_METER_LIMIT, cents));
  return {
    position: (clipped + FINE_METER_LIMIT) * 100 / (2 * FINE_METER_LIMIT),
    overflow: cents < -FINE_METER_LIMIT ? 'low' : cents > FINE_METER_LIMIT ? 'high' : undefined,
    value: cents === 0 ? '0' : `${cents < 0 ? '−' : '+'}${Math.abs(cents)}`,
    label: cents === 0 ? '0 音分' : `${cents < 0 ? '偏低' : '偏高'} ${Math.abs(cents)} 音分`,
  };
}

export const PRACTICE_HISTORY_SIZE = 32;
export const STABILITY_FRAME_COUNT = 3;
const STABILITY_SPAN_SEMITONES = 0.35;
const OCTAVE_TOLERANCE_CENTS = 35;

export function stablePracticePitch(samples: readonly (number | null)[]): number | null {
  const window = samples.slice(-STABILITY_FRAME_COUNT);
  if (window.length < STABILITY_FRAME_COUNT || window.some(sample => sample === null)) return null;
  const sorted = window.filter((sample): sample is number => sample !== null).sort((a, b) => a - b);
  if (sorted[sorted.length - 1] - sorted[0] > STABILITY_SPAN_SEMITONES) return null;
  return sorted[Math.floor(sorted.length / 2)];
}

export function getPracticeFeedback(midi: number, target: FollowPitch, key: KeyName) {
  const cents = Math.round((midi - target.midi) * 100);
  const detectedMidi = Math.round(midi);
  const octaveDistance = (detectedMidi - target.midi) / 12;
  const octaveShift = Number.isInteger(octaveDistance) && Math.abs(cents - octaveDistance * 1200) <= OCTAVE_TOLERANCE_CENTS
    ? octaveDistance : 0;
  const grade: PracticeGrade = detectedMidi !== target.midi ? 'wrong'
    : Math.abs(cents) <= PRACTICE_IN_TUNE_CENTS ? 'accurate' : 'detuned';
  return {
    grade,
    cents,
    detectedMidi,
    octaveShift,
    notation: Number.isInteger(octaveDistance)
      ? { ...target.notation, octave: target.notation.octave + octaveDistance }
      : followNotation(detectedMidi, key),
    status: octaveShift ? '错八度'
      : grade === 'wrong' ? '吹成了其他音'
      : grade === 'accurate' ? '音准'
      : cents < 0 ? '偏低' : '偏高',
  };
}

export function getPracticeHint(instrument: PracticeInstrument, targetMidi: number, actualMidi: number, octaveShift: number): string | null {
  if (octaveShift && instrument === 'xiao') {
    return octaveShift > 0
      ? '可能吹进了超吹音区。保持目标指法，放缓气流，再微调吹气角度。'
      : '可能落回了基础音区。确认目标指法，试着收小风门、提高气流速度。';
  }
  if (targetMidi === actualMidi) return null;

  if (instrument === 'xiao') {
    const target = getXiaoFingering(targetMidi);
    const actual = getXiaoFingering(actualMidi);
    if (!target || !actual || target.reference || actual.reference) return null;
    const toOpen = target.openHoles.filter(hole => !actual.openHoles.includes(hole));
    const toClose = actual.openHoles.filter(hole => !target.openHoles.includes(hole));
    const holes = [
      toOpen.length ? `第 ${toOpen.join('、')} 孔是否完全打开` : '',
      toClose.length ? `第 ${toClose.join('、')} 孔是否按严` : '',
    ].filter(Boolean);
    const air = target.overblow !== actual.overblow ? '检查气息是否落在目标音区。' : '';
    return holes.length ? `按这张指法表，可以先检查${holes.join('、')}。${air}` : air || null;
  }

  const target = getHarmonicaFingering(targetMidi);
  const actual = getHarmonicaFingering(actualMidi);
  if (!target || !actual) return null;
  const checks = [
    target.hole !== actual.hole ? `对准第 ${target.hole} 孔` : '',
    target.breath !== actual.breath ? `用${target.breath === 'blow' ? '吹气' : '吸气'}` : '',
    target.slide !== actual.slide ? (target.slide ? '按下推键' : '松开推键') : '',
  ].filter(Boolean);
  return checks.length ? `按图核对：${checks.join('，')}。` : null;
}
