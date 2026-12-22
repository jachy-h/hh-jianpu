/**
 * 社区公开练习汇总导出（供站长离线看板导入）。
 *
 * 导出文件只显式构造白名单字段：日期、去重账号数、遍数、时长。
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

/** 构造公开汇总导出文件；只保留日期范围内的公开日汇总。 */
export function buildCommunityPracticeExport(
  days: readonly PracticeReportDay[],
  startDate: string,
  endDate: string,
  exportedAt: Date = new Date(),
): CommunityPracticeExportFile {
  if (!isValidDateKey(startDate) || !isValidDateKey(endDate) || startDate > endDate) {
    throw new Error('导出日期范围不合法');
  }
  const inRange = days.filter(day => day.date >= startDate && day.date <= endDate);
  return {
    format: COMMUNITY_PRACTICE_EXPORT_FORMAT,
    version: COMMUNITY_PRACTICE_EXPORT_VERSION,
    exportedAt: exportedAt.toISOString(),
    startDate,
    endDate,
    days: toCommunityPracticeExportDays(inRange),
  };
}

export function serializeCommunityPracticeExport(file: CommunityPracticeExportFile): string {
  const payload: CommunityPracticeExportFile = {
    format: COMMUNITY_PRACTICE_EXPORT_FORMAT,
    version: COMMUNITY_PRACTICE_EXPORT_VERSION,
    exportedAt: file.exportedAt,
    startDate: file.startDate,
    endDate: file.endDate,
    days: file.days.map(day => ({
      date: day.date,
      participants: day.participants,
      practiceCount: day.practiceCount,
      durationSeconds: day.durationSeconds,
    })),
  };
  return `${JSON.stringify(payload, null, 2)}\n`;
}
