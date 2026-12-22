import {
  listCompletePeriods,
  monthContaining,
  parseDateKey,
  type PracticeDatePeriod,
  type PracticePeriodKind,
} from '../practiceReport/dates.js';

/**
 * 列出看板社区练习可查看的周期（升序）。
 *
 * 周报仍只包含完整自然周；月报在完整月份之外追加数据截止日所在的当前月份，
 * 当前月份只覆盖到数据截止日，避免把尚未发生的日期显示为无记录。
 */
export function buildCommunityReportPeriods(
  kind: PracticePeriodKind,
  startDate: string,
  endDate: string,
): readonly PracticeDatePeriod[] {
  if (!parseDateKey(startDate) || !parseDateKey(endDate) || startDate > endDate) return [];
  const complete = listCompletePeriods(kind, startDate, endDate);
  if (kind !== 'month') return complete;
  const end = parseDateKey(endDate);
  if (!end) return complete;
  const currentMonth = monthContaining(end);
  if (complete.some(period => period.startKey === currentMonth.startKey)) return complete;
  const partialEndKey = endDate < currentMonth.endKey ? endDate : currentMonth.endKey;
  if (partialEndKey < currentMonth.startKey) return complete;
  return [...complete, { ...currentMonth, endKey: partialEndKey }];
}
