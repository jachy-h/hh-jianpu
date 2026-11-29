import { clamp, fbm1D, jumpHeightForBpm, lerp, PLATFORM_SPACING, smoothstep } from './math';
import { DEFAULT_BEAT_NOTES, noteCountForBeat } from './notes';
import {
  padForNote,
  resolveIslandModel,
} from './islandModelData';
import type { IslandModelResolver } from './islandModelData';
import type { BeatNote, NoisePreset, PathStyle } from './types';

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
  /** 球在地面上的横向位置；不含跳跃弧线。 */
  readonly x: number;
  /** 球在地面上的高度；不含跳跃弧线。 */
  readonly y: number;
  /** 球的世界 Z；前进方向为负。 */
  readonly z: number;
  /** 当前这一小跳内的相位，0–1。 */
  readonly phase: number;
  /** 当前这一小跳的高度。 */
  readonly height: number;
  readonly fromIndex: number;
  readonly toIndex: number;
  readonly noteIndex: number;
  readonly beatNote: BeatNote;
  /** 是否是跨拍大跳（而不是同一座岛内的细分小跳）。 */
  readonly isCrossBeat: boolean;
  readonly lean: number;
}

export interface MutableBallPose {
  x: number;
  y: number;
  z: number;
  phase: number;
  height: number;
  fromIndex: number;
  toIndex: number;
  noteIndex: number;
  beatNote: BeatNote;
  isCrossBeat: boolean;
  lean: number;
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

/**
 * 某一拍在起伏预设中的高度（世界单位）。
 *
 * 三维场景用它决定平台纵向位置；`/labs/beat-curves` 也用同一函数
 * 绘制趋势曲线，保证页面展示与实际地形一致。
 */
export function heightForPreset(preset: NoisePreset, index: number): number {
  switch (preset) {
    // 超低频多倍频丘陵：坡很长，连续下降段比上升段更常见。
    case 'rolling':
      return (
        3.8 * fbm1D(index * 0.055 + 2.2, 71, 2) +
        1.1 * fbm1D(index * 0.15 + 5.1, 11, 2)
      );
    // 山脊噪声：1-|noise| 产生窄峰，平方后只保留高耸的山脊线；
    // 叠加一条慢波，让山脊之间也有连续下行。
    case 'ridged': {
      const ridge = 1 - Math.abs(fbm1D(index * 0.12 + 1.3, 91, 3));
      const detail = 1 - Math.abs(fbm1D(index * 0.38 + 3.7, 131, 2));
      return (
        4.8 * ridge * ridge
        - 1.9
        + 1.2 * Math.sin(index * 0.065 + 1.2)
        + 0.5 * (detail - 0.5)
      );
    }
    // 湍流：慢波提供连续起伏的大趋势，高频 warped fbm 只负责打碎表面。
    case 'turbulent': {
      const warp = 2.4 * fbm1D(index * 0.55 + 1.1, 151, 2);
      return (
        2.4 * fbm1D(index * 0.5 + warp, 101, 3)
        + 1.9 * Math.sin(index * 0.075 + 0.4)
        + 0.4 * Math.sin(index * 1.05)
      );
    }
    // 接近平坦，只保留轻微起伏。
    case 'calm':
      return 0.45 * fbm1D(index * 0.075 + 3.3, 13, 2) + 0.08 * Math.sin(index * 0.21);
    // 长波正弦：降低频率后坡度更长，能连续上升十几拍，也能连续下降十几拍。
    case 'wave':
    default:
      return (
        3.9 * Math.sin(index * 0.22 + 0.7) +
        1.7 * Math.sin(index * 0.09 + 2.4) +
        0.1 * Math.sin(index * 0.6 + 1.1)
      );
  }
}

export const createPathSample = (): MutablePathSample => ({ x: 0, y: 0, radius: 1.2, rotation: 0 });

export const samplePath = (style: PathStyle, index: number, noise: NoisePreset = 'wave'): PathSample =>
  samplePathInto(style, index, createPathSample(), noise);

/**
 * 球在连续拍位置 q 时的姿态。
 * 同一拍内会按拍内音符数拆成多级台阶，球在台阶之间做小跳，跨拍时做一次大跳。
 * 整数拍与每个拍内音符点都会精确落在对应台阶的顶面。
 */
export const sampleBallPoseInto = (
  style: PathStyle,
  positionBeats: number,
  bpm: number,
  out: MutableBallPose,
  fromSample: MutablePathSample,
  toSample: MutablePathSample,
  noise: NoisePreset = 'wave',
  beatNotes: readonly BeatNote[] = DEFAULT_BEAT_NOTES,
  beatsPerBar = 4,
  resolveModel: IslandModelResolver = resolveIslandModel,
  spacing: number = PLATFORM_SPACING,
): MutableBallPose => {
  const q = Math.max(0, positionBeats);
  const fromIndex = Math.floor(q);
  const fromCount = noteCountForBeat(fromIndex, beatsPerBar, beatNotes);
  const beatPhase = q - fromIndex;
  const local = beatPhase * fromCount;
  const noteIndex = Math.min(fromCount - 1, Math.max(0, Math.floor(local)));
  const hopPhase = local - noteIndex;
  const isCrossBeat = noteIndex + 1 >= fromCount;
  const toIndex = isCrossBeat ? fromIndex + 1 : fromIndex;
  const toCount = noteCountForBeat(toIndex, beatsPerBar, beatNotes);
  const toNoteIndex = isCrossBeat ? 0 : noteIndex + 1;

  samplePathInto(style, fromIndex, fromSample, noise);
  samplePathInto(style, toIndex, toSample, noise);

  const fromPad = padForNote(resolveModel(fromIndex, fromCount), noteIndex);
  const toPad = padForNote(resolveModel(toIndex, toCount), toNoteIndex);
  const fromX = fromSample.x + fromPad.x;
  const fromY = fromSample.y + fromPad.height;
  const fromZ = -fromIndex * spacing + fromPad.z;
  const toX = toSample.x + toPad.x;
  const toY = toSample.y + toPad.height;
  const toZ = -toIndex * spacing + toPad.z;
  const eased = smoothstep(hopPhase);
  const fullHeight = jumpHeightForBpm(bpm);

  out.x = lerp(fromX, toX, eased);
  out.y = lerp(fromY, toY, eased);
  // 球沿 Z 匀速前进；x/y 仍用 smoothstep 做柔和的横向与高度过渡。
  out.z = lerp(fromZ, toZ, hopPhase);
  out.phase = hopPhase;
  out.height = isCrossBeat ? fullHeight : fullHeight * 0.55;
  out.fromIndex = fromIndex;
  out.toIndex = toIndex;
  out.noteIndex = noteIndex;
  out.beatNote = fromCount;
  out.isCrossBeat = isCrossBeat;
  out.lean = clamp((toX - fromX) * 0.12, -0.22, 0.22);
  return out;
};

export const createBallPose = (): MutableBallPose => ({
  x: 0,
  y: 0,
  z: 0,
  phase: 0,
  height: 0,
  fromIndex: 0,
  toIndex: 1,
  noteIndex: 0,
  beatNote: 1,
  isCrossBeat: false,
  lean: 0,
});

export const sampleBallPose = (
  style: PathStyle,
  positionBeats: number,
  bpm: number,
  noise: NoisePreset = 'wave',
  beatNotes: readonly BeatNote[] = DEFAULT_BEAT_NOTES,
  beatsPerBar = 4,
  resolveModel: IslandModelResolver = resolveIslandModel,
  spacing: number = PLATFORM_SPACING,
): BallPose =>
  sampleBallPoseInto(
    style,
    positionBeats,
    bpm,
    createBallPose(),
    createPathSample(),
    createPathSample(),
    noise,
    beatNotes,
    beatsPerBar,
    resolveModel,
    spacing,
  );

/**
 * 岛在世界坐标里的固定位置：第 i 拍 = -i × 拍距。
 * 球沿 Z 前进，镜头跟随；岛不再相对球滚动。
 */
export const platformDepth = (index: number, baseSpacing: number): number =>
  -index * baseSpacing;
