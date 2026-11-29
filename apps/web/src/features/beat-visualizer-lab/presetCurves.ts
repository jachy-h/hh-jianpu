import { heightForPreset } from './scene3d/path';
import { NOISE_PRESETS } from './scene3d/types';
import type { NoisePreset } from './scene3d/types';

/** 起伏曲线默认的趋势窗口（拍）。 */
export const DEFAULT_TREND_WINDOW = 9;

export interface PresetCurve {
  readonly preset: NoisePreset;
  /** 每一拍的原始高度。 */
  readonly heights: readonly number[];
  /** 滑动平均后的趋势高度，与 heights 等长。 */
  readonly trend: readonly number[];
}

export interface PresetSummary {
  /** 最高点与最低点之差。 */
  readonly range: number;
  /** 相邻两拍高度差的绝对值平均，用来衡量曲线的粗糙度。 */
  readonly meanChange: number;
  /** 连续上升的最长拍数。 */
  readonly longestRise: number;
  /** 连续下降的最长拍数。 */
  readonly longestFall: number;
}

const EPSILON = 1e-9;

/** 按拍序采样某个起伏预设的原始高度。 */
export const samplePresetHeights = (preset: NoisePreset, count: number): number[] =>
  Array.from({ length: Math.max(0, count) }, (_, index) => heightForPreset(preset, index));

/** 居中滑动平均；边缘处的窗口会自动收窄，输出长度保持不变。 */
export const movingAverage = (values: readonly number[], window: number): number[] => {
  if (values.length === 0) return [];
  const size = Math.max(1, Math.round(window));
  if (size === 1) return values.slice();
  const before = Math.floor((size - 1) / 2);
  const after = size - 1 - before;
  const prefix = [0];
  for (const value of values) prefix.push(prefix[prefix.length - 1] + value);

  return values.map((_, index) => {
    const start = Math.max(0, index - before);
    const end = Math.min(values.length - 1, index + after);
    return (prefix[end + 1] - prefix[start]) / (end - start + 1);
  });
};

/** 构建某一预设的原始曲线与趋势曲线。 */
export const buildPresetCurve = (
  preset: NoisePreset,
  count: number,
  window: number = DEFAULT_TREND_WINDOW,
): PresetCurve => {
  const heights = samplePresetHeights(preset, count);
  return { preset, heights, trend: movingAverage(heights, window) };
};

/** 一次构建全部五种预设，顺序与 NOISE_PRESETS 一致。 */
export const buildPresetCurves = (
  count: number,
  window: number = DEFAULT_TREND_WINDOW,
): PresetCurve[] => NOISE_PRESETS.map((option) => buildPresetCurve(option.id, count, window));

/** 汇总曲线的振幅、粗糙度与最长连续涨跌段。 */
export const summarizePreset = (values: readonly number[]): PresetSummary => {
  if (values.length < 2) {
    return { range: 0, meanChange: 0, longestRise: 0, longestFall: 0 };
  }

  let min = values[0];
  let max = values[0];
  let changeTotal = 0;
  let rise = 0;
  let fall = 0;
  let longestRise = 0;
  let longestFall = 0;

  for (let index = 1; index < values.length; index += 1) {
    const previous = values[index - 1];
    const value = values[index];
    min = Math.min(min, value);
    max = Math.max(max, value);
    const delta = value - previous;
    changeTotal += Math.abs(delta);

    if (delta > EPSILON) {
      rise += 1;
      fall = 0;
    } else if (delta < -EPSILON) {
      fall += 1;
      rise = 0;
    } else {
      rise = 0;
      fall = 0;
    }
    longestRise = Math.max(longestRise, rise);
    longestFall = Math.max(longestFall, fall);
  }

  return {
    range: max - min,
    meanChange: changeTotal / (values.length - 1),
    longestRise,
    longestFall,
  };
};
