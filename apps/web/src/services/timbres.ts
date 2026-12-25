import { LAB_INSTRUMENTS } from './labTimbres';
import { FOLK_TIMBRES } from './folkTimbres';
import { createSampleInstrument, createSynthInstrument } from '../adapters/audio/instruments';
import type { SampleDefinition, SampleInstrumentOptions } from '../adapters/audio/instruments';
import { TIMBRE_MANIFEST, markTimbreUsed, readTimbreSample } from './timbreCache';

export const TIMBRE_ASSETS = `${import.meta.env.BASE_URL}labs/timbres/`;

const BASE_URL = import.meta.env.BASE_URL;

type CachedInstrumentOptions = Omit<
  SampleInstrumentOptions,
  'id' | 'label' | 'baseUrl' | 'urls' | 'loadSampleBytes' | 'onLoaded'
>;

function sampleDefinitions(instrumentId: string): Record<string, SampleDefinition> {
  const instrument = TIMBRE_MANIFEST.instruments[instrumentId];
  if (!instrument) throw new Error(`音色清单缺少 ${instrumentId}`);
  return Object.fromEntries(Object.entries(instrument.samples).map(([note, sample]) => [
    note,
    {
      url: sample.url,
      ...(sample.loopStart === undefined ? {} : { loopStart: sample.loopStart, loopEnd: sample.loopEnd }),
    },
  ]));
}

/** 正式播放与 Labs 试听共用的缓存音色；只有真正加载时才读取/写入缓存。 */
export function cachedInstrument(instrumentId: string, label: string, options: CachedInstrumentOptions) {
  const instrument = TIMBRE_MANIFEST.instruments[instrumentId];
  if (!instrument) throw new Error(`音色清单缺少 ${instrumentId}`);
  return createSampleInstrument({
    id: instrumentId,
    label,
    baseUrl: `${BASE_URL}${instrument.baseUrl}`,
    urls: sampleDefinitions(instrumentId),
    loadSampleBytes: url => readTimbreSample(instrumentId, url),
    onLoaded: () => { void markTimbreUsed(instrumentId).catch(() => { /* 缓存元数据失败不影响播放。 */ }); },
    ...options,
  });
}

export const PIANO = cachedInstrument('natural-piano', '钢琴', {
  // 给用户在预热时打开曲谱或其他页面留出网络连接。
  maxConcurrentSamples: 3,
  release: 0.15,
  staccatoRelease: 0.04,
  volume: -6,
});

const RECORDED_OPTIONS = { volume: -4, release: 0.14, staccatoRelease: 0.04 };

export const HARMONICA = createSynthInstrument({
  id: 'harmonica', label: '口琴', volume: -13,
  partials: [1, 0.36, 0.48, 0.22, 0.32, 0.12, 0.16, 0.08],
  attack: 0.022, decay: 0.09, sustain: 0.72, release: 0.085,
});
/** Labs 试听和正式播放共用音色定义和素材。 */
export const TIMBRE_CATALOG: {
  voice: ReturnType<typeof createSynthInstrument>;
  image: string | null;
  source: string;
  detail?: string;
}[] = [
  { voice: PIANO, image: 'piano', source: '实录' },
  { voice: HARMONICA, image: 'harmonica', source: '合成音' },
  { voice: cachedInstrument('harmonica-c', 'C 调口琴', RECORDED_OPTIONS), image: 'harmonica', source: '实录', detail: 'Super 64 半音阶' },
  ...FOLK_TIMBRES,
  { voice: cachedInstrument('guitar', '古典吉他', RECORDED_OPTIONS), image: 'guitar', source: '实录' },
  { voice: cachedInstrument('violin', '小提琴', RECORDED_OPTIONS), image: 'violin', source: '实录' },
];

export const SELECTABLE_TIMBRES = TIMBRE_CATALOG.filter(({ voice }) =>
  ['natural-piano', 'guitar', 'violin'].includes(voice.id),
);
export const PLAYBACK_INSTRUMENTS = SELECTABLE_TIMBRES.map(({ voice }) => voice);
export const DEFAULT_INSTRUMENT_ID = PIANO.id;

// 保留已保存的首页 ID，三个快捷项直接复用实验室的 GM 钢琴、尼龙吉他和小提琴。
const programs: Record<string, number> = { 'natural-piano': 0, guitar: 24, violin: 40 };
export const HOME_PRESETS = PLAYBACK_INSTRUMENTS.map(({ id, label }) => ({
  ...LAB_INSTRUMENTS[programs[id]], id, label,
}));
// 保留播放器时钟和光标事件，不创建发声节点。
export const SILENT_INSTRUMENT = {
  id: 'silent', label: '无声音',
  load: async () => ({
    createVoice: () => ({ noteOn() {}, noteOff() {}, releaseAll() {}, dispose() {} }),
    dispose() {},
  }),
};
export const AVAILABLE_INSTRUMENTS = [...HOME_PRESETS, SILENT_INSTRUMENT, ...LAB_INSTRUMENTS];
