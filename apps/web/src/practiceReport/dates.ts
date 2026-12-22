/**
 * 练习统计共用的本地日期工具。
 *
 * 日期键统一使用 `YYYY-MM-DD`，按本地时区解释，避免 UTC 偏移把一天算到相邻日期。
 * 周固定为周一到周日；完整周期不包含当前进行中的周或月。
 */

export type PracticePeriodKind = 'week' | 'month';

export interface PracticeDatePeriod {
  readonly kind: PracticePeriodKind;
  readonly startKey: string;
  readonly endKey: string;
}

const DATE_KEY_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;
const WEEKDAY_LABELS = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'] as const;

/** 严格校验 `YYYY-MM-DD` 且是真实存在的本地日期。 */
export function isValidDateKey(value: unknown): value is string {
  if (typeof value !== 'string') return false;
  const match = DATE_KEY_PATTERN.exec(value);
  if (!match) return false;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const date = new Date(year, month - 1, day);
  return date.getFullYear() === year
    && date.getMonth() === month - 1
    && date.getDate() === day;
}

/** 把本地 Date 格式化为日期键。 */
export function formatDateKey(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/** 把合法日期键解析为本地零点 Date；非法返回 null。 */
export function parseDateKey(dateKey: string): Date | null {
  if (!isValidDateKey(dateKey)) return null;
  const [year, month, day] = dateKey.split('-').map(Number);
  return new Date(year, month - 1, day);
}

export function toLocalDay(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate());
}

export function addDays(date: Date, days: number): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() + days);
}

export function addDaysToKey(dateKey: string, days: number): string {
  const parsed = parseDateKey(dateKey);
  if (!parsed) throw new Error(`无效日期：${dateKey}`);
  return formatDateKey(addDays(parsed, days));
}

export function startOfWeekMonday(date: Date): Date {
  const offset = (date.getDay() + 6) % 7;
  return addDays(toLocalDay(date), -offset);
}

export function startOfMonth(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), 1);
}

export function endOfMonth(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth() + 1, 0);
}

/** 两个日期键之间相差的自然日数（end - start）。 */
export function differenceInDays(startKey: string, endKey: string): number {
  const start = parseDateKey(startKey);
  const end = parseDateKey(endKey);
  if (!start || !end) throw new Error(`无效日期区间：${startKey} - ${endKey}`);
  return Math.round((end.getTime() - start.getTime()) / 86_400_000);
}

/** 返回包含参考日期的自然周（周一至周日）。 */
export function weekContaining(date: Date): PracticeDatePeriod {
  const monday = startOfWeekMonday(date);
  return {
    kind: 'week',
    startKey: formatDateKey(monday),
    endKey: formatDateKey(addDays(monday, 6)),
  };
}

/** 返回包含参考日期的自然月。 */
export function monthContaining(date: Date): PracticeDatePeriod {
  return {
    kind: 'month',
    startKey: formatDateKey(startOfMonth(date)),
    endKey: formatDateKey(endOfMonth(date)),
  };
}

/**
 * 相对参考日期最近的完整周期。
 *
 * offset 为 0 表示截至参考日期最后一天已经完整结束的最近一个周/月；
 * 若参考日期正好是周日或月末，则该完整周期本身也算在内。offset 为正数时继续向前回看。
 */
export function previousCompletePeriod(
  kind: PracticePeriodKind,
  reference: Date,
  offset = 0,
): PracticeDatePeriod {
  if (!Number.isFinite(offset) || !Number.isInteger(offset) || offset < 0) {
    throw new Error('周期偏移必须是非负整数');
  }
  const referenceKey = formatDateKey(reference);
  if (kind === 'week') {
    const current = weekContaining(reference);
    const latestEnd = referenceKey >= current.endKey
      ? current.endKey
      : addDaysToKey(current.endKey, -7);
    const end = addDaysToKey(latestEnd, -offset * 7);
    return {
      kind,
      startKey: addDaysToKey(end, -6),
      endKey: end,
    };
  }
  const current = monthContaining(reference);
  const latestStartDate = referenceKey >= current.endKey
    ? current.startKey
    : formatDateKey(new Date(reference.getFullYear(), reference.getMonth() - 1, 1));
  const start = parseDateKey(latestStartDate);
  if (!start) throw new Error('无法计算完整月份');
  const shifted = new Date(start.getFullYear(), start.getMonth() - offset, 1);
  return {
    kind,
    startKey: formatDateKey(shifted),
    endKey: formatDateKey(endOfMonth(shifted)),
  };
}

