/** 默认权重画像与常用乐器标识。 */
export type DifficultyInstrument = 'xiao' | 'harmonica';

/** 六维评价与特征提取共用的维度。 */
export type DifficultyDimension =
  | 'rhythm'
  | 'pitch'
  | 'chromatic'
  | 'technique'
  | 'phrasing'
  | 'structure';

/** 谱面分析中的特征标记。 */
export type DifficultyFlag =
  | 'duet'
  | 'grace'
  | 'trill'
  | 'staccato'
  | 'accidentals'
  | 'long-phrase'
  | 'time-signature-change';

/** 默认权重画像：同一套维度分按乐器使用不同权重。 */
export interface DifficultyProfile {
  readonly instrument: DifficultyInstrument;
  readonly weights: Readonly<Record<DifficultyDimension, number>>;
}

/** 单维度原始特征。 */
export type DifficultyFeatures = Readonly<Record<string, number>>;

/** 某一维度的谱面分析结果。 */
export interface ExtractedDifficultyDimension {
  readonly dimension: DifficultyDimension;
  readonly features: DifficultyFeatures;
  /** 归一化到 0–100，保留一位小数。 */
  readonly dimensionScore: number;
}

/** 整份曲谱的六维特征提取结果，与乐器无关。 */
export interface ExtractedDifficulty {
  readonly dimensions: readonly ExtractedDifficultyDimension[];
  readonly flags: readonly DifficultyFlag[];
}
