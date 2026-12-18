import { durationInBeats, getScoreVoices } from '../music.js';
import { noteToMidi } from '../parser/transpose.js';
import type { Measure, Note, NoteElement, Score } from '../types/index.js';
import type {
  DifficultyDimension,
  DifficultyFeatures,
  DifficultyFlag,
  ExtractedDifficulty,
  ExtractedDifficultyDimension,
} from './types.js';

interface SoundingNote {
  readonly note: Note;
  readonly beats: number;
  readonly midi: number;
}

interface VoiceStream {
  readonly measures: readonly Measure[];
  readonly sounding: readonly SoundingNote[];
  readonly elements: readonly NoteElement[];
  readonly totalBeats: number;
}

const EPSILON = 1e-9;

function clamp01(value: number): number {
  return Math.min(1, Math.max(0, value));
}

/** 线性映射到 0–100。 */
function mapRange(value: number, min: number, max: number): number {
  if (max <= min) return 0;
  return clamp01((value - min) / (max - min)) * 100;
}

/** 对数映射到 0–100，适合跨越数量级的速率或时长。 */
function logRange(value: number, min: number, max: number): number {
  if (max <= min || value <= min) return 0;
  if (value >= max) return 100;
  return clamp01(Math.log(value / min) / Math.log(max / min)) * 100;
}

function average(values: readonly number[]): number {
  return values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : 0;
}

function roundTo(value: number, digits: number): number {
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
}

function accidentalOffset(note: Note): number {
  if (note.accidental === 'sharp') return 1;
  if (note.accidental === 'flat') return -1;
  return 0;
}

function midiOf(note: Note): number {
  return noteToMidi(note.pitch, note.octave) + accidentalOffset(note);
}

function isSoundingNote(element: NoteElement): element is Note {
  return element.type === 'note' && !element.isGrace;
}

function buildVoiceStream(measures: readonly Measure[]): VoiceStream {
  const sounding: SoundingNote[] = [];
  const elements: NoteElement[] = [];
  let totalBeats = 0;

  for (const measure of measures) {
    for (const element of measure.notes) {
      elements.push(element);
      const beats = durationInBeats(element);
      totalBeats += beats;
      if (isSoundingNote(element)) {
        sounding.push({ note: element, beats, midi: midiOf(element) });
      }
    }
  }

  return { measures, sounding, elements, totalBeats };
}

function extractRhythm(
  score: Score,
  voices: readonly VoiceStream[],
  totalSeconds: number,
): { features: DifficultyFeatures; dimensionScore: number } {
  const sounding = voices.flatMap(voice => voice.sounding);
  const count = sounding.length;
  const shortCount = sounding.filter(item => item.note.duration.base >= 8).length;
  const sixteenthCount = sounding.filter(item => item.note.duration.base >= 16).length;
  const dottedCount = sounding.filter(item => item.note.duration.dots > 0).length;
  const tieCount = voices.reduce((sum, voice) => sum + voice.elements.filter(item => item.type === 'tie').length, 0);
  const noteRate = totalSeconds > EPSILON ? count / totalSeconds : 0;
  const shortRatio = count > 0 ? shortCount / count : 0;
  const sixteenthRatio = count > 0 ? sixteenthCount / count : 0;
  const dottedOrTieRatio = count + tieCount > 0 ? (dottedCount + tieCount) / (count + tieCount) : 0;

  const dimensionScore =
    logRange(noteRate, 1, 8) * 0.65 +
    clamp01(shortRatio / 0.6) * 100 * 0.22 +
    clamp01(dottedOrTieRatio / 0.2) * 100 * 0.13;

  return {
    features: {
      tempo: roundTo(score.metadata.tempo, 0),
      noteRate: roundTo(noteRate, 2),
      shortNoteRatio: roundTo(shortRatio, 3),
      sixteenthNoteRatio: roundTo(sixteenthRatio, 3),
      dottedOrTieRatio: roundTo(dottedOrTieRatio, 3),
    },
    dimensionScore,
  };
}

