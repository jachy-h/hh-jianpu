/**
 * 曲谱列表的练习趋势数据。
 *
 * 练习会话在起播时就已计次，录音结束后把评分补写到那次会话上；
 * 这里只做分组和取窗口，不读取录音、不解析曲谱，列表页可以同步完成。
 */

import { totalGrade, type RecordingGrade } from './recordingScore';
import type { PracticeSession } from './practiceSessions';
import { resolveScoreAlias } from './scoreAliases';

/** 横轴每格占用的像素宽度；格子数由列表宽度决定。 */
export const TREND_SLOT_PX = 6;
/** 柱子宽度，左右各留 1px 间隙。 */
export const TREND_BAR_PX = 4;
/** 纵轴分数下限：全错的录音也有 40 分，用 0 会浪费下半段空间。 */
export const TREND_MIN_SCORE = 40;
/** 纵轴分数上限。 */
export const TREND_MAX_SCORE = 100;
/** 最高柱占行高的比例（百分比），上半部分留给标题和时间。 */
export const TREND_MAX_HEIGHT = 50;
/** 最低分也留一点可见高度，避免和「没有录音」的空位混淆。 */
export const TREND_MIN_HEIGHT = 6;

export interface PracticeTrendPoint {
  readonly at: number;
  /** 这一次练习的录音评分；没有录音时为 null，用于占据横轴空位。 */
  readonly total: number | null;
}

export interface PracticeTrendBar {
  readonly total: number;
  readonly grade: RecordingGrade;
}

/** 按曲谱归组并按时间升序；没有评分的练习保留 null 空位。 */
export function buildPracticeTrend(
  sessions: readonly PracticeSession[],
): Map<string, PracticeTrendPoint[]> {
  const byScore = new Map<string, PracticeTrendPoint[]>();
  for (const session of sessions) {
    const scoreId = resolveScoreAlias(session.scoreId);
    const point: PracticeTrendPoint = {
      at: session.at,
      total: session.total ?? null,
    };
    const points = byScore.get(scoreId);
    if (points) points.push(point);
    else byScore.set(scoreId, [point]);
  }
  for (const points of byScore.values()) points.sort((first, second) => first.at - second.at);
  return byScore;
}

/**
 * 取最近能放下的一段练习作为柱子，保持次数顺序与空位。
 * `slotCount` 由列表宽度换算得到；非正数时不画。
 */
export function visibleTrendBars(
  points: readonly PracticeTrendPoint[],
  slotCount: number,
): ReadonlyArray<PracticeTrendBar | null> {
  if (!Number.isFinite(slotCount) || slotCount <= 0 || points.length === 0) return [];
  const visible = points.length > slotCount ? points.slice(-slotCount) : points;
  return visible.map(point => (
    point.total === null
      ? null
      : { total: point.total, grade: totalGrade(point.total) }
  ));
}

/** 分数换算成占行高的百分比，低于下限也保留最低高度，超过上限时截断。 */
export function trendBarHeight(total: number): number {
  const clamped = Math.min(TREND_MAX_SCORE, Math.max(TREND_MIN_SCORE, total));
  const ratio = (clamped - TREND_MIN_SCORE) / (TREND_MAX_SCORE - TREND_MIN_SCORE);
  return TREND_MIN_HEIGHT + ratio * (TREND_MAX_HEIGHT - TREND_MIN_HEIGHT);
}
