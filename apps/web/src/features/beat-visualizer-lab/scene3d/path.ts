import { fbm1D, jumpHeightForBpm, jumpOffset, lerp, smoothstep } from './math';
import type { NoisePreset, PathStyle } from './types';

export interface PathSample {
  /** 平台中心相对路径中线的横向偏移。 */
  readonly x: number;
  /** 平台上表面高度。 */
  readonly y: number;
  readonly radius: number;
  readonly rotation: number;
}

export interface MutablePathSample {
  x: number;
  y: number;
  radius: number;
  rotation: number;
}

export interface BallPose {
  readonly x: number;
  readonly y: number;
  readonly phase: number;
  readonly height: number;
  readonly fromIndex: number;
  readonly toIndex: number;
}

export interface MutableBallPose {
  x: number;
  y: number;
  phase: number;
  height: number;
  fromIndex: number;
  toIndex: number;
}

export const samplePathInto = (
  style: PathStyle,
  index: number,
  out: MutablePathSample,
  noise: NoisePreset = 'wave',
): MutablePathSample => {
  const i = index;
  // 横向/半径/旋转使用稳定噪声；纵向高度由用户选择的起伏预设决定。
  const lateralNoise = fbm1D(i * 0.17 + 1.7, 23, 3);
  const detailNoise = fbm1D(i * 0.37 + 2.9, 37, 2);
  const rotationNoise = fbm1D(i * 0.26 + 0.4, 53, 2);
  const height = heightForPreset(noise, i);

  let x = 0;
  let y = height;

  if (style === 'curve') {
    x = 2.15 * lateralNoise + 0.35 * Math.sin(i * 0.42);
  } else if (style === 'hills') {
    x = 0.9 * lateralNoise + 0.18 * Math.sin(i * 0.19 + 0.4);
    y *= 1.12;
  } else {
    x = 0.25 * lateralNoise;
    y *= 0.85;
  }

  out.x = x;
  out.y = y;
  out.radius = 1.16 + 0.16 * detailNoise + 0.05 * Math.sin(i * 1.63 + 0.7);
  out.rotation = 0.28 * rotationNoise + 0.08 * Math.sin(i * 1.9);
  return out;
};

function heightForPreset(preset: NoisePreset, index: number): number {
  switch (preset) {
    case 'rolling':
      return 1.9 * fbm1D(index * 0.13 + 2.2, 71, 3) + 0.6 * fbm1D(index * 0.31 + 5.1, 11, 2);
    case 'ridged': {
      const ridge = fbm1D(index * 0.17 + 1.3, 91, 3);
      return 1.7 * (1 - 2 * Math.abs(ridge)) + 0.5 * Math.sin(index * 0.5 + 0.2);
    }
    case 'turbulent':
      return 1.5 * fbm1D(index * 0.33 + 4.4, 101, 4) + 0.3 * Math.sin(index * 0.9);
    case 'calm':
      return 0.65 * fbm1D(index * 0.15 + 3.3, 13, 2) + 0.12 * Math.sin(index * 0.31);
    case 'wave':
    default:
      return (
        2.0 * Math.sin(index * 0.38 + 0.7) +
        0.7 * Math.sin(index * 0.13 + 2.4) +
        0.2 * fbm1D(index * 0.6, 5, 2)
      );
  }
};

export const createPathSample = (): MutablePathSample => ({ x: 0, y: 0, radius: 1.2, rotation: 0 });

export const samplePath = (style: PathStyle, index: number, noise: NoisePreset = 'wave'): PathSample =>
  samplePathInto(style, index, createPathSample(), noise);

/** 球在拍位置 q 时的局部姿态。整数拍恰好落在对应平台中心。 */
export const sampleBallPoseInto = (
  style: PathStyle,
  positionBeats: number,
  bpm: number,
  out: MutableBallPose,
  fromSample: MutablePathSample,
  toSample: MutablePathSample,
  noise: NoisePreset = 'wave',
): MutableBallPose => {
  const q = Math.max(0, positionBeats);
  const fromIndex = Math.floor(q);
  const toIndex = fromIndex + 1;
  const phase = q - fromIndex;
  samplePathInto(style, fromIndex, fromSample, noise);
  samplePathInto(style, toIndex, toSample, noise);
  const eased = smoothstep(phase);
  const height = jumpHeightForBpm(bpm);
  out.x = lerp(fromSample.x, toSample.x, eased);
  out.y = lerp(fromSample.y, toSample.y, eased) + jumpOffset(phase, height);
  out.phase = phase;
  out.height = height;
  out.fromIndex = fromIndex;
  out.toIndex = toIndex;
  return out;
};

export const createBallPose = (): MutableBallPose => ({
  x: 0,
  y: 0,
  phase: 0,
  height: 0,
  fromIndex: 0,
  toIndex: 1,
});

export const sampleBallPose = (
  style: PathStyle,
  positionBeats: number,
  bpm: number,
  noise: NoisePreset = 'wave',
): BallPose =>
  sampleBallPoseInto(style, positionBeats, bpm, createBallPose(), createPathSample(), createPathSample(), noise);

/** 平台在拍位置 q 时的前进方向坐标。索引大于当前拍的平台位于更远处（-Z）。 */
export const platformDepth = (index: number, positionBeats: number, spacing: number): number =>
  (positionBeats - index) * spacing;

