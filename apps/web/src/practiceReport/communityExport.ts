/**
 * 社区公开练习日汇总的数据契约（供开发者看板在线读取与共用校验）。
 *
 * 仅构造白名单字段：日期、去重账号数、遍数、时长；
 * 不包含昵称、头像、账号、设备、曲谱或录音信息。
 */

import { isValidDateKey } from './dates.js';
import type { PracticeReportDay } from './practiceStats.js';

export const COMMUNITY_PRACTICE_EXPORT_FORMAT = 'hh-jianpu-community-practice';
export const COMMUNITY_PRACTICE_EXPORT_VERSION = 1;

export interface CommunityPracticeExportDay {
  readonly date: string;
  readonly participants: number;
  readonly practiceCount: number;
  readonly durationSeconds: number;
}

export interface CommunityPracticeExportFile {
  readonly format: typeof COMMUNITY_PRACTICE_EXPORT_FORMAT;
  readonly version: typeof COMMUNITY_PRACTICE_EXPORT_VERSION;
  readonly exportedAt: string;
  readonly startDate: string;
  readonly endDate: string;
  readonly days: readonly CommunityPracticeExportDay[];
}

/** 明确映射白名单字段，输入中多余的头像/昵称等属性不会进入输出。 */
export function toCommunityPracticeExportDays(
  days: readonly PracticeReportDay[],
): readonly CommunityPracticeExportDay[] {
  const byDate = new Map<string, CommunityPracticeExportDay>();
  for (const day of days) {
    if (!isValidDateKey(day.date)) continue;
    if (!Number.isSafeInteger(day.participants) || day.participants < 1) continue;
    if (!Number.isSafeInteger(day.practiceCount) || day.practiceCount < 1) continue;
    if (!Number.isSafeInteger(day.durationSeconds) || day.durationSeconds < 0) continue;
    byDate.set(day.date, {
      date: day.date,
      participants: day.participants,
      practiceCount: day.practiceCount,
      durationSeconds: day.durationSeconds,
    });
  }
  return [...byDate.values()].sort((left, right) => left.date.localeCompare(right.date));
}