function extractPitch(voices: readonly VoiceStream[]): { features: DifficultyFeatures; dimensionScore: number } {
  const allMidi = voices.flatMap(voice => voice.sounding.map(item => item.midi));
  const intervals: number[] = [];

  for (const voice of voices) {
    for (let index = 1; index < voice.sounding.length; index++) {
      intervals.push(Math.abs(voice.sounding[index].midi - voice.sounding[index - 1].midi));
    }
  }

  const count = allMidi.length;
  const rangeSemitones = count > 0 ? Math.max(...allMidi) - Math.min(...allMidi) : 0;
  const averageInterval = average(intervals);
  const leapRatio = intervals.length > 0 ? intervals.filter(value => value >= 7).length / intervals.length : 0;
  const octaveJumpRatio = intervals.length > 0 ? intervals.filter(value => value >= 12).length / intervals.length : 0;
  const highRegisterRatio = voices.reduce((sum, voice) =>
    sum + voice.sounding.filter(item => item.note.octave >= 1).length, 0) / Math.max(1, count);

  const dimensionScore =
    clamp01(rangeSemitones / 24) * 100 * 0.35 +
    mapRange(averageInterval, 0.5, 6) * 0.30 +
    clamp01(leapRatio / 0.4) * 100 * 0.25 +
    clamp01(highRegisterRatio / 0.5) * 100 * 0.10;

  return {
    features: {
      rangeSemitones: roundTo(rangeSemitones, 0),
      averageInterval: roundTo(averageInterval, 2),
      leapRatio: roundTo(leapRatio, 3),
      octaveJumpRatio: roundTo(octaveJumpRatio, 3),
      highRegisterRatio: roundTo(highRegisterRatio, 3),
    },
    dimensionScore,
  };
}

function extractChromatic(voices: readonly VoiceStream[]): { features: DifficultyFeatures; dimensionScore: number } {
  const sounding = voices.flatMap(voice => voice.sounding);
  const accidentalNotes = sounding.filter(item => item.note.accidental !== undefined);
  const types = new Set(accidentalNotes.map(item => `${item.note.pitch}:${item.note.accidental}`));
  const ratio = sounding.length > 0 ? accidentalNotes.length / sounding.length : 0;

  const dimensionScore =
    clamp01(ratio / 0.2) * 100 * 0.8 +
    clamp01(types.size / 5) * 100 * 0.2;

  return {
    features: {
      accidentalNotes: accidentalNotes.length,
      accidentalRatio: roundTo(ratio, 3),
      distinctAccidentalTypes: types.size,
    },
    dimensionScore,
  };
}

function extractTechnique(voices: readonly VoiceStream[]): {
  features: DifficultyFeatures;
  dimensionScore: number;
  flags: DifficultyFlag[];
} {
  const allNotes = voices.flatMap(voice => voice.elements.filter((item): item is Note => item.type === 'note'));
  const sounding = voices.flatMap(voice => voice.sounding);
  const graceCount = allNotes.filter(note => note.isGrace).length;
  const trillCount = allNotes.filter(note => !note.isGrace && note.trillType !== undefined).length;
  const staccatoCount = allNotes.filter(note => note.articulation === 'staccatissimo').length;
  const beamedShortCount = sounding.filter(item => item.note.duration.base >= 8 && item.note.beamGroup !== undefined).length;

  const base = Math.max(1, sounding.length);
  const gracePer100 = (graceCount / base) * 100;
  const trillPer100 = (trillCount / base) * 100;
  const staccatoPer100 = (staccatoCount / base) * 100;
  const beamedShortRatio = beamedShortCount / base;

  const dimensionScore =
    clamp01(gracePer100 / 8) * 100 * 0.30 +
    clamp01(trillPer100 / 8) * 100 * 0.25 +
    clamp01(staccatoPer100 / 20) * 100 * 0.20 +
    clamp01(beamedShortRatio / 0.5) * 100 * 0.25;

  const flags: DifficultyFlag[] = [];
  if (graceCount > 0) flags.push('grace');
  if (trillCount > 0) flags.push('trill');
  if (staccatoCount > 0) flags.push('staccato');

  return {
    features: {
      graceNotesPer100: roundTo(gracePer100, 2),
      trillsPer100: roundTo(trillPer100, 2),
      staccatoPer100: roundTo(staccatoPer100, 2),
      beamedShortNoteRatio: roundTo(beamedShortRatio, 3),
    },
    dimensionScore,
    flags,
  };
}

