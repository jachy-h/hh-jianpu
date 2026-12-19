import type { DifficultyDimension, DifficultyInstrument, DifficultyProfile } from './types.js';

/** 所有难度维度，顺序与提取结果一致。 */
export const DIFFICULTY_DIMENSIONS: readonly DifficultyDimension[] = [
  'rhythm',
  'pitch',
  'chromatic',
  'technique',
  'phrasing',
  'structure',
];

/** 默认权重画像对应的乐器。 */
export const DIFFICULTY_INSTRUMENTS: readonly DifficultyInstrument[] = ['xiao', 'harmonica'];

/**
 * 默认权重画像，仅用于评价弹窗给出六维建议分数；
 * 洞箫更看重气息分句、音域与技巧；口琴更看重节奏密度、变化音与结构篇幅。
 */
export const DIFFICULTY_PROFILES: Readonly<Record<DifficultyInstrument, DifficultyProfile>> = {
  xiao: {
    instrument: 'xiao',
    weights: {
      rhythm: 0.15,
      pitch: 0.20,
      chromatic: 0.15,
      technique: 0.15,
      phrasing: 0.25,
      structure: 0.10,
    },
  },
  harmonica: {
    instrument: 'harmonica',
    weights: {
      rhythm: 0.25,
      pitch: 0.20,
      chromatic: 0.20,
      technique: 0.15,
      phrasing: 0.05,
      structure: 0.15,
    },
  },
};

/** 六维评分的最大星数。 */
export const DIFFICULTY_MAX_STARS = 5;
