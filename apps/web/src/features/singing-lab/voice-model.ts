import { SOLFEGE_SYLLABLES, type SolfegeSyllable } from '../time-score/syllables';

type Formants = readonly [number, number, number];
const O: Formants = [465, 925, 2580];
const E: Formants = [435, 2150, 2810];
const I: Formants = [300, 2330, 3090];
const A: Formants = [760, 1320, 2650];
const L: Formants = [355, 1440, 2540];
const M: Formants = [250, 1030, 2240];
const R: Formants = [350, 1290, 1820];

interface NoiseOnset {
  readonly center: number;
  readonly peak: number;
  readonly seconds: number;
}
interface SyllableModel {
  readonly vowel: Formants;
  readonly onset?: Formants;
  readonly noise?: NoiseOnset;
  readonly coda?: Formants;
}

const PHONEMES: Readonly<Record<SolfegeSyllable, SyllableModel>> = {
  do: { vowel: O, noise: { center: 2600, peak: 0.10, seconds: 0.016 } },
  re: { vowel: E, onset: R },
  mi: { vowel: I, onset: M },
  fa: { vowel: A, noise: { center: 3400, peak: 0.12, seconds: 0.042 } },
  sol: { vowel: O, noise: { center: 5800, peak: 0.18, seconds: 0.048 }, coda: L },
  la: { vowel: A, onset: L },
  si: { vowel: I, noise: { center: 6200, peak: 0.18, seconds: 0.048 } },
};

interface VocalProfile {
  readonly id: string;
  readonly label: string;
  readonly tract: number;
  readonly tilt: number;
  readonly brightness: number;
}

export const SINGING_VOICES = [
  { id: 'clear', label: '清亮人声', tract: 1.05, tilt: 0.87, brightness: 1.00 },
  { id: 'warm', label: '柔和人声', tract: 0.88, tilt: 1.20, brightness: 0.72 },
  { id: 'electro', label: '电子人声', tract: 1.18, tilt: 0.51, brightness: 1.33 },
] as const satisfies readonly VocalProfile[];

export type SingingVoice = typeof SINGING_VOICES[number]['id'];

export function syllableForDegree(degree: number | undefined): SolfegeSyllable | undefined {
  return degree === undefined ? undefined : SOLFEGE_SYLLABLES[degree - 1];
}

export function phonemesForDegree(degree: number | undefined): SyllableModel | undefined {
  const syllable = syllableForDegree(degree);
  return syllable && PHONEMES[syllable];
}

/** 仅改变谐波能量，不改基频；元音由三处共振峰的相对位置决定。 */
export function vocalSpectrum(frequency: number, formants: Formants, profile: VocalProfile, sampleRate: number): Float32Array {
  const count = Math.max(1, Math.min(64, Math.floor(Math.min(8200, sampleRate * 0.48) / frequency)));
  const harmonics = new Float32Array(count + 1);
  harmonics[1] = 0.6;
  for (let harmonic = 1; harmonic <= count; harmonic++) {
    const hz = frequency * harmonic;
    const resonance = formants.reduce((power, center, i) => {
      const distance = (hz - center * profile.tract) / [115, 195, 315][i];
      return power + [1.7, 0.95, 0.45][i] / (1 + distance * distance);
    }, 0);
    harmonics[harmonic] += (0.10 + resonance * profile.brightness) / harmonic ** profile.tilt;
  }
  return harmonics;
}