function extractPhrasing(
  score: Score,
  voices: readonly VoiceStream[],
): { features: DifficultyFeatures; dimensionScore: number; longestPhraseSeconds: number } {
  const tempo = Math.max(1, score.metadata.tempo);
  const phrasesInSeconds: number[] = [];
  const sounding = voices.flatMap(voice => voice.sounding);

  for (const voice of voices) {
    let currentBeats = 0;
    const closePhrase = () => {
      if (currentBeats > EPSILON) {
        phrasesInSeconds.push((currentBeats * 60) / tempo);
      }
      currentBeats = 0;
    };

    for (const element of voice.elements) {
      if (element.type === 'breath') {
        closePhrase();
      } else if (element.type === 'rest') {
        closePhrase();
      } else if (element.type === 'tie') {
        currentBeats += durationInBeats(element);
      } else if (element.type === 'note' && !element.isGrace) {
        currentBeats += durationInBeats(element);
      }
    }
    closePhrase();
  }

  const longestPhraseSeconds = phrasesInSeconds.length > 0 ? Math.max(...phrasesInSeconds) : 0;
  const averagePhraseSeconds = average(phrasesInSeconds);
  const longNoteRatio = sounding.length > 0
    ? sounding.filter(item => item.beats >= 2).length / sounding.length
    : 0;

  const dimensionScore =
    mapRange(longestPhraseSeconds, 2, 12) * 0.65 +
    mapRange(averagePhraseSeconds, 1, 8) * 0.25 +
    clamp01(longNoteRatio / 0.25) * 100 * 0.10;

  return {
    features: {
      longestPhraseSeconds: roundTo(longestPhraseSeconds, 1),
      averagePhraseSeconds: roundTo(averagePhraseSeconds, 1),
      longNoteRatio: roundTo(longNoteRatio, 3),
    },
    dimensionScore,
    longestPhraseSeconds,
  };
}

function extractStructure(
  score: Score,
  totalSeconds: number,
): { features: DifficultyFeatures; dimensionScore: number; timeSignatureChanges: number } {
  const measureCount = score.measures.length;
  const hasSecondaryVoice = score.secondaryVoice ? 1 : 0;
  const timeSignatureChanges = score.measures.filter(measure => measure.timeSignatureChange !== undefined).length;
  const lengthScore = logRange(totalSeconds, 15, 240);
  const duetScore = hasSecondaryVoice ? 100 : 0;
  const meterScore = clamp01(timeSignatureChanges / 3) * 100;

  const dimensionScore = lengthScore * 0.5 + duetScore * 0.3 + meterScore * 0.2;

  return {
    features: {
      durationSeconds: roundTo(totalSeconds, 1),
      measureCount,
      hasSecondaryVoice,
      timeSignatureChanges,
    },
    dimensionScore,
    timeSignatureChanges,
  };
}

/**
 * 从曲谱 AST 提取与乐器无关的六个维度特征。
 * 没有任何有效发声音符（仅休止或只有倚音）时返回 null。
 */
export function extractDifficulty(score: Score): ExtractedDifficulty | null {
  const voices = getScoreVoices(score).map(voice => buildVoiceStream(voice.measures));
  const soundingCount = voices.reduce((sum, voice) => sum + voice.sounding.length, 0);
  if (soundingCount === 0) return null;

  const tempo = Math.max(1, score.metadata.tempo);
  const totalBeats = Math.max(...voices.map(voice => voice.totalBeats), 0);
  const totalSeconds = (totalBeats * 60) / tempo;

  const rhythm = extractRhythm(score, voices, totalSeconds);
  const pitch = extractPitch(voices);
  const chromatic = extractChromatic(voices);
  const technique = extractTechnique(voices);
  const phrasing = extractPhrasing(score, voices);
  const structure = extractStructure(score, totalSeconds);

  const flags: DifficultyFlag[] = [];
  if (score.secondaryVoice) flags.push('duet');
  flags.push(...technique.flags);
  if (chromatic.features.accidentalNotes > 0) flags.push('accidentals');
  if (phrasing.longestPhraseSeconds >= 8) flags.push('long-phrase');
  if (structure.timeSignatureChanges > 0) flags.push('time-signature-change');

  const dimensions: Record<DifficultyDimension, ExtractedDifficultyDimension> = {
    rhythm: { dimension: 'rhythm', features: rhythm.features, dimensionScore: roundTo(rhythm.dimensionScore, 1) },
    pitch: { dimension: 'pitch', features: pitch.features, dimensionScore: roundTo(pitch.dimensionScore, 1) },
    chromatic: { dimension: 'chromatic', features: chromatic.features, dimensionScore: roundTo(chromatic.dimensionScore, 1) },
    technique: { dimension: 'technique', features: technique.features, dimensionScore: roundTo(technique.dimensionScore, 1) },
    phrasing: { dimension: 'phrasing', features: phrasing.features, dimensionScore: roundTo(phrasing.dimensionScore, 1) },
    structure: { dimension: 'structure', features: structure.features, dimensionScore: roundTo(structure.dimensionScore, 1) },
  };

  return {
    dimensions: [
      dimensions.rhythm,
      dimensions.pitch,
      dimensions.chromatic,
      dimensions.technique,
      dimensions.phrasing,
      dimensions.structure,
    ],
    flags,
  };
}