/** 在给定周期基础上前后移动若干个完整周期。 */
export function shiftPeriod(
  period: PracticeDatePeriod,
  delta: number,
): PracticeDatePeriod {
  if (!Number.isFinite(delta) || !Number.isInteger(delta)) throw new Error('周期偏移必须是整数');
  if (period.kind === 'week') {
    return {
      kind: 'week',
      startKey: addDaysToKey(period.startKey, delta * 7),
      endKey: addDaysToKey(period.endKey, delta * 7),
    };
  }
  const start = parseDateKey(period.startKey);
  if (!start) throw new Error(`无效日期：${period.startKey}`);
  const next = new Date(start.getFullYear(), start.getMonth() + delta, 1);
  return {
    kind: 'month',
    startKey: formatDateKey(next),
    endKey: formatDateKey(endOfMonth(next)),
  };
}

/** 返回覆盖指定日期的完整周/月周期。 */
export function periodContainingDate(
  kind: PracticePeriodKind,
  dateKey: string,
): PracticeDatePeriod {
  const date = parseDateKey(dateKey);
  if (!date) throw new Error(`无效日期：${dateKey}`);
  return kind === 'week' ? weekContaining(date) : monthContaining(date);
}

/**
 * 列出在 `[rangeStartKey, rangeEndKey]` 内完整结束的周/月周期（升序）。
 *
 * 只包含不与范围内当前进行中的周期重叠的完整周期；残缺周期不参与比较。
 */
export function listCompletePeriods(
  kind: PracticePeriodKind,
  rangeStartKey: string,
  rangeEndKey: string,
): readonly PracticeDatePeriod[] {
  if (!isValidDateKey(rangeStartKey) || !isValidDateKey(rangeEndKey)) return [];
  if (rangeStartKey > rangeEndKey) return [];
  const end = parseDateKey(rangeEndKey);
  if (!end) return [];
  const periods: PracticeDatePeriod[] = [];
  for (let offset = 0; offset < 600; offset += 1) {
    const period = previousCompletePeriod(kind, end, offset);
    if (period.endKey < rangeStartKey) break;
    if (period.startKey >= rangeStartKey && period.endKey <= rangeEndKey) periods.push(period);
  }
  return periods.reverse();
}

/** 枚举周期内每一天的日期键（含首尾）。 */
export function enumeratePeriodDateKeys(period: PracticeDatePeriod): readonly string[] {
  const keys: string[] = [];
  for (let offset = 0; offset < 40; offset += 1) {
    const key = addDaysToKey(period.startKey, offset);
    keys.push(key);
    if (key >= period.endKey) break;
  }
  return keys;
}

/** 返回某日期是周几（中文单字或两字标签）。 */
export function formatWeekdayLabel(dateKey: string): string {
  const date = parseDateKey(dateKey);
  if (!date) return '';
  return WEEKDAY_LABELS[date.getDay()];
}

/** 周期标题：同月省略重复月份，跨年带上年份。 */
export function formatPeriodRange(
  period: PracticeDatePeriod,
  referenceYear?: number,
): string {
  const start = parseDateKey(period.startKey);
  const end = parseDateKey(period.endKey);
  if (!start || !end) return '';
  const includeStartYear = referenceYear !== undefined
    ? start.getFullYear() !== referenceYear || end.getFullYear() !== referenceYear
    : start.getFullYear() !== end.getFullYear();
  const startPrefix = includeStartYear ? `${start.getFullYear()}年` : '';
  const startLabel = `${startPrefix}${start.getMonth() + 1}月${start.getDate()}日`;
  if (start.getFullYear() === end.getFullYear() && start.getMonth() === end.getMonth()) {
    return `${startLabel}至${end.getDate()}日`;
  }
  const endPrefix = start.getFullYear() !== end.getFullYear() ? `${end.getFullYear()}年` : '';
  return `${startLabel}至${endPrefix}${end.getMonth() + 1}月${end.getDate()}日`;
}
