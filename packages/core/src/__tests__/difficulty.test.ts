import { describe, expect, it } from 'vitest';
import {
  DIFFICULTY_DIMENSIONS,
  DIFFICULTY_INSTRUMENTS,
  DIFFICULTY_MAX_STARS,
  DIFFICULTY_PROFILES,
  extractDifficulty,
  parse,
} from '../index.js';
import type { DifficultyDimension, Score } from '../index.js';

function parseScore(source: string): Score {
  const result = parse(source);
  expect(result.errors).toEqual([]);
  expect(result.score).not.toBeNull();
  return result.score as Score;
}

function dimensionScore(score: Score, dimension: DifficultyDimension): number {
  const extracted = extractDifficulty(score);
  expect(extracted).not.toBeNull();
  return extracted!.dimensions.find(item => item.dimension === dimension)!.dimensionScore;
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

describe('曲谱六维特征与默认权重', () => {
  it('默认权重合计为 1 且覆盖全部维度', () => {
    for (const instrument of DIFFICULTY_INSTRUMENTS) {
      const weights = DIFFICULTY_PROFILES[instrument].weights;
      const total = DIFFICULTY_DIMENSIONS.reduce((sum, dimension) => sum + weights[dimension], 0);
      expect(total).toBeCloseTo(1, 10);
      expect(Object.keys(weights).sort()).toEqual([...DIFFICULTY_DIMENSIONS].sort());
    }
    expect(DIFFICULTY_MAX_STARS).toBe(5);
  });

  it('提取六个维度分数，范围均为 0–100 且重复计算一致', () => {
    const score = parseScore(SIMPLE);
    const extracted = extractDifficulty(score)!;
    expect(extracted.dimensions.map(item => item.dimension)).toEqual([...DIFFICULTY_DIMENSIONS]);
    for (const item of extracted.dimensions) {
      expect(item.dimensionScore).toBeGreaterThanOrEqual(0);
      expect(item.dimensionScore).toBeLessThanOrEqual(100);
    }
    expect(extractDifficulty(score)).toEqual(extracted);
  });

  it('短时值和高速度提高节奏维度分', () => {
    const simple = parseScore(SIMPLE);
    const fast = parseScore(FAST);
    expect(dimensionScore(fast, 'rhythm')).toBeGreaterThan(dimensionScore(simple, 'rhythm'));
  });

  it('八度跳进提高音域维度分', () => {
    const stepwise = parseScore('Q 1 2 3 4 | 3 2 1 - ||');
    const leaps = parseScore("Q 1 5' 1 5' | 3 6, 3 6, ||");
    expect(dimensionScore(leaps, 'pitch')).toBeGreaterThan(dimensionScore(stepwise, 'pitch'));
  });

  it('变化音计入变化音维度并产生标记', () => {
    const plain = parseScore('Q 1 2 3 4 | 3 2 1 - ||');
    const chromatic = parseScore('Q 1 2 #4 b7 | 3 b6 1 - ||');
    const extracted = extractDifficulty(chromatic)!;
    const plainExtracted = extractDifficulty(plain)!;
    expect(dimensionScore(chromatic, 'chromatic')).toBeGreaterThan(0);
    expect(dimensionScore(plain, 'chromatic')).toBe(0);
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
    expect(dimensionScore(ornamented, 'technique')).toBeGreaterThan(dimensionScore(plain, 'technique'));
  });

  it('换气记号缩短连续乐句，降低气息维度分', () => {
    const continuous = parseScore('Q 1 2 3 4 | 5 6 7 1\' | 1\' 7 6 5 | 4 3 2 1 ||');
    const breathed = parseScore('Q 1 2 3 4 | v 5 6 7 1\' | v 1\' 7 6 5 | v 4 3 2 1 ||');
    expect(dimensionScore(continuous, 'phrasing')).toBeGreaterThan(dimensionScore(breathed, 'phrasing'));
  });

  it('双声部与变拍号提高结构维度并产生标记', () => {
    const single = parseScore('Q 1 2 3 4 | 1 2 3 4 ||');
    const duet = parseScore(`---
拍号：4/4
---
Q[upper] 1 2 3 4 | 5 6 7 1' |
Q[lower] 1, 2, 3, 4 | 5, 6, 7, 1 |`);
    const changingMeter = parseScore('Q 1 2 3 4 | @3/4@ 1 2 3 | @4/4@ 1 2 3 4 ||');
    const duetResult = extractDifficulty(duet)!;
    expect(duetResult.flags).toContain('duet');
    expect(duetResult.dimensions.find(item => item.dimension === 'structure')!.features.hasSecondaryVoice).toBe(1);
    expect(dimensionScore(duet, 'structure')).toBeGreaterThan(dimensionScore(single, 'structure'));
    expect(extractDifficulty(changingMeter)!.flags).toContain('time-signature-change');
  });

  it('没有有效发声音符时返回 null', () => {
    const rests = parseScore('Q 0 0 0 0 ||');
    expect(extractDifficulty(rests)).toBeNull();
  });
});
