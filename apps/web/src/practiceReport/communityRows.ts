/**
 * 社区公开练习日汇总的共用解析规则。
 *
 * 主站社区日历与离线看板在线读取使用同一套基础字段校验，
 * 只接受 practice_date / participant_count / practice_count / duration_seconds。
 */

import { isValidDateKey } from './dates.js';
import { ReportValidationError } from './siteUsage.js';
import type { PracticeReportDay } from './practiceStats.js';

function parseNonNegativeInteger(value: unknown, field: string): number {
  if (typeof value === 'number') {
    if (!Number.isSafeInteger(value) || value < 0) {
      throw new ReportValidationError('必须为非负整数', field);
    }
    return value;
  }
  if (typeof value === 'string' && /^\d+$/.test(value.trim())) {
    const parsed = Number(value.trim());
    if (!Number.isSafeInteger(parsed) || parsed < 0) {
      throw new ReportValidationError('必须为非负整数', field);
    }
    return parsed;
  }
  throw new ReportValidationError('必须为非负整数', field);
}

/** 解析单条社区日汇总的基础字段；其他参与者资料由主站另行白名单校验。 */
export function parseCommunityPracticeReportRow(
  value: unknown,
  index = 0,
): PracticeReportDay {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new ReportValidationError('必须是对象', `[${index}]`);
  }
  const record = value as Record<string, unknown>;
  const date = record.practice_date;
  if (typeof date !== 'string' || !isValidDateKey(date)) {
    throw new ReportValidationError('必须是 YYYY-MM-DD 合法日期', `[${index}].practice_date`);
  }
  const participants = parseNonNegativeInteger(
    record.participant_count,
    `[${index}].participant_count`,
  );
  const practiceCount = parseNonNegativeInteger(
    record.practice_count,
    `[${index}].practice_count`,
  );
  const durationSeconds = parseNonNegativeInteger(
    record.duration_seconds,
    `[${index}].duration_seconds`,
  );
  if (practiceCount < 1) {
    throw new ReportValidationError('必须大于 0', `[${index}].practice_count`);
  }
  return { date, participants, practiceCount, durationSeconds };
}

/**
 * 校验社区公开日汇总返回值（去重日期、排序）。
 *
 * `minParticipants` 为 0 时保留 0 人记录供主站校验参与者资料后过滤；
 * 在线看板只保留有公开记录的日期（至少 1 人）。
 */
export function parseCommunityPracticeReportRows(
  data: unknown,
  minParticipants = 0,
): readonly PracticeReportDay[] {
  if (!Array.isArray(data)) {
    throw new ReportValidationError('社区练习列表必须是数组');
  }
  const seenDates = new Set<string>();
  const rows: PracticeReportDay[] = [];
  for (let index = 0; index < data.length; index += 1) {
    const row = parseCommunityPracticeReportRow(data[index], index);
    if (seenDates.has(row.date)) {
      throw new ReportValidationError('包含重复日期', `[${index}].practice_date`);
    }
    seenDates.add(row.date);
    if (row.participants < minParticipants) continue;
    rows.push(row);
  }
  rows.sort((left, right) => left.date.localeCompare(right.date));
  return rows;
}
