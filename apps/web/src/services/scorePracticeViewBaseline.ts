/**
 * 社区单曲练习人数基准：只在主动查看某首谱的练习详情时记录本机上次人数。
 *
 * 只保存曲谱 ID 与上次看到的公开人数，不保存参与者昵称、头像、账号或设备信息；
 * 首次查看、人数下降或存储不可用时仅返回 null（界面只显示当前值）。
 */

import {
  COMMUNITY_SCORE_PRACTICE_BASELINE_LIMIT,
  communityScorePracticeText as copy,
} from '../communityScorePracticeConfig';

export const SCORE_PRACTICE_BASELINES_KEY = 'hh-jianpu-community-score-practice-baselines';

type BaselineMap = Record<string, number>;

function isSafeCount(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;
}

function sanitizeBaselineMap(value: unknown): BaselineMap {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
  const result: BaselineMap = {};
  for (const [scoreId, count] of Object.entries(value as Record<string, unknown>)) {
    if (!scoreId || scoreId.length > 128 || !isSafeCount(count)) continue;
    result[scoreId] = count;
  }
  return result;
}

function readBaselineMap(): BaselineMap | null {
  try {
    const raw = localStorage.getItem(SCORE_PRACTICE_BASELINES_KEY);
    if (!raw) return {};
    return sanitizeBaselineMap(JSON.parse(raw));
  } catch {
    return null;
  }
}

function writeBaselineMap(map: BaselineMap): boolean {
  const entries = Object.entries(map);
  const trimmed = entries.slice(Math.max(0, entries.length - COMMUNITY_SCORE_PRACTICE_BASELINE_LIMIT));
  try {
    localStorage.setItem(SCORE_PRACTICE_BASELINES_KEY, JSON.stringify(Object.fromEntries(trimmed)));
    return true;
  } catch {
    return false;
  }
}

/**
 * 记录一次主动查看：返回相对上次查看的增长提示；首次/下降/存储不可用返回 null。
 *
 * 无论是否产生增长提示，只要存储可用就把本次人数更新为最新基准（含人数下降重置基准）。
 */
export function recordScorePracticeView(scoreId: string, currentCount: number): string | null {
  if (!scoreId || !isSafeCount(currentCount) || currentCount === 0) return null;
  const map = readBaselineMap();
  if (!map) return null;
  const previous = map[scoreId];
  // 重新插入到末尾，使最近查看的曲谱排在最后被淘汰。
  delete map[scoreId];
  map[scoreId] = currentCount;
  if (!writeBaselineMap(map)) return null;
  if (previous === undefined || currentCount <= previous) return null;
  return copy.participantChange(currentCount - previous);
}

/** 读取某首曲谱已保存的上次查看人数（供测试与诊断）。 */
export function readScorePracticeViewCount(scoreId: string): number | null {
  const map = readBaselineMap();
  return map?.[scoreId] ?? null;
}
