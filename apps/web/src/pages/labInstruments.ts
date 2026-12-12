import { createSampleInstrument } from '../adapters/audio/instruments';
import { PLAYBACK_INSTRUMENTS } from '../services/playbackInstruments';
import samples from './timbre-samples.json';

export const TIMBRE_ASSETS = `${import.meta.env.BASE_URL}labs/timbres/`;

function labInstrument(id: keyof typeof samples, label: string) {
  return createSampleInstrument({
    id, label, baseUrl: TIMBRE_ASSETS, urls: samples[id],
    volume: -4, release: 0.14, staccatoRelease: 0.04,
  });
}

export const LAB_INSTRUMENTS = [
  { voice: PLAYBACK_INSTRUMENTS.find(item => item.id === 'natural-piano')!, image: 'piano', name: '钢琴', tuning: '随曲谱' },
  { voice: labInstrument('harmonica', '口琴'), image: 'harmonica', name: '口琴', tuning: 'F 调 / C 调采样' },
  { voice: labInstrument('harmonica-c', 'C 调口琴'), image: 'harmonica', name: 'C 调口琴', tuning: 'Super 64 半音阶' },
  { voice: labInstrument('guitar', '古典吉他'), image: 'guitar', name: '古典吉他', tuning: '随曲谱' },
  { voice: labInstrument('violin', '小提琴'), image: 'violin', name: '小提琴', tuning: '随曲谱' },
];
