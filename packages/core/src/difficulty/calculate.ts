import { extractDifficulty } from './features.js';
import { DIFFICULTY_PROFILES, DIFFICULTY_VERSION, resolveDifficultyLevel, resolveDifficultyStars } from './profiles.js';
import type {
  DifficultyBreakdownItem,
  DifficultyInstrument,
  DifficultyProfile,
  ScoreDifficulty,
} from './types.js';
import type { Score } from '../types/index.js';

function clampTotal(value: number): number {
  return Math.min(100, Math.max(0, value));
}

function roundTo(value: number, digits: number): number {
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
}

/**
 * 按指定乐器画像计算曲谱难度。
 * 没有有效音符时返回 null；相同输入始终得到相同结果。
 */
export function calculateDifficultyWithProfile(
  score: Score,
  profile: DifficultyProfile,
): ScoreDifficulty | null {
  const extracted = extractDifficulty(score);
  if (!extracted) return null;

  const breakdown: DifficultyBreakdownItem[] = extracted.dimensions.map(dimension => {
    const weight = profile.weights[dimension.dimension];
    return {
      ...dimension,
      weight,
      contribution: roundTo(dimension.dimensionScore * weight, 2),
    };
  });

  const total = clampTotal(Math.round(
    breakdown.reduce((sum, item) => sum + item.dimensionScore * item.weight, 0),
  ));

  return {
    instrument: profile.instrument,
    total,
    level: resolveDifficultyLevel(total),
    stars: resolveDifficultyStars(total),
    breakdown,
    flags: extracted.flags,
    version: DIFFICULTY_VERSION,
  };
}

/** 按内置乐器画像计算曲谱难度。 */
export function calculateDifficulty(
  score: Score,
  instrument: DifficultyInstrument,
): ScoreDifficulty | null {
  return calculateDifficultyWithProfile(score, DIFFICULTY_PROFILES[instrument]);
}
