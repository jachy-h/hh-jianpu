import type { DifficultyDimension, DifficultyInstrument, DifficultyLevel, DifficultyProfile } from './types.js';

/** 所有难度维度，顺序与结果 breakdown 一致。 */
export const DIFFICULTY_DIMENSIONS: readonly DifficultyDimension[] = [
  'rhythm',
  'pitch',
  'chromatic',
  'technique',
  'phrasing',
  'structure',
];

/** 首批支持画像的乐器。 */
export const DIFFICULTY_INSTRUMENTS: readonly DifficultyInstrument[] = ['xiao', 'harmonica'];

/** 算法版本；修改特征或权重时递增。 */
export const DIFFICULTY_VERSION = '1';

/**
 * 初始画像权重。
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

/** 等级对应的 1–5 星评分。 */
export const DIFFICULTY_LEVEL_STARS: Readonly<Record<DifficultyLevel, number>> = {
  beginner: 1,
  easy: 2,
  medium: 3,
  hard: 4,
  expert: 5,
};

/** 星级评分上限。 */
export const DIFFICULTY_MAX_STARS = 5;

/** 等级阈值列表，从高到低匹配。 */
export const DIFFICULTY_LEVEL_THRESHOLDS: readonly { readonly level: DifficultyLevel; readonly min: number }[] = [
  { level: 'expert', min: 80 },
  { level: 'hard', min: 60 },
  { level: 'medium', min: 40 },
  { level: 'easy', min: 20 },
  { level: 'beginner', min: 0 },
];

/** 根据总分匹配等级。 */
export function resolveDifficultyLevel(total: number): DifficultyLevel {
  return DIFFICULTY_LEVEL_THRESHOLDS.find(item => total >= item.min)?.level ?? 'beginner';
}

/** 每个等级内的半星步进分值：门槛起 10 分加半颗星。 */
const DIFFICULTY_HALF_STAR_SPAN = 10;

/** 根据总分计算 1–5 星评分，支持 0.5 星递进。 */
export function resolveDifficultyStars(total: number): number {
  const clamped = Math.min(100, Math.max(0, total));
  const level = resolveDifficultyLevel(clamped);
  const base = DIFFICULTY_LEVEL_STARS[level];
  if (base >= DIFFICULTY_MAX_STARS) return DIFFICULTY_MAX_STARS;
  const min = DIFFICULTY_LEVEL_THRESHOLDS.find(item => item.level === level)?.min ?? 0;
  return clamped >= min + DIFFICULTY_HALF_STAR_SPAN ? base + 0.5 : base;
}
