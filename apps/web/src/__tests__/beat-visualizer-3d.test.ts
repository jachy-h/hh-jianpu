import { describe, expect, it } from 'vitest';
import {
  BPM_MAX,
  BPM_MIN,
  clampBpm,
  fbm1D,
  jumpHeightForBpm,
  jumpOffset,
  noise1D,
  platformSpacingForBpm,
  PLATFORM_SPACING,
  secondsPerBeat,
} from '../features/beat-visualizer-lab/scene3d/math';
import {
  platformDepth,
  sampleBallPose,
  samplePath,
} from '../features/beat-visualizer-lab/scene3d/path';
import { METERS, PATH_STYLES } from '../features/beat-visualizer-lab/scene3d/types';

describe('三维节拍器路径', () => {
  it('同一索引始终采样到相同平台', () => {
    for (let index = -20; index < 60; index += 1) {
      expect(samplePath('curve', index)).toEqual(samplePath('curve', index));
    }
  });

  it('三种路径模板都保持在安全范围内', () => {
    for (const style of PATH_STYLES.map((item) => item.id)) {
      for (let index = 0; index < 120; index += 1) {
        const sample = samplePath(style, index);
        expect(Number.isFinite(sample.x)).toBe(true);
        expect(Math.abs(sample.x)).toBeLessThan(3.2);
        expect(Math.abs(sample.y)).toBeLessThan(3.6);
        expect(sample.radius).toBeGreaterThan(0.9);
        expect(sample.radius).toBeLessThan(1.45);
      }
    }
  });

  it('平台在整数拍抵达球所在的 Z = 0 平面', () => {
    for (const beat of [0, 1, 7, 42]) {
      expect(platformDepth(beat, beat, PLATFORM_SPACING)).toBe(0);
      expect(platformDepth(beat + 1, beat, PLATFORM_SPACING)).toBe(-PLATFORM_SPACING);
      expect(platformDepth(beat - 1, beat, PLATFORM_SPACING)).toBe(PLATFORM_SPACING);
    }
  });

  it('平台间距随 BPM 变化：高 BPM 更近，低 BPM 更远', () => {
    expect(platformSpacingForBpm(BPM_MIN)).toBeGreaterThan(platformSpacingForBpm(120));
    expect(platformSpacingForBpm(120)).toBeCloseTo(PLATFORM_SPACING, 6);
    expect(platformSpacingForBpm(BPM_MAX)).toBeLessThan(platformSpacingForBpm(120));
    expect(platformSpacingForBpm(240)).toBeLessThan(platformSpacingForBpm(180));
  });

  it('路径使用稳定噪声上下起伏，而不是单调向上', () => {
    const heights = Array.from({ length: 64 }, (_, index) => samplePath('hills', index).y);
    const min = Math.min(...heights);
    const max = Math.max(...heights);
    expect(max - min).toBeGreaterThan(1.2);
    let rises = 0;
    let falls = 0;
    for (let index = 1; index < heights.length; index += 1) {
      if (heights[index] > heights[index - 1]) rises += 1;
      else if (heights[index] < heights[index - 1]) falls += 1;
    }
    expect(rises).toBeGreaterThan(8);
    expect(falls).toBeGreaterThan(8);
  });

  it('不同起伏预设产生不同幅度与形态', () => {
    const sampledRange = (preset: 'wave' | 'rolling' | 'ridged' | 'turbulent' | 'calm'): number => {
      const heights = Array.from({ length: 80 }, (_, index) => samplePath('curve', index, preset).y);
      return Math.max(...heights) - Math.min(...heights);
    };
    expect(sampledRange('wave')).toBeGreaterThan(sampledRange('calm'));
    expect(sampledRange('rolling')).toBeGreaterThan(sampledRange('calm'));
    expect(sampledRange('ridged')).toBeGreaterThan(sampledRange('calm'));
    expect(sampledRange('turbulent')).toBeGreaterThan(sampledRange('calm'));
  });
});

describe('三维节拍器噪声', () => {
  it('噪声与分形噪声是可重复的', () => {
    for (let index = 0; index < 32; index += 1) {
      expect(noise1D(index * 0.37, 9)).toBe(noise1D(index * 0.37, 9));
      expect(fbm1D(index * 0.21, 11, 3)).toBe(fbm1D(index * 0.21, 11, 3));
    }
  });

  it('噪声保持在 [-1, 1] 附近', () => {
    for (let index = -100; index < 100; index += 1) {
      expect(Math.abs(noise1D(index * 0.23, 5))).toBeLessThanOrEqual(1);
      expect(Math.abs(fbm1D(index * 0.17, 7, 4))).toBeLessThanOrEqual(1);
    }
  });
});

describe('三维节拍器小球运动', () => {
  it('整数拍准确落在平台表面', () => {
    for (const beat of [0, 1, 5, 13, 40]) {
      const pose = sampleBallPose('curve', beat, 120);
      const platform = samplePath('curve', beat);
      expect(pose.x).toBeCloseTo(platform.x, 6);
      expect(pose.y).toBeCloseTo(platform.y, 6);
      expect(pose.phase).toBeCloseTo(0, 6);
    }
  });

  it('拍中会抬升到平台之上，且拍点两端回到零偏移', () => {
    expect(jumpOffset(0, 2)).toBeCloseTo(0, 6);
    expect(jumpOffset(1, 2)).toBeCloseTo(0, 6);
    expect(jumpOffset(0.5, 2)).toBeGreaterThan(1.9);
    expect(jumpOffset(0.25, 2)).toBeCloseTo(jumpOffset(0.75, 2), 6);
  });

  it('BPM 越高，跳跃越矮且每拍越短', () => {
    expect(jumpHeightForBpm(BPM_MIN)).toBeGreaterThan(jumpHeightForBpm(BPM_MAX));
    expect(secondsPerBeat(BPM_MIN)).toBeGreaterThan(secondsPerBeat(BPM_MAX));
    expect(secondsPerBeat(120)).toBeCloseTo(0.5, 6);
  });

  it('BPM 被限制在 40–240', () => {
    expect(clampBpm(10)).toBe(BPM_MIN);
    expect(clampBpm(999)).toBe(BPM_MAX);
    expect(clampBpm(119.6)).toBe(120);
  });
});

describe('三维节拍器拍号', () => {
  it('6/8 有六拍并以第 1、4 拍为重拍', () => {
    expect(METERS['6/8'].beatsPerBar).toBe(6);
    expect(METERS['6/8'].beatUnit).toBe(8);
    expect(METERS['6/8'].accentBeats).toEqual([0, 3]);
  });

  it('2/4、3/4、4/4 均以第一拍为重拍', () => {
    expect(METERS['2/4'].accentBeats).toEqual([0]);
    expect(METERS['3/4'].accentBeats).toEqual([0]);
    expect(METERS['4/4'].accentBeats).toEqual([0]);
  });
});
