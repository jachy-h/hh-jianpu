/**
 * 曲谱列表的活动标记。
 *
 * 每首曲谱最多显示一个提醒词：
 * 「上次编辑」与「上次练习」取较晚发生的一项；两者都没有时回退到「上次打开」。
 */

export type ScoreActivityKind = 'opened' | 'edited' | 'practiced';

export interface ScoreActivityItem {
  readonly kind: ScoreActivityKind;
  readonly label: string;
  readonly at: number;
}

const ACTIVITY_LABELS: Record<ScoreActivityKind, string> = {
  opened: '上次打开',
  edited: '上次编辑',
  practiced: '上次练习',
};

function validTimestamp(value: number | undefined): number | null {
  return typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : null;
}

function item(kind: ScoreActivityKind, at: number): ScoreActivityItem {
  return { kind, label: ACTIVITY_LABELS[kind], at };
}

interface ScoreActivityInput {
  readonly id: string;
  readonly updatedAt: number;
  readonly lastOpenedAt?: number;
  readonly lastPracticedAt?: number;
}

export function scoreActivityMarker(score: {
  readonly updatedAt: number;
  readonly lastOpenedAt?: number;
  readonly lastPracticedAt?: number;
}): ScoreActivityItem | null {
  const openedAt = validTimestamp(score.lastOpenedAt);
  const editedAt = validTimestamp(score.updatedAt);
  const practicedAt = validTimestamp(score.lastPracticedAt);

  // 编辑和练习按发生时间取较晚的一项；时间相同时以练习为准。
  if (practicedAt !== null && (editedAt === null || practicedAt >= editedAt)) {
    return item('practiced', practicedAt);
  }
  if (editedAt !== null) return item('edited', editedAt);
  if (openedAt !== null) return item('opened', openedAt);
  return null;
}

/**
 * 整个列表按现有顺序扫描，每种标记只在第一次出现时保留。
 * 列表已按最近活动排序，因此标记会落在最靠前的那首曲谱上。
 */
export function scoreActivityMarkers(
  scores: readonly ScoreActivityInput[],
): ReadonlyMap<string, ScoreActivityItem> {
  const usedKinds = new Set<ScoreActivityKind>();
  const markers = new Map<string, ScoreActivityItem>();
  for (const score of scores) {
    const marker = scoreActivityMarker(score);
    if (!marker || usedKinds.has(marker.kind)) continue;
    usedKinds.add(marker.kind);
    markers.set(score.id, marker);
  }
  return markers;
}
