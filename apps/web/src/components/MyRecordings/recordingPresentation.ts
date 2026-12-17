/**
 * 「我的练习」弹窗的展示层派生数据。
 *
 * 录音只存 id / scoreId / createdAt，不记录「第几条」。同一曲谱练习多遍时，
 * 用录制时间在当前录音集合内的先后顺序推算序号，避免改动存储格式。
 */

import type { RecordingGrade, RecordingScore } from '../../services/recordingScore';

export interface RecordingOrderSource {
  readonly id: string;
  readonly scoreId: string;
  readonly createdAt: number;
}

export interface RecordingGroupItemSource<
  T extends RecordingOrderSource = RecordingOrderSource,
  R extends Pick<RecordingScore, 'total' | 'grade'> = RecordingScore,
> {
  readonly entry: T;
  readonly orderNo: number;
  readonly rating: R | null;
}

export interface RecordingGroup<
  T extends RecordingOrderSource = RecordingOrderSource,
  R extends Pick<RecordingScore, 'total' | 'grade'> = RecordingScore,
> {
  readonly scoreId: string;
  readonly scoreTitle: string | undefined;
  readonly items: readonly RecordingGroupItemSource<T, R>[];
  readonly latestAt: number;
}

export interface RecordingRatingSummary {
  readonly bestTotal: number | null;
  readonly averageTotal: number | null;
  readonly latestTotal: number | null;
  readonly ratedCount: number;
}

export interface ScoreChartSourceItem {
  readonly id: string;
  readonly orderNo: number;
  readonly createdAt: number;
  readonly total: number | null;
  readonly grade: RecordingGrade | null;
}

export interface ScoreChartPoint {
  readonly id: string;
  readonly orderNo: number;
  readonly createdAt: number;
  readonly total: number;
  readonly grade: RecordingGrade;
  /** 在图表绘图区内的横向位置百分比（0–100）。 */
  readonly xPercent: number;
  /** 在图表绘图区内的纵向位置百分比（顶部为 0，底部为 100）。 */
  readonly yPercent: number;
}

/** 评分下限：全错的录音也有 40 分，图表纵轴从 40 开始，避免浪费下半段空间。 */
export const SCORE_CHART_MIN = 40;
export const SCORE_CHART_MAX = 100;
/** 绘图区左右各留出点位半径（百分比），避免首尾点贴边被裁切。 */
const SCORE_CHART_X_INSET = 5;

/**
 * 计算每条录音在其曲谱内的序号（从 1 开始）。
 * 按 `createdAt` 升序排列，时间相同时用 id 兜底，保证多次渲染编号稳定。
 */
export function buildRecordingOrdinals(
  records: readonly RecordingOrderSource[],
): Map<string, number> {
  const byScore = new Map<string, RecordingOrderSource[]>();
  for (const record of records) {
    const list = byScore.get(record.scoreId);
    if (list) list.push(record);
    else byScore.set(record.scoreId, [record]);
  }

  const ordinals = new Map<string, number>();
  for (const list of byScore.values()) {
    list.sort((a, b) => a.createdAt - b.createdAt || a.id.localeCompare(b.id));
    list.forEach((record, index) => ordinals.set(record.id, index + 1));
  }
  return ordinals;
}

/**
 * 按曲谱归组录音：组间按最近录音时间倒序，组内按录制时间倒序，
 * 同时带上同一曲谱内的序号与评分。
 */
export function buildRecordingGroups<
  T extends RecordingOrderSource,
  R extends Pick<RecordingScore, 'total' | 'grade'> = RecordingScore,
