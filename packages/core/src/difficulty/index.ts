export { calculateDifficulty, calculateDifficultyWithProfile } from './calculate.js';
export { extractDifficulty } from './features.js';
export {
  DIFFICULTY_DIMENSIONS,
  DIFFICULTY_INSTRUMENTS,
  DIFFICULTY_LEVEL_STARS,
  DIFFICULTY_LEVEL_THRESHOLDS,
  DIFFICULTY_MAX_STARS,
  DIFFICULTY_PROFILES,
  DIFFICULTY_VERSION,
  resolveDifficultyLevel,
  resolveDifficultyStars,
} from './profiles.js';
export type {
  DifficultyBreakdownItem,
  DifficultyDimension,
  DifficultyFeatures,
  DifficultyFlag,
  DifficultyInstrument,
  DifficultyLevel,
  DifficultyProfile,
  DifficultyScoreInput,
  ExtractedDifficulty,
  ExtractedDifficultyDimension,
  ScoreDifficulty,
} from './types.js';
