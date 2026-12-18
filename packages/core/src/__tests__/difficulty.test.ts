import { describe, expect, it } from 'vitest';
import {
  calculateDifficulty,
  calculateDifficultyWithProfile,
  DIFFICULTY_DIMENSIONS,
  DIFFICULTY_INSTRUMENTS,
  DIFFICULTY_LEVEL_STARS,
  DIFFICULTY_MAX_STARS,
  DIFFICULTY_PROFILES,
  extractDifficulty,
  parse,
  resolveDifficultyLevel,
  resolveDifficultyStars,
} from '../index.js';
import type { DifficultyDimension, Score } from '../index.js';

function parseScore(source: string): Score {
  const result = parse(source);
  expect(result.errors).toEqual([]);
  expect(result.score).not.toBeNull();
  return result.score as Score;
}

function dimensionScore(score: Score, instrument: 'xiao' | 'harmonica', dimension: DifficultyDimension): number {
  const result = calculateDifficulty(score, instrument);
  expect(result).not.toBeNull();
  return result!.breakdown.find(item => item.dimension === dimension)!.dimensionScore;
}

const SIMPLE = `---
拍号：4/4
速度：60
---
Q 1 2 3 4 | 5 6 7 1' | 1' 7 6 5 | 4 3 2 1 ||`;

const FAST = `---
拍号：4/4
速度：120
---
Q 1//2//3//4// 1//2//3//4// 1//2//3//4// 1//2//3//4// | 1//2//3//4// 1//2//3//4// 1//2//3//4// 1//2//3//4// | 1//2//3//4// 1//2//3//4// 1//2//3//4// 1//2//3//4// | 1//2//3//4// 1//2//3//4// 1//2//3//4// 1//2//3//4// ||`;

