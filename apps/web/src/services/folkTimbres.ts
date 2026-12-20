import { createSynthInstrument } from '../adapters/audio/instruments';

const XIAO = createSynthInstrument({
  id: 'xiao', label: '洞箫', volume: -12,
  partials: [1, 0.23, 0.10, 0.045, 0.025],
  attack: 0.065, decay: 0.13, sustain: 0.78, release: 0.14,
});
const DIZI = createSynthInstrument({
  id: 'dizi', label: '笛子', volume: -14,
  // 用较高次谐波模拟笛膜的明亮共鸣。
  partials: [1, 0.15, 0.34, 0.08, 0.26, 0.13, 0.21, 0.13, 0.10, 0.055],
  attack: 0.024, decay: 0.075, sustain: 0.74, release: 0.09,
});

/** 民乐合成音色只供实验室试听，独立于 JPW 的 SoundFont 预设。 */
export const FOLK_TIMBRES = [XIAO, DIZI].map(voice => ({
  voice, image: voice.id, source: '民乐 · 合成音',
}));
