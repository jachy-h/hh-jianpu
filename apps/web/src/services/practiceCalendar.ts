/**
 * 与存储无关的练习日历网格基础。
 *
 * 只按本地日历生成最近 53 周（固定周一到周日）的日期骨架，
 * 个人练习记录和社区公开汇总各自负责叠加数据、色阶与交互。
 */

import { toPracticeDateKey } from './practiceDate';

/** 日历固定展示的周数（含当前周）。 */
export const PRACTICE_CALENDAR_WEEK_COUNT = 53;

export interface PracticeCalendarDayBase {
  readonly dateKey: string;
  readonly date: Date;
  readonly isToday: boolean;
  readonly isFuture: boolean;
}

export interface PracticeCalendarWeek<T extends PracticeCalendarDayBase = PracticeCalendarDayBase> {
  /** 该周第一天所在月份变化时显示的月份标签。 */
  readonly monthLabel: string | null;
  /** 周一到周日固定 7 天。 */
  readonly days: readonly T[];
}

function startOfDay(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate());
}

function addDays(date: Date, days: number): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() + days);
}

/** 取所在周的周一（周日算上一周的周日）。 */
function startOfWeekMonday(date: Date): Date {
  const day = date.getDay();
  const offset = (day + 6) % 7;
  return addDays(date, -offset);
}

/**
 * 生成以 `endDate` 所在周为最后一列、共 53 周的日期网格。
 * 所有日期按本地时区计算；最后一周中晚于 `endDate` 的日期标记为未来。
 */
export function buildPracticeCalendarWeeks(endDate = new Date()): readonly PracticeCalendarWeek[] {
  const today = startOfDay(endDate);
  const todayTime = today.getTime();
  const todayKey = toPracticeDateKey(today);
  const lastWeekMonday = startOfWeekMonday(today);
  const firstMonday = addDays(lastWeekMonday, -(PRACTICE_CALENDAR_WEEK_COUNT - 1) * 7);

  const weeks: PracticeCalendarWeek[] = [];
  let previousMonth: number | null = null;

  for (let weekIndex = 0; weekIndex < PRACTICE_CALENDAR_WEEK_COUNT; weekIndex += 1) {
    const weekMonday = addDays(firstMonday, weekIndex * 7);
    const monthLabel = previousMonth === null || weekMonday.getMonth() !== previousMonth
      ? `${weekMonday.getMonth() + 1}月`
      : null;
    previousMonth = weekMonday.getMonth();

    const days: PracticeCalendarDayBase[] = [];
    for (let dayIndex = 0; dayIndex < 7; dayIndex += 1) {
      const date = addDays(weekMonday, dayIndex);
      const dateKey = toPracticeDateKey(date);
      days.push({
        dateKey,
        date,
        isToday: dateKey === todayKey,
        isFuture: date.getTime() > todayTime,
      });
    }

    weeks.push({ monthLabel, days });
  }

  return weeks;
}

/** 把日期格式化为带今天/年份提示的展示标签。 */
export function formatPracticeCalendarDayLabel(day: Pick<PracticeCalendarDayBase, 'date' | 'isToday'>, reference = new Date()): string {
  if (day.isToday) return '今天';
  const monthDay = `${day.date.getMonth() + 1}月${day.date.getDate()}日`;
  return day.date.getFullYear() === reference.getFullYear() ? monthDay : `${day.date.getFullYear()}年${monthDay}`;
}
