import {
  DIFFICULTY_MAX_STARS,
  type DifficultyDimension,
  type DifficultyInstrument,
} from '@hh-jianpu/core';

/** 将星数格式化为整数或一位小数（如 2、2.5）。 */
export function formatDifficultyStars(stars: number): string {
  return Number.isInteger(stars) ? String(stars) : stars.toFixed(1);
}

export const DIFFICULTY_INSTRUMENT_LABELS: Readonly<Record<DifficultyInstrument, string>> = {
  xiao: '洞箫',
  harmonica: '口琴',
};

/** 雷达图轴标签使用的短名称。 */
export const DIFFICULTY_DIMENSION_RADAR_LABELS: Readonly<Record<DifficultyDimension, string>> = {
  rhythm: '节奏',
  pitch: '音域',
  chromatic: '变化音',
  technique: '技巧',
  phrasing: '气息',
  structure: '结构',
};

export const DIFFICULTY_STARS_COPY = {
  starsLabel: (stars: number) => `${formatDifficultyStars(stars)} / ${DIFFICULTY_MAX_STARS} 星`,
  radarSubtitle: (total: number, stars: number) => `${total} 分 · ${formatDifficultyStars(stars)} 星`,
  radarAriaLabel: (summary: string) => `维度分数雷达图：${summary}`,
  radarSwitchHint: '可在「我的练习」中切换常用乐器',
} as const;