>(
  entries: readonly T[],
  scoreTitles: ReadonlyMap<string, string>,
  ratings: ReadonlyMap<string, R>,
): RecordingGroup<T, R>[] {
  const ordinals = buildRecordingOrdinals(entries);
  const byScore = new Map<string, T[]>();
  for (const entry of entries) {
    const list = byScore.get(entry.scoreId);
    if (list) list.push(entry);
    else byScore.set(entry.scoreId, [entry]);
  }

  return [...byScore.entries()]
    .map(([scoreId, list]) => {
      const sorted = [...list].sort((a, b) => b.createdAt - a.createdAt || b.id.localeCompare(a.id));
      return {
        scoreId,
        scoreTitle: scoreTitles.get(scoreId),
        items: sorted.map(entry => ({
          entry,
          orderNo: ordinals.get(entry.id) ?? 1,
          rating: ratings.get(entry.id) ?? null,
        })),
        latestAt: sorted[0]?.createdAt ?? 0,
      };
    })
    .sort((a, b) => b.latestAt - a.latestAt || a.scoreId.localeCompare(b.scoreId));
}

/** 汇总当前曲谱的评分概览；输入按最新在前即可，最近评分取最靠前的一条有效评分。 */
export function summarizeRecordingRatings(
  totalsNewestFirst: readonly (number | null | undefined)[],
): RecordingRatingSummary {
  let bestTotal: number | null = null;
  let latestTotal: number | null = null;
  let sum = 0;
  let ratedCount = 0;
  for (const total of totalsNewestFirst) {
    if (typeof total !== 'number' || !Number.isFinite(total)) continue;
    if (latestTotal === null) latestTotal = total;
    if (bestTotal === null || total > bestTotal) bestTotal = total;
    sum += total;
    ratedCount += 1;
  }
  return {
    bestTotal,
    averageTotal: ratedCount > 0 ? Math.round(sum / ratedCount) : null,
    latestTotal,
    ratedCount,
  };
}

function clampScore(total: number): number {
  return Math.min(SCORE_CHART_MAX, Math.max(SCORE_CHART_MIN, total));
}

/**
 * 生成评分趋势图的坐标点：只保留有评分的录音，按录制时间从早到晚排列；
 * 横轴均分，纵轴把 40–100 分映射到 0–100%。
 */
export function buildScoreChartPoints(
  items: readonly ScoreChartSourceItem[],
): ScoreChartPoint[] {
  const rated = items
    .filter((item): item is ScoreChartSourceItem & { total: number; grade: RecordingGrade } =>
      typeof item.total === 'number' && Number.isFinite(item.total) && item.grade !== null)
    .sort((a, b) => a.createdAt - b.createdAt || a.orderNo - b.orderNo || a.id.localeCompare(b.id));

  return rated.map((item, index) => {
    const clamped = clampScore(item.total);
    const yPercent = ((SCORE_CHART_MAX - clamped) / (SCORE_CHART_MAX - SCORE_CHART_MIN)) * 100;
    const xPercent = rated.length === 1 ? 50 : (index / (rated.length - 1)) * 100;
    return {
      id: item.id,
      orderNo: item.orderNo,
      createdAt: item.createdAt,
      total: item.total,
      grade: item.grade,
      xPercent,
      yPercent,
    };
  });
}

/** 把 0–100% 的横向比例换算为绘图区内的实际显示位置。 */
export function scoreChartDisplayXPercent(xPercent: number): number {
  return SCORE_CHART_X_INSET + (xPercent / 100) * (100 - SCORE_CHART_X_INSET * 2);
}

/** 按指针横向位置找到最近的节点；用于整片绘图区悬浮时自动对齐竖线。 */
export function nearestScoreChartPoint(
  points: readonly ScoreChartPoint[],
  pointerXPercent: number,
): ScoreChartPoint | null {
  if (points.length === 0) return null;
  let nearest = points[0];
  let nearestDistance = Math.abs(pointerXPercent - scoreChartDisplayXPercent(nearest.xPercent));
  for (const point of points) {
    const distance = Math.abs(pointerXPercent - scoreChartDisplayXPercent(point.xPercent));
    if (distance < nearestDistance) {
      nearest = point;
      nearestDistance = distance;
    }
  }
  return nearest;
}
