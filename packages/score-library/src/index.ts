import { SCORE_LIBRARY_DATA } from './resources.generated.js';
export { loadScoreLibrary } from './loader.js';
export type { ScoreTemplate, ScoreCategory } from './loader.js';
export {
  COMMUNITY_SHORT_ID_PATTERN,
  SCORE_ID_LENGTH,
  TIMED_SCORE_ID_PATTERN,
  createTimedScoreId,
  isScoreId,
  type TimedScoreIdOptions,
  type TimedScoreIdPrefix,
} from './scoreId.js';
import type { ScoreCategory, ScoreTemplate } from './loader.js';
export const ALL_SCORE_CATEGORIES = SCORE_LIBRARY_DATA;

interface RuntimeScoreCategory {
  id: string;
  name: string;
  order: number;
  enabled: boolean;
  scores: ScoreTemplate[];
}

const runtimeLibrary: RuntimeScoreCategory[] = ALL_SCORE_CATEGORIES.map(category => ({
  ...category,
  scores: [...category.scores],
}));

/** 已开放的分类，页面与 Store 共用同一份资源目录。 */
export const SCORE_CATEGORIES: readonly ScoreCategory[] = runtimeLibrary.filter(category => category.enabled);

/** 按分类和曲谱的稳定 ID 查找已开放资源。 */
export function getLibraryScore(categoryId: string, scoreId: string): ScoreTemplate | undefined {
  return SCORE_CATEGORIES.find(category => category.id === categoryId)?.scores.find(score => score.id === scoreId);
}

/**
 * 用远端配置替换指定分类的曲谱（保持分类对象引用不变，供启动时在渲染前调用）。
 * 传入空数组时不做替换，保留内置资源作为回退。
 */
export function replaceLibraryCategoryScores(categoryId: string, scores: readonly ScoreTemplate[]): boolean {
  if (scores.length === 0) return false;
  const category = runtimeLibrary.find(item => item.id === categoryId);
  if (!category) return false;
  category.scores = [...scores];
  return true;
}

/** 优先使用小星星；移除该资源时回退到首个已开放曲目或空谱。 */
export function getDefaultScoreSource(): string {
  return getLibraryScore('examples', 'l_mxpsrp0s4c7f')?.source
    ?? SCORE_CATEGORIES.flatMap(category => category.scores)[0]?.source ?? '';
}

export const DEFAULT_SCORE_SOURCE = getDefaultScoreSource();
