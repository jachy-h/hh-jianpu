import React from 'react';
import Tooltip from '../ui/Tooltip';
import type { PracticeCalendarDayBase, PracticeCalendarWeek } from '../../services/practiceCalendar';
import {
  PRACTICE_CALENDAR_CELL_SIZE,
  PRACTICE_CALENDAR_WEEKDAY_LABEL_WIDTH,
} from '../../hooks/useVisiblePracticeCalendarWeeks';

const WEEKDAY_LABELS = ['一', '', '三', '', '五', '', ''] as const;

export interface PracticeCalendarGridProps<T extends PracticeCalendarDayBase> {
  readonly weeks: readonly PracticeCalendarWeek<T>[];
  readonly getCellClassName: (day: T) => string;
  /** 提供时每个格子包一层统一悬浮提示；未提供时只渲染可视方块。 */
  readonly getDayTooltip?: (day: T) => React.ReactNode;
  /** 绑定到内层网格根节点（用于 role、键盘事件和指针事件）。 */
  readonly bodyProps?: React.HTMLAttributes<HTMLDivElement>;
}

/** 年、月、星期与 53 × 7 方块组成的无存储依赖日历网格。 */
export function PracticeCalendarGrid<T extends PracticeCalendarDayBase>({
  weeks,
  getCellClassName,
  getDayTooltip,
  bodyProps,
}: PracticeCalendarGridProps<T>): React.ReactElement {
  // 可见范围可能从月末或年末开始。两列仅 24px，首个标签需给下一个标签留出三列。
  const thirdMonday = weeks[2]?.days[0]?.date;
  return (
    <div className="w-max" {...bodyProps}>
      {/* 年份：年份发生变化的那一周标出，方便跨年查看。 */}
      <div className="mb-0.5 flex gap-[2px]" aria-hidden="true">
        <div className="shrink-0" style={{ width: PRACTICE_CALENDAR_WEEKDAY_LABEL_WIDTH }} />
        {weeks.map((week, weekIndex) => {
          const firstDay = week.days[0];
          if (!firstDay) return null;
          const year = firstDay.date.getFullYear();
          const previousWeek = weekIndex > 0 ? weeks[weekIndex - 1] : undefined;
          const previousFirstDay = previousWeek?.days[0];
          const previousYear = previousFirstDay ? previousFirstDay.date.getFullYear() : null;
          return (
            <div
              key={firstDay.dateKey}
              className="relative h-3.5 text-[9px] leading-none text-secondary"
              style={{ width: PRACTICE_CALENDAR_CELL_SIZE }}
            >
              {year !== previousYear && (weekIndex > 0 || !thirdMonday || year === thirdMonday.getFullYear()) && (
                <span className="absolute left-0 top-0 whitespace-nowrap">{year}</span>
              )}
            </div>
          );
        })}
      </div>

      {/* 月份标签与下方网格共用列宽，标签短且不换行。 */}
      <div className="mb-1 flex gap-[2px]" aria-hidden="true">
        <div className="shrink-0" style={{ width: PRACTICE_CALENDAR_WEEKDAY_LABEL_WIDTH }} />
        {weeks.map((week, weekIndex) => {
          const firstDay = week.days[0];
          if (!firstDay) return null;
          const monthLabel = week.monthLabel
            ?? (weekIndex === 0 ? `${firstDay.date.getMonth() + 1}月` : null);
          return (
            <div
              key={firstDay.dateKey}
              className="relative h-3.5 text-[10px] leading-none text-secondary"
              style={{ width: PRACTICE_CALENDAR_CELL_SIZE }}
            >
              {monthLabel && (weekIndex > 0 || !thirdMonday || firstDay.date.getMonth() === thirdMonday.getMonth()) && (
                <span className="absolute left-0 top-0 whitespace-nowrap">{monthLabel}</span>
              )}
            </div>
          );
        })}
      </div>

      <div className="flex gap-[2px]">
        <div
          className="flex shrink-0 flex-col gap-[2px]"
          aria-hidden="true"
          style={{ width: PRACTICE_CALENDAR_WEEKDAY_LABEL_WIDTH }}
        >
          {WEEKDAY_LABELS.map((label, index) => (
            <span
              key={index}
              className="text-right text-[9px] leading-[10px] text-secondary"
              style={{ width: PRACTICE_CALENDAR_WEEKDAY_LABEL_WIDTH, height: PRACTICE_CALENDAR_CELL_SIZE }}
            >
              {label}
            </span>
          ))}
        </div>

        {weeks.map((week) => {
          const firstDay = week.days[0];
          if (!firstDay) return null;
          return (
            <div key={firstDay.dateKey} className="flex flex-col gap-[2px]">
              {week.days.map((day) => {
                const cell = (
                  <div
                    key={day.dateKey}
                    className={getCellClassName(day)}
                    style={{ width: PRACTICE_CALENDAR_CELL_SIZE, height: PRACTICE_CALENDAR_CELL_SIZE }}
                    data-date-key={day.dateKey}
                    aria-hidden="true"
                  />
                );
                if (!getDayTooltip) return cell;
                return (
                  <Tooltip
                    key={day.dateKey}
                    content={getDayTooltip(day)}
                    placement="top"
                    disabled={day.isFuture}
                  >
                    {cell}
                  </Tooltip>
                );
              })}
            </div>
          );
        })}
      </div>
    </div>
  );
}

export default PracticeCalendarGrid;
