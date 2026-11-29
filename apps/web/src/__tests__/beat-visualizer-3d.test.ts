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
import {
  ISLAND_MODELS,
  resolveIslandModel,
} from '../features/beat-visualizer-lab/scene3d/islandModelData';
import {
  normalizeBeatNotes,
  resolveNoteFrame,
} from '../features/beat-visualizer-lab/scene3d/notes';
import { METERS, PATH_STYLES, isAccentBeat, normalizeAccentBeats } from '../features/beat-visualizer-lab/scene3d/types';

const platformZ = (index: number, spacing = PLATFORM_SPACING): number =>
  platformDepth(index, spacing);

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
        expect(Math.abs(sample.y)).toBeLessThan(7);
        expect(sample.radius).toBeGreaterThan(0.9);
        expect(sample.radius).toBeLessThan(1.45);
      }
    }
  });

  it('岛在世界里按拍距固定排开，不再相对球滚动', () => {
    for (const beat of [0, 1, 7, 42]) {
      expect(platformZ(beat)).toBeCloseTo(-beat * PLATFORM_SPACING, 6);
      expect(platformZ(beat + 1)).toBeCloseTo(platformZ(beat) - PLATFORM_SPACING, 6);
      expect(platformZ(beat - 1)).toBeCloseTo(platformZ(beat) + PLATFORM_SPACING, 6);
    }
  });

  it('球在一拍内沿 Z 线性前进', () => {
    const start = sampleBallPose('curve', 0, 120);
    expect(start.z).toBeCloseTo(0, 6);

    const mid = sampleBallPose('curve', 0.5, 120);
    expect(mid.z).toBeCloseTo(-PLATFORM_SPACING * 0.5, 6);

    const three = sampleBallPose('curve', 1 / 6, 120, 'wave', [3, 1, 1, 1] as const);
    expect(three.z).toBeCloseTo(ISLAND_MODELS.threeAscending.pads[1].z * 0.5, 6);
  });

  it('前后多拍平台仍按一个间距依次排开', () => {
    for (let index = -1; index < 8; index += 1) {
      expect(platformZ(index) - platformZ(index + 1)).toBeCloseTo(PLATFORM_SPACING, 6);
    }
  });

  it('每个音符时刻，球正好位于对应台地的世界位置', () => {
    const cases = [
      { beat: 0, beatNotes: [4, 1, 1, 1] as const, model: ISLAND_MODELS.four },
      { beat: 1, beatNotes: [1, 3, 1, 1] as const, model: ISLAND_MODELS.threeAscending },
      { beat: 2, beatNotes: [1, 1, 3, 1] as const, model: ISLAND_MODELS.threeSaddle },
    ];
    for (const { beat, beatNotes, model } of cases) {
      for (let note = 0; note < model.pads.length; note += 1) {
        const pose = sampleBallPose(
          'curve',
          beat + note / model.pads.length,
          120,
          'wave',
          beatNotes,
        );
        const padZ = platformZ(beat) + model.pads[note].z;
        expect(pose.z).toBeCloseTo(padZ, 6);
      }
    }
  });

  it('三级拍按三拍轮换「低-高-更高」和「低-高-低」', () => {
    expect(resolveIslandModel(0, 3).id).toBe('threeAscending');
    expect(resolveIslandModel(1, 3).id).toBe('threeAscending');
    expect(resolveIslandModel(2, 3).id).toBe('threeSaddle');
    expect(resolveIslandModel(3, 3).id).toBe('threeAscending');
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

  it('起伏预设的振幅与粗糙度差异足够明显', () => {
    const samplePreset = (preset: 'wave' | 'rolling' | 'ridged' | 'turbulent' | 'calm'): number[] =>
      Array.from({ length: 240 }, (_, index) => samplePath('curve', index, preset).y);
    const range = (values: number[]): number => Math.max(...values) - Math.min(...values);
    const roughness = (values: number[]): number => {
      let total = 0;
      for (let index = 1; index < values.length; index += 1) {
        total += Math.abs(values[index] - values[index - 1]);
      }
      return total / (values.length - 1);
    };

    const wave = samplePreset('wave');
    const rolling = samplePreset('rolling');
    const ridged = samplePreset('ridged');
    const turbulent = samplePreset('turbulent');
    const calm = samplePreset('calm');

    // 大起大落、宽缓丘陵、尖锐山脊、高频乱流都明显高于接近平坦的 calm。
    expect(range(wave)).toBeGreaterThan(8);
    expect(range(rolling)).toBeGreaterThan(5);
    expect(range(ridged)).toBeGreaterThan(5);
    expect(range(turbulent)).toBeGreaterThan(5.5);
    expect(range(calm)).toBeLessThan(1);
    expect(range(wave)).toBeGreaterThan(range(calm) * 8);

    // 山脊比丘陵更陡，湍流比丘陵更碎，calm 基本不动。
    expect(roughness(ridged)).toBeGreaterThan(roughness(rolling) * 2);
    expect(roughness(turbulent)).toBeGreaterThan(roughness(rolling) * 3);
    expect(roughness(calm)).toBeLessThan(roughness(rolling) * 0.2);
  });

  it('每个起伏预设都有足够长的连续下降段', () => {
    const longestRuns = (
      preset: 'wave' | 'rolling' | 'ridged' | 'turbulent' | 'calm',
    ): { up: number; down: number; drop: number } => {
      let up = 0;
      let down = 0;
      let maxUp = 0;
      let maxDown = 0;
      let currentDrop = 0;
      let maxDrop = 0;
      let previous = samplePath('curve', 0, preset).y;
      for (let index = 1; index < 600; index += 1) {
        const value = samplePath('curve', index, preset).y;
        const delta = value - previous;
        previous = value;
        if (delta > 1e-9) {
          up += 1;
          down = 0;
          currentDrop = 0;
          maxUp = Math.max(maxUp, up);
        } else if (delta < -1e-9) {
          down += 1;
          up = 0;
          currentDrop += delta;
          maxDown = Math.max(maxDown, down);
          maxDrop = Math.max(maxDrop, -currentDrop);
        } else {
          up = 0;
          down = 0;
        }
      }
      expect(maxUp).toBeGreaterThan(0);
      return { up: maxUp, down: maxDown, drop: maxDrop };
    };

    const wave = longestRuns('wave');
    const rolling = longestRuns('rolling');
    const ridged = longestRuns('ridged');
    const turbulent = longestRuns('turbulent');
    const calm = longestRuns('calm');

    // 不允许只有零星一两拍的下坡，每个预设都要有明显的连续下行。
    expect(wave.down).toBeGreaterThanOrEqual(14);
    expect(rolling.down).toBeGreaterThanOrEqual(24);
    expect(ridged.down).toBeGreaterThanOrEqual(8);
    expect(turbulent.down).toBeGreaterThanOrEqual(5);
    expect(calm.down).toBeGreaterThanOrEqual(15);

    // 下坡的总落差也要足够明显。
    expect(wave.drop).toBeGreaterThan(7);
    expect(rolling.drop).toBeGreaterThan(4);
    expect(ridged.drop).toBeGreaterThan(3);
    expect(turbulent.drop).toBeGreaterThan(2.5);

    // 下坡长度不能明显短于上坡，避免整体观感只会爬升。
    for (const runs of [wave, rolling, ridged, turbulent, calm]) {
      expect(runs.down).toBeGreaterThanOrEqual(Math.ceil(runs.up * 0.8));
    }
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
      expect(pose.z).toBeCloseTo(-beat * PLATFORM_SPACING, 6);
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

  it('用户标记的重拍会去重、排序并丢弃越界值', () => {
    expect(normalizeAccentBeats([3, 0, 3, 9, -1, 1.5], 4)).toEqual([0, 3]);
    expect(normalizeAccentBeats([], 4)).toEqual([]);
  });

  it('重拍判定按小节循环，负索引同样正确', () => {
    expect(isAccentBeat(0, 4, [0])).toBe(true);
    expect(isAccentBeat(4, 4, [0])).toBe(true);
    expect(isAccentBeat(-4, 4, [0])).toBe(true);
    expect(isAccentBeat(1, 4, [0])).toBe(false);
    expect(isAccentBeat(7, 4, [3])).toBe(true);
    expect(isAccentBeat(3, 6, [0, 3])).toBe(true);
  });
});

describe('拍内音符', () => {
  it('把逐拍音符数限制为 1–4，缺失或非法值回退为 1', () => {
    expect(normalizeBeatNotes([2, 0, 5, 3], 4)).toEqual([2, 1, 1, 3]);
    expect(normalizeBeatNotes([2.5], 3)).toEqual([1, 1, 1]);
    expect(normalizeBeatNotes([4, 2], 6)).toEqual([4, 2, 1, 1, 1, 1]);
  });

  it('按拍内音符数解析当前音符与相位', () => {
    const beatNotes = [2, 3, 1, 4] as const;
    expect(resolveNoteFrame(0, 4, beatNotes)).toMatchObject({
      beat: 0, beatIndex: 0, beatNote: 2, noteIndex: 0, notePhase: 0, absoluteNote: 0,
    });
    expect(resolveNoteFrame(0.25, 4, beatNotes)).toMatchObject({ noteIndex: 0, notePhase: 0.5 });
    expect(resolveNoteFrame(0.5, 4, beatNotes)).toMatchObject({ noteIndex: 1, notePhase: 0, absoluteNote: 1 });
    expect(resolveNoteFrame(1.5, 4, beatNotes)).toMatchObject({
      beat: 1, beatNote: 3, noteIndex: 1, notePhase: 0.5, absoluteNote: 3,
    });
    // 第 2 小节第 1 拍：前面 2+3+1+4 = 10 个音符。
    expect(resolveNoteFrame(4, 4, beatNotes)).toMatchObject({ barIndex: 1, absoluteNote: 10 });
    expect(resolveNoteFrame(4.5, 4, beatNotes)).toMatchObject({ noteIndex: 1, absoluteNote: 11 });
  });

  it('多音符拍的每个音符点都精确落在对应台阶上', () => {
    const beatNotes = [4, 1, 1, 1] as const;
    const model = ISLAND_MODELS.four;
    const base = samplePath('curve', 0);
    for (let note = 0; note < 4; note += 1) {
      const pose = sampleBallPose('curve', note / 4, 120, 'wave', beatNotes);
      const pad = model.pads[note];
      expect(pose.x).toBeCloseTo(base.x + pad.x, 6);
      expect(pose.y).toBeCloseTo(base.y + pad.height, 6);
      expect(pose.z).toBeCloseTo(pad.z, 6);
      expect(pose.beatNote).toBe(4);
      expect(pose.noteIndex).toBe(note);
    }
    expect(model.profile).toEqual([0, 0.35, 0.7, 1.05]);
    expect(ISLAND_MODELS.threeSaddle.profile).toEqual([0, 0.55, 0]);
  });

  it('拍内小跳低于跨拍大跳', () => {
    const beatNotes = [2, 1, 1, 1] as const;
    const inside = sampleBallPose('curve', 0.25, 120, 'wave', beatNotes);
    const across = sampleBallPose('curve', 0.75, 120, 'wave', beatNotes);
    expect(inside.isCrossBeat).toBe(false);
    expect(across.isCrossBeat).toBe(true);
    expect(inside.height).toBeLessThan(across.height);
  });
});
