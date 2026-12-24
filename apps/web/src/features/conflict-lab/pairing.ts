import type { MyScore } from '../../services/myScores';
import { CONFLICT_COPY_SUFFIX } from './config';

export interface ConflictPair {
  readonly copy: MyScore;
  readonly original: MyScore | null;
}

/** 去掉冲突副本后缀，返回对应的原版标题；不是冲突副本时返回 null。 */
export function conflictBaseTitle(title: string): string | null {
  return title.endsWith(CONFLICT_COPY_SUFFIX)
    ? title.slice(0, -CONFLICT_COPY_SUFFIX.length)
    : null;
}

export function isConflictCopy(score: Pick<MyScore, 'title'>): boolean {
  return conflictBaseTitle(score.title) !== null;
}

/** 按同名原版推测冲突副本的来源；有多个同名候选时取最近更新的一份。 */
export function suggestOriginalFor(copy: MyScore, scores: readonly MyScore[]): MyScore | null {
  const baseTitle = conflictBaseTitle(copy.title);
  if (baseTitle === null) return null;
  const candidates = scores
    .filter(score => score.id !== copy.id && score.title === baseTitle && !isConflictCopy(score))
    .sort((left, right) => (
      right.updatedAt - left.updatedAt
      || right.createdAt - left.createdAt
      || left.id.localeCompare(right.id)
    ));
  return candidates[0] ?? null;
}

/** 收集本地曲谱中的所有冲突副本，并尽量配上同名原版。 */
export function collectConflictPairs(scores: readonly MyScore[]): ConflictPair[] {
  return scores
    .filter(isConflictCopy)
    .map(copy => ({ copy, original: suggestOriginalFor(copy, scores) }));
}
