import { createSampleInstrument } from '../adapters/audio/instruments';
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
function cachedInstrument(instrumentId: string, label: string, options: CachedInstrumentOptions) {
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

const PIANO = cachedInstrument('natural-piano', '钢琴', {
  // 给用户在预热时打开曲谱或其他页面留出网络连接。
  maxConcurrentSamples: 3,
  release: 0.15,
  staccatoRelease: 0.04,
  volume: -6,
});

/** Labs 试听和正式播放共用音色定义和素材。 */
export const TIMBRE_CATALOG = [
  { voice: PIANO, image: 'piano', tuning: '随曲谱' },
  { voice: cachedInstrument('harmonica', '口琴', { volume: -4, release: 0.14, staccatoRelease: 0.04 }), image: 'harmonica', tuning: 'F 调 / C 调采样' },
  { voice: cachedInstrument('harmonica-c', 'C 调口琴', { volume: -4, release: 0.14, staccatoRelease: 0.04 }), image: 'harmonica', tuning: 'Super 64 半音阶' },
  { voice: cachedInstrument('guitar', '古典吉他', { volume: -4, release: 0.14, staccatoRelease: 0.04 }), image: 'guitar', tuning: '随曲谱' },
  { voice: cachedInstrument('violin', '小提琴', { volume: -4, release: 0.14, staccatoRelease: 0.04 }), image: 'violin', tuning: '随曲谱' },
];

export const PLAYBACK_INSTRUMENTS = TIMBRE_CATALOG.map(item => item.voice);
export const DEFAULT_INSTRUMENT_ID = PIANO.id;
