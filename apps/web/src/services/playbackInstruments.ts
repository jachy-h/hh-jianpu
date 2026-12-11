import { createSampleInstrument, TRIANGLE_INSTRUMENT } from '../adapters/audio/instruments';
import type { InstrumentDefinition } from '../adapters/audio/instruments';
import pianoSamples from './piano-samples.json';

interface PlaybackInstrumentOption extends InstrumentDefinition {
  readonly disabled?: boolean;
}

const PIANO_BASE_URL = `${import.meta.env.BASE_URL}audio/piano/`;
const NATURAL_PIANO_SAMPLES = Object.fromEntries(
  Object.keys(pianoSamples).map(note => [note, `${note.replace('#', 's')}.mp3`]),
);

/** 应用音色注册表：新增音色在此组合，无需修改 Player 调度代码。 */
export const PLAYBACK_INSTRUMENTS: readonly PlaybackInstrumentOption[] = [
  createSampleInstrument({
    id: 'natural-piano', label: '自然钢琴',
    baseUrl: PIANO_BASE_URL,
    urls: NATURAL_PIANO_SAMPLES,
    release: 0.15,
    staccatoRelease: 0.04,
    volume: -6,
  }),
  createSampleInstrument({
    id: 'piano', label: '教学钢琴',
    baseUrl: PIANO_BASE_URL,
    urls: pianoSamples,
    // 各采样持续段已分别校准；同谱 LUFS 对比后保留约 0.5 LU 的钢琴余量。
    volume: -2,
  }),
  TRIANGLE_INSTRUMENT,
];

export const DEFAULT_INSTRUMENT_ID = 'natural-piano';
const PREFERENCE_KEY = 'hh-jianpu-instrument';

/** 音色属于用户偏好，与曲谱源码和恢复草稿分别持久化。 */
export function loadInstrumentPreference(): string {
  try {
    const saved = localStorage.getItem(PREFERENCE_KEY);
    return PLAYBACK_INSTRUMENTS.some(instrument => instrument.id === saved && !instrument.disabled) ? saved! : DEFAULT_INSTRUMENT_ID;
  } catch {
    return DEFAULT_INSTRUMENT_ID;
  }
}

export function saveInstrumentPreference(id: string): void {
  try { localStorage.setItem(PREFERENCE_KEY, id); } catch { /* 存储不可用时仍允许本次切换。 */ }
}
