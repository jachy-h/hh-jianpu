import { spectrum } from './recordingEnhancement';

const db = (power: number) => 10 * Math.log10(Math.max(1e-12, power));
const clamp = (value: number) => Math.min(100, Math.max(0, value));
const percentile = (data: number[], p: number) => data[Math.floor((data.length - 1) * p)] ?? -120;

export const criteria = [
  ['估计信噪比', 'dB', 25, '有效段中位电平减去低电平段中位值，60 dB 得满分，按比例计分。至少需要 3 帧低电平，弱音可能被当作底噪。'],
  ['清晰度', '%', 20, '突出谱峰及相邻频点的能量占比，达到 85% 满分，按比例计分。气声和打击乐可能偏低。'],
  ['音色自然度', '%', 20, '以相邻稳态窗口的频带分布重合度近似，平均重合度达到 95% 满分，按比例计分。快速换音可能降低读数，不能判断主观音色。'],
  ['动态表现', 'dB', 15, '有效段电平第 90 与第 10 百分位之差。达到 6 dB 满分，每少 1 dB 扣 5 分。持续长音也可能低于此值。'],
  ['失真控制', '%', 10, '近满幅样本占比（绝对幅度 ≥ 0.999）。从 100 分起，每增加 0.01 个百分点扣 10 分，无法检测全部失真。'],
  ['响度合理性', 'dBFS', 10, '有效段 RMS，−24 至 −14 满分，每偏离 1 dB 扣 4 分。仅反映信号电平，未测量 LUFS。'],
] as const;

export function measure(channels: Float32Array[], rate: number) {
  const frames: number[] = [];
  const length = channels[0].length;
  const size = Math.round(rate * 0.05);
  let sum = 0;
  let near = 0;
  for (let start = 0; start < length; start += size) {
    const end = Math.min(start + size, length);
    let power = 0;
    for (const channel of channels) {
      for (let i = start; i < end; i++) {
        power += channel[i] ** 2;
        if (Math.abs(channel[i]) >= 0.999) near++;
      }
    }
    sum += power;
    frames.push(db(power / ((end - start) * channels.length)));
  }
  const sorted = [...frames].sort((a, b) => a - b);
  const gate = Math.max(-70, percentile(sorted, 0.95) - 25);
  const active = sorted.filter(v => v > gate);
  const low = sorted.filter(v => v <= gate);
  const quiet = low.length >= 3 ? percentile(low, 0.5) : null;
  const snr = quiet === null || !active.length ? null : percentile(active, 0.5) - quiet;
  const dynamic = percentile(active, 0.9) - percentile(active, 0.1);
  const { bands, clarity, stability, harmonics } = spectrum(channels, rate, gate);
  const count = length * channels.length;
  const rms = db(sum / (count || 1));
  const loudness = db(active.reduce((s, v) => s + 10 ** (v / 10), 0) / (active.length || 1));
  const clipping = near * 100 / (count || 1);
  const values = [snr, clarity, stability, dynamic, clipping, loudness] as const;
  const scores = [snr === null ? null : clamp(snr / 0.6), clamp(clarity / 0.85),
    stability === null ? null : clamp(stability / 0.95), clamp(70 + dynamic * 5),
    clamp(100 - clipping * 1000), clamp(100 - Math.max(0, -24 - loudness, loudness + 14) * 4)];
  const weight = scores.reduce<number>((s, v, i) => s + (v === null ? 0 : criteria[i][2]), 0);
  const contributions = scores.map((v, i) => (v ?? 0) * criteria[i][2] / weight);
  const total = active.length < 10 || length < rate / 2 ? null : contributions.reduce((s, v) => s + v, 0);
  return { values, scores, total, bands, rms, contributions, quiet, harmonics, framesDb: frames };
}

export type Quality = ReturnType<typeof measure>;

/** 只在同一录音的前后版本间比较，不参与单轨打分。 */
export function compare(before: Quality, after: Quality) {
  let original = 0;
  let retained = 0;
  for (let i = 1; i < before.framesDb.length; i++) {
    const rise = before.framesDb[i] - before.framesDb[i - 1];
    if (rise < 6 || before.framesDb[i] < Math.max(-60, before.rms - 15)) continue;
    original += rise;
    retained += Math.min(rise, Math.max(0, after.framesDb[i] - after.framesDb[i - 1]));
  }
  const harmonic = before.harmonics.reduce((s, v) => s + v, 0);
  const common = before.harmonics.reduce((s, v, i) => s + Math.min(v, after.harmonics[i] ?? 0), 0);
  return {
    noise: before.quiet === null || after.quiet === null ? null : before.quiet - after.quiet,
    harmonic: harmonic > 0 ? 100 * common / harmonic : null,
    transient: original ? 100 * retained / original : null,
    shift: before.bands.reduce((s, v, i) => s + Math.abs(v - after.bands[i]), 0) / 2,
  };
}
