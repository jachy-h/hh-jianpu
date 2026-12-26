import type { InstrumentDefinition } from './instrument';

export interface V16Sample {
  degree: number;
  root: number;
  tune: number;
  quick: boolean;
  offset: number;
  length: number;
  vowel: number;
  loopStart: number;
}

/** 唱名与实际音高分开。相同音高优先用匹配时值的采样，缺失时优先避免大幅变调。 */
export function selectV16<T extends V16Sample>(zones: T[], degree: number, pitch: number, duration: number) {
  let best: T | undefined;
  let cost = Infinity;
  for (const z of zones) {
    if (z.degree !== degree) continue;
    const shift = pitch - z.root + z.tune;
    const fits = duration * 2 ** (shift / 12) <= z.length - z.vowel;
    const penalty = z.quick ? (duration <= 0.36 && fits ? 0 : 8) : (duration <= 0.36 ? 1 : 0);
    const score = Math.abs(shift) + penalty;
    if (score < cost) { best = z; cost = score; }
  }
  return best;
}

/** 为浊音字头分配前后音的滑音量（半音），大跳只连接边缘。 */
export function v16Transition(interval: number, degree: number, lead: number, duration: number) {
  if (![2, 3, 6].includes(degree) || lead < 0.015 || duration < 0.06) return 0;
  const strength = Math.min(1, lead / 0.045, duration / 0.16);
  return Math.max(-0.65, Math.min(0.65, interval * 0.28)) * strength;
}

interface RateControl {
  setValueAtTime(value: number, time: number): unknown;
  linearRampToValueAtTime(value: number, time: number): unknown;
}

/** 持续音使用缓慢、不等长的微小音高变化，避免与采样循环同步。 */
export function sustainV16(param: RateControl, rate: number, beat: number, duration: number) {
  if (!Number.isFinite(duration) || duration < 1.2) return;
  param.setValueAtTime(rate, beat + 0.55);
  const end = beat + Math.min(30, duration - 0.15);
  for (let t = beat + 0.75; t < end; t += 0.16) {
    const elapsed = t - beat;
    const cents = 6 * Math.sin(elapsed * 5.3) + 3 * Math.sin(elapsed * 9.1);
    param.linearRampToValueAtTime(rate * 2 ** (cents / 1200), t);
  }
  param.linearRampToValueAtTime(rate, end);
}

export async function loadV16(name: string, output: Parameters<InstrumentDefinition['load']>[1]) {
  const base = import.meta.env.BASE_URL + 'labs/solfege/' + name;
  const [audio, index] = await Promise.all([fetch(base + '.flac'), fetch(base + '.json')]);
  if (!audio.ok || !index.ok) throw new Error('V16 唱名音源加载失败');
  const entries: V16Sample[] = await index.json();
  const decoded = await output.context.decodeAudioData(await audio.arrayBuffer());
  const rate = decoded.sampleRate;
  const data = decoded.getChannelData(0);
  for (let degree = 1; degree <= 7; degree++) {
    if (!entries.some(e => e.degree === degree && !e.quick)) throw new Error('V16 唱名不完整');
  }
  return entries.map(e => {
    // decodeAudioData 可能按设备采样率重采样，按秒换算边界。
    const begin = Math.round(e.offset * rate);
    const size = Math.round(e.length * rate);
    if (begin < 0 || begin + size > data.length || !(e.vowel < e.loopStart && e.loopStart < e.length)) {
      throw new Error('V16 音频与索引不匹配');
    }
    const buffer = output.context.createBuffer(1, size, rate);
    buffer.getChannelData(0).set(data.subarray(begin, begin + size));
    return { ...e, buffer, offset: 0, loopEnd: size / rate, gain: 0.75,
      overlap: 0.05, connectedLead: e.degree === 5 || e.degree === 7 ? 0.075 : 0.055 };
  });
}

export interface V16Pair extends Omit<V16Sample, 'loopStart' | 'quick'> {
  lead?: number;
  sustainStart?: number;
  previousDegree: number;
  interval: number;
}

/** 同一声部、相同唱名组合和实际音程才允许复用连唱录音。 */
export function selectV16Pair<T extends V16Pair>(
  pairs: T[], previousDegree: number, interval: number, degree: number, pitch: number, duration: number,
) {
  if (duration < 0.14) return undefined;
  let best: T | undefined;
  let cost = Infinity;
  for (const p of pairs) {
    if (p.previousDegree !== previousDegree || p.degree !== degree
      || Math.abs(interval - p.interval) >= 0.01 || Math.abs(pitch - p.root) > 3.01) continue;
    const shift = pitch - p.root + p.tune;
    const needed = (duration + 0.02) * 2 ** (shift / 12);
    // 只允许稳定段额外重复两次，过长的音仍使用长音库。
    const extra = p.sustainStart === undefined ? 0 : 2 * (p.length - p.sustainStart);
    if (needed > p.length - p.vowel + extra) continue;
    const score = Math.abs(shift) + (needed > p.length - p.vowel ? 0.4 : 0);
    if (score < cost) { best = p; cost = score; }
  }
  return best;
}

/** 可选的连唱扩展包。仅循环离线验证并交叉淡化过的稳定元音。 */
export async function loadV16Pairs(name: string, output: Parameters<InstrumentDefinition['load']>[1]) {
  const base = import.meta.env.BASE_URL + 'labs/solfege/' + name + '-pairs';
  const [audio, index] = await Promise.all([fetch(base + '.flac'), fetch(base + '.json')]);
  if (!audio.ok || !index.ok) return [];
  const pairs: V16Pair[] = await index.json();
  const decoded = await output.context.decodeAudioData(await audio.arrayBuffer());
  const rate = decoded.sampleRate;
  return pairs.map(p => {
    const begin = Math.round(p.offset * rate);
    const size = Math.round(p.length * rate);
    if (!(begin >= 0 && size > 0 && begin + size <= decoded.length && p.vowel > 0 && p.vowel < p.length
      && (p.sustainStart === undefined || (p.vowel < p.sustainStart && p.sustainStart < p.length)))) {
      throw new Error('V16 连唱音频与索引不匹配');
    }
    const buffer = output.context.createBuffer(1, size, rate);
    buffer.getChannelData(0).set(decoded.getChannelData(0).subarray(begin, begin + size));
    return { ...p, buffer, offset: 0, loopStart: p.sustainStart ?? 0, loopEnd: size / rate, gain: 0.75,
      overlap: 0.05, connectedLead: p.lead ?? 0.065, paired: true };
  });
}
