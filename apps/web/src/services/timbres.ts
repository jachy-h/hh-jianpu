import { createSampleInstrument } from '../adapters/audio/instruments';
import pianoSamples from './piano-samples.json';
import samples from './timbre-samples.json';

export const TIMBRE_ASSETS = `${import.meta.env.BASE_URL}labs/timbres/`;

const PIANO_BASE_URL = `${import.meta.env.BASE_URL}audio/piano/`;
const NATURAL_PIANO_SAMPLES = Object.fromEntries(
  Object.keys(pianoSamples).map(note => [note, `${note.replace('#', 's')}.mp3`]),
);
const PIANO = createSampleInstrument({
  id: 'natural-piano', label: '钢琴',
  baseUrl: PIANO_BASE_URL,
  urls: NATURAL_PIANO_SAMPLES,
  // 给用户在预热时打开曲谱或其他页面留出网络连接。
  maxConcurrentSamples: 3,
  release: 0.15,
  staccatoRelease: 0.04,
  volume: -6,
});

function recordedInstrument(id: keyof typeof samples, label: string) {
  return createSampleInstrument({
    id, label, baseUrl: TIMBRE_ASSETS, urls: samples[id],
    volume: -4, release: 0.14, staccatoRelease: 0.04,
  });
}

/** Labs 试听和正式播放共用音色定义和素材。 */
export const TIMBRE_CATALOG = [
  { voice: PIANO, image: 'piano', tuning: '随曲谱' },
  { voice: recordedInstrument('harmonica', '口琴'), image: 'harmonica', tuning: 'F 调 / C 调采样' },
  { voice: recordedInstrument('harmonica-c', 'C 调口琴'), image: 'harmonica', tuning: 'Super 64 半音阶' },
  { voice: recordedInstrument('guitar', '古典吉他'), image: 'guitar', tuning: '随曲谱' },
  { voice: recordedInstrument('violin', '小提琴'), image: 'violin', tuning: '随曲谱' },
];

export const PLAYBACK_INSTRUMENTS = TIMBRE_CATALOG.map(item => item.voice);
export const DEFAULT_INSTRUMENT_ID = PIANO.id;
