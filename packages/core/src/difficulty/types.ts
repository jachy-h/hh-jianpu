import type { Score } from '../types/index.js';

/** 难度画像对应的乐器。 */
export type DifficultyInstrument = 'xiao' | 'harmonica';

/** 难度维度。 */
export type DifficultyDimension =
  | 'rhythm'
  | 'pitch'
  | 'chromatic'
  | 'technique'
  | 'phrasing'
  | 'structure';

/** 难度等级 ID，由 Web 层映射为展示文案。 */
export type DifficultyLevel = 'beginner' | 'easy' | 'medium' | 'hard' | 'expert';

/** 触发难度的谱面特征标记。 */
export type DifficultyFlag =
  | 'duet'
  | 'grace'
  | 'trill'
  | 'staccato'
  | 'accidentals'
  | 'long-phrase'
  | 'time-signature-change';

/** 乐器画像：同一套维度分只按权重不同加权。 */
export interface DifficultyProfile {
  readonly instrument: DifficultyInstrument;
  readonly weights: Readonly<Record<DifficultyDimension, number>>;
}

/** 单维度原始特征。 */
export type DifficultyFeatures = Readonly<Record<string, number>>;

/** 某一维度的提取结果。 */
export interface ExtractedDifficultyDimension {
  readonly dimension: DifficultyDimension;
  readonly features: DifficultyFeatures;
  /** 归一化到 0–100，保留一位小数。 */
  readonly dimensionScore: number;
}

/** 整份曲谱的谱面特征提取结果，与乐器无关。 */
export interface ExtractedDifficulty {
  readonly dimensions: readonly ExtractedDifficultyDimension[];
  readonly flags: readonly DifficultyFlag[];
}

/** 分项得分与加权贡献。 */
export interface DifficultyBreakdownItem extends ExtractedDifficultyDimension {
  readonly weight: number;
  /** dimensionScore × weight，保留两位小数。 */
  readonly contribution: number;
}

/** 曲谱在某个乐器画像下的难度结果。 */
export interface ScoreDifficulty {
  readonly instrument: DifficultyInstrument;
  /** 0–100 整数。 */
  readonly total: number;
  readonly level: DifficultyLevel;
  /** 1–5 星评分体系，支持 0.5 星递进，基础星级与等级对应。 */
  readonly stars: number;
  readonly breakdown: readonly DifficultyBreakdownItem[];
  readonly flags: readonly DifficultyFlag[];
  /** 算法版本，用于未来失效或重算。 */
  readonly version: string;
}

/** 可供难度计算的曲谱。 */
export type DifficultyScoreInput = Score;
