import { expect, it } from 'vitest';
import { compare, criteria, measure } from '../features/recording-enhancement/quality';

const rate = 48000;
const tone = Float32Array.from({ length: rate }, (_, i) => 0.5 * Math.sin(2 * Math.PI * i * 1500 / rate));

it('静音和短片段不参与评分', () => {
  expect(measure([new Float32Array(rate)], rate).total).toBeNull();
  expect(measure([tone.slice(0, 100)], rate).total).toBeNull();
});

it('识别频段、RMS 和相反相位的立体声，权重合计为 100', () => {
  const result = measure([tone, tone.map(x => -x)], rate);
  expect(result.rms).toBeCloseTo(-9.03, 2);
  expect(result.bands[3]).toBeGreaterThan(99);
  expect(result.values[2]).toBeCloseTo(100);
  expect(result.scores[0]).toBeNull();
  expect(criteria.reduce((s, item) => s + item[2], 0)).toBe(100);
  expect(result.total).toBeGreaterThan(0);
});

it('标记近满幅采样和频带偏移', () => {
  const other = measure([tone.map((_, i) => i % 2 ? 1 : -1)], rate);
  expect(other.values[4]).toBe(100);
  expect(other.scores[4]).toBe(0);
  expect(compare(measure([tone], rate), other).shift).toBeGreaterThan(99);
});

import { coverage, analyzeTrack } from '../features/recording-enhancement/track';

function played(...ranges: number[][]): TimeRanges {
  return { length: ranges.length, start: i => ranges[i][0], end: i => ranges[i][1] };
}

it('直接跳到末尾不给分，补听缺口才完成', () => {
  expect(coverage(played([9, 10]), 10).done).toBe(false);
  const skipped = coverage(played([0, 3], [6, 10]), 10);
  expect(skipped.done).toBe(false);
  expect(skipped.next).toBe(3);
  expect(skipped.fraction).toBeCloseTo(0.7);
  expect(coverage(played([0, 10]), 10).done).toBe(true);
  expect(coverage(played(), 10).fraction).toBe(0);
});

it('分段读数跟随真实信号变化', () => {
  const track = analyzeTrack([tone.map((v, i) => i < rate / 2 ? 0 : v)], rate);
  expect(track.frames).toHaveLength(2);
  expect(track.frames[0][5]).toBe(-120);
  expect(track.frames[1][5]).toBeCloseTo(-9.03, 2);
  expect(track.peaks[0]).toBe(0);
  expect(track.peaks[150]).toBeGreaterThan(0);
});

it('弱化静段只提高信噪比，不惩罚演奏动态或电平', () => {
  const clip = (gain: number) => measure([tone.map((v, i) => i < rate / 4 ? gain * v : v)], rate);
  const a = clip(0.02);
  const b = clip(0.002);
  expect(compare(a, b).noise).toBeCloseTo(20);
  expect(a.values[3]).toBeCloseTo(b.values[3]!);
  expect(a.values[5]).toBeCloseTo(b.values[5]!);
  expect(b.total).toBeGreaterThan(a.total!);
  expect(criteria.map(c => c[2])).toEqual([25, 20, 20, 15, 10, 10]);
});

it('谐波与瞬态单独比较，保留相同信号时分差为零', () => {
  const signal = tone.map((v, i) => i < rate / 4 ? 0 : v + 0.15 * Math.sin(2 * Math.PI * i * 3000 / rate));
  const q = measure([signal], rate);
  expect(compare(q, q).harmonic).toBeCloseTo(100);
  expect(compare(q, q).transient).toBeCloseTo(100);
  expect(compare(q, measure([tone], rate)).harmonic).toBeLessThan(1);
  expect(compare(q, measure([tone], rate)).transient).toBeCloseTo(0);
  expect(q.contributions.reduce((a, b) => a + b)).toBe(q.total);
});
