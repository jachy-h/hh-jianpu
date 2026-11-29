import { describe, expect, it } from 'vitest';
import {
  buildPresetCurve,
  buildPresetCurves,
  movingAverage,
  samplePresetHeights,
  summarizePreset,
} from '../features/beat-visualizer-lab/presetCurves';
import { samplePath } from '../features/beat-visualizer-lab/scene3d/path';
import { NOISE_PRESETS } from '../features/beat-visualizer-lab/scene3d/types';

describe('presetCurves', () => {
  it('采样高度与三维路径共用同一套预设算法', () => {
    for (const option of NOISE_PRESETS) {
      const heights = samplePresetHeights(option.id, 32);
      const pathHeights = Array.from({ length: 32 }, (_, index) => samplePath('curve', index, option.id).y);
      expect(heights).toEqual(pathHeights);
    }
  });

  it('构建全部预设时保持 NOISE_PRESETS 的顺序与长度', () => {
    const curves = buildPresetCurves(48, 9);
    expect(curves.map((curve) => curve.preset)).toEqual(NOISE_PRESETS.map((option) => option.id));
    for (const curve of curves) {
      expect(curve.heights).toHaveLength(48);
      expect(curve.trend).toHaveLength(48);
    }
  });

  it('滑动平均保留长度、常数序列不变，并在边缘收窄窗口', () => {
    expect(movingAverage([], 5)).toEqual([]);
    expect(movingAverage([2, 2, 2, 2], 3)).toEqual([2, 2, 2, 2]);
    expect(movingAverage([0, 10], 5)).toEqual([5, 5]);
    expect(movingAverage([0, 0, 9, 0, 0], 3)).toEqual([0, 3, 3, 3, 0]);
  });

  it('趋势线比原始线更平滑', () => {
    const curve = buildPresetCurve('turbulent', 160, 9);
    const roughness = (values: readonly number[]): number => {
      let total = 0;
      for (let index = 1; index < values.length; index += 1) {
        total += Math.abs(values[index] - values[index - 1]);
      }
      return total / (values.length - 1);
    };
    expect(roughness(curve.trend)).toBeLessThan(roughness(curve.heights));
  });

  it('汇总振幅、平均变化与最长连续涨跌段', () => {
    expect(summarizePreset([0, 1, 2, 1, 0])).toEqual({
      range: 2,
      meanChange: 1,
      longestRise: 2,
      longestFall: 2,
    });
    expect(summarizePreset([1])).toEqual({
      range: 0,
      meanChange: 0,
      longestRise: 0,
      longestFall: 0,
    });
  });

  it('每种预设都保留连续下行段，符合三维页面的起伏设计', () => {
    for (const option of NOISE_PRESETS) {
      const { longestFall } = summarizePreset(samplePresetHeights(option.id, 240));
      expect(longestFall).toBeGreaterThan(1);
    }
  });
});
