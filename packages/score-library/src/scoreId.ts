/** 本地曲谱与曲谱库曲谱统一使用 36 进制时间戳 + 随机数，总长 14。 */
export type TimedScoreIdPrefix = 'm' | 'l';

export const SCORE_ID_LENGTH = 14;
export const SCORE_ID_RANDOM_RANGE = 36 ** 4;
export const TIMED_SCORE_ID_PATTERN = /^[ml]_[0-9a-z]{12}$/;
export const COMMUNITY_SHORT_ID_PATTERN = /^c_[0-9a-z]{12,}$/;

export interface TimedScoreIdOptions {
  readonly now?: number;
  readonly random?: () => number;
}

export function createTimedScoreId(prefix: TimedScoreIdPrefix, options: TimedScoreIdOptions = {}): string {
  const now = Math.max(0, Math.floor(options.now ?? Date.now()));
  const random = options.random ?? Math.random;
  const randomValue = Math.min(
    SCORE_ID_RANDOM_RANGE - 1,
    Math.max(0, Math.floor(random() * SCORE_ID_RANDOM_RANGE)),
  );
  return `${prefix}_${now.toString(36).padStart(8, '0')}${randomValue.toString(36).padStart(4, '0')}`;
}

export function isScoreId(id: string): boolean {
  return TIMED_SCORE_ID_PATTERN.test(id) || COMMUNITY_SHORT_ID_PATTERN.test(id);
}