describe('曲谱难度模型', () => {
  it('画像权重合计为 1 且覆盖全部维度', () => {
    for (const instrument of DIFFICULTY_INSTRUMENTS) {
      const weights = DIFFICULTY_PROFILES[instrument].weights;
      const total = DIFFICULTY_DIMENSIONS.reduce((sum, dimension) => sum + weights[dimension], 0);
      expect(total).toBeCloseTo(1, 10);
      expect(Object.keys(weights).sort()).toEqual([...DIFFICULTY_DIMENSIONS].sort());
    }
  });

  it('提取六个维度并给出可核对的加权总分', () => {
    const score = parseScore(SIMPLE);
    const result = calculateDifficulty(score, 'xiao')!;
    expect(result.instrument).toBe('xiao');
    expect(result.version).toBe('1');
    expect(result.breakdown.map(item => item.dimension)).toEqual([...DIFFICULTY_DIMENSIONS]);
    for (const item of result.breakdown) {
      expect(item.dimensionScore).toBeGreaterThanOrEqual(0);
      expect(item.dimensionScore).toBeLessThanOrEqual(100);
      expect(item.contribution).toBeCloseTo(item.dimensionScore * item.weight, 2);
    }
    const weighted = result.breakdown.reduce((sum, item) => sum + item.dimensionScore * item.weight, 0);
    expect(result.total).toBe(Math.round(weighted));
    expect(result.total).toBeGreaterThanOrEqual(0);
    expect(result.total).toBeLessThanOrEqual(100);
    expect(result.level).toBe(resolveDifficultyLevel(result.total));
    expect(result.stars).toBe(resolveDifficultyStars(result.total));
    expect(result.stars).toBe(DIFFICULTY_LEVEL_STARS[result.level]);
    expect(result.stars).toBeGreaterThanOrEqual(1);
    expect(result.stars).toBeLessThanOrEqual(DIFFICULTY_MAX_STARS);
  });

  it('1–5 星评分支持半星并与等级阈值一致', () => {
    expect(DIFFICULTY_MAX_STARS).toBe(5);
    expect(Object.values(DIFFICULTY_LEVEL_STARS).sort()).toEqual([1, 2, 3, 4, 5]);
    for (const [total, expected] of [
      [0, 1], [9, 1], [10, 1.5], [19, 1.5],
      [20, 2], [29, 2], [30, 2.5], [39, 2.5],
      [40, 3], [49, 3], [50, 3.5], [59, 3.5],
      [60, 4], [69, 4], [70, 4.5], [79, 4.5],
      [80, 5], [100, 5],
    ]) {
      expect(resolveDifficultyStars(total)).toBe(expected);
    }
    for (let total = 0; total <= 100; total++) {
      const stars = resolveDifficultyStars(total);
      const base = DIFFICULTY_LEVEL_STARS[resolveDifficultyLevel(total)];
      expect(stars).toBeGreaterThanOrEqual(base);
      expect(stars - base).toBeLessThanOrEqual(0.5);
      expect(Number.isInteger(stars * 2)).toBe(true);
    }
  });

  it('相同输入结果一致', () => {
    const score = parseScore(SIMPLE);
    expect(calculateDifficulty(score, 'xiao')).toEqual(calculateDifficulty(score, 'xiao'));
    expect(calculateDifficulty(score, 'harmonica')).toEqual(calculateDifficulty(score, 'harmonica'));
  });

  it('短时值和高速度提高节奏维度分', () => {
    const simple = parseScore(SIMPLE);
    const fast = parseScore(FAST);
    expect(dimensionScore(fast, 'xiao', 'rhythm')).toBeGreaterThan(dimensionScore(simple, 'xiao', 'rhythm'));
    expect(calculateDifficulty(fast, 'xiao')!.total).toBeGreaterThan(calculateDifficulty(simple, 'xiao')!.total);
  });

  it('八度跳进提高音域与跳进维度分', () => {
    const stepwise = parseScore('Q 1 2 3 4 | 3 2 1 - ||');
    const leaps = parseScore("Q 1 5' 1 5' | 3 6, 3 6, ||");
    expect(dimensionScore(leaps, 'xiao', 'pitch')).toBeGreaterThan(dimensionScore(stepwise, 'xiao', 'pitch'));
  });

  it('变化音计入变化音维度并产生标记', () => {
    const plain = parseScore('Q 1 2 3 4 | 3 2 1 - ||');
    const chromatic = parseScore('Q 1 2 #4 b7 | 3 b6 1 - ||');
    const extracted = extractDifficulty(chromatic)!;
    const plainExtracted = extractDifficulty(plain)!;
    expect(dimensionScore(chromatic, 'xiao', 'chromatic')).toBeGreaterThan(0);
    expect(dimensionScore(plain, 'xiao', 'chromatic')).toBe(0);
    expect(extracted.flags).toContain('accidentals');
    expect(plainExtracted.flags).not.toContain('accidentals');
    const features = extracted.dimensions.find(item => item.dimension === 'chromatic')!.features;
    expect(features.accidentalNotes).toBeGreaterThan(0);
  });

  it('倚音、波音和顿音计入技巧维度并产生标记', () => {
    const plain = parseScore('Q 1 2 3 4 | 5 6 7 1\' ||');
    const ornamented = parseScore('Q ^4/ 5 ^6// 5 6 7 | ~1 ~~2 ~.3 4 |');
    const extracted = extractDifficulty(ornamented)!;
    expect(extracted.flags).toEqual(expect.arrayContaining(['grace', 'trill']));
    expect(dimensionScore(ornamented, 'xiao', 'technique')).toBeGreaterThan(dimensionScore(plain, 'xiao', 'technique'));
  });

  it('换气记号缩短连续乐句，降低气息维度分', () => {
    const continuous = parseScore('Q 1 2 3 4 | 5 6 7 1\' | 1\' 7 6 5 | 4 3 2 1 ||');
    const breathed = parseScore('Q 1 2 3 4 | v 5 6 7 1\' | v 1\' 7 6 5 | v 4 3 2 1 ||');
    expect(dimensionScore(continuous, 'xiao', 'phrasing')).toBeGreaterThan(
      dimensionScore(breathed, 'xiao', 'phrasing'),
    );
  });

  it('双声部与变拍号提高结构维度并产生标记', () => {
    const single = parseScore('Q 1 2 3 4 | 1 2 3 4 ||');
    const duet = parseScore(`---
拍号：4/4
---
Q[upper] 1 2 3 4 | 5 6 7 1' |
Q[lower] 1, 2, 3, 4 | 5, 6, 7, 1 |`);
    const changingMeter = parseScore('Q 1 2 3 4 | @3/4@ 1 2 3 | @4/4@ 1 2 3 4 ||');
    const duetResult = calculateDifficulty(duet, 'xiao')!;
    expect(duetResult.flags).toContain('duet');
    expect(duetResult.breakdown.find(item => item.dimension === 'structure')!.features.hasSecondaryVoice).toBe(1);
    expect(dimensionScore(duet, 'xiao', 'structure')).toBeGreaterThan(dimensionScore(single, 'xiao', 'structure'));
    expect(calculateDifficulty(changingMeter, 'xiao')!.flags).toContain('time-signature-change');
  });

  it('乐器画像改变权重，同一谱得到不同总分', () => {
    const continuous = parseScore(SIMPLE);
    const chromaticFast = parseScore(`---
拍号：4/4
速度：120
---
Q 1//#2//3//#4// b7//1//2//b3// #4//5//#6//7// 1//b2//2//#4// | 1//#2//3//#4// b7//1//2//b3// #4//5//#6//7// 1//b2//2//#4// ||`);
    expect(calculateDifficulty(continuous, 'xiao')!.total).toBeGreaterThan(calculateDifficulty(continuous, 'harmonica')!.total);
    expect(calculateDifficulty(chromaticFast, 'harmonica')!.total).toBeGreaterThan(calculateDifficulty(chromaticFast, 'xiao')!.total);
  });

  it('支持自定义权重画像', () => {
    const score = parseScore(FAST);
    const extracted = extractDifficulty(score)!;
    const rhythm = extracted.dimensions.find(item => item.dimension === 'rhythm')!.dimensionScore;
    const result = calculateDifficultyWithProfile(score, {
      instrument: 'xiao',
      weights: {
        rhythm: 1,
        pitch: 0,
        chromatic: 0,
        technique: 0,
        phrasing: 0,
        structure: 0,
      },
    })!;
    expect(result.total).toBe(Math.round(rhythm));
  });

  it('没有有效发声音符时返回 null', () => {
    const rests = parseScore('Q 0 0 0 0 ||');
    expect(calculateDifficulty(rests, 'xiao')).toBeNull();
    expect(extractDifficulty(rests)).toBeNull();
  });
});
