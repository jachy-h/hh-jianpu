import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import ButtonTip from '../ui/ButtonTip';
import {
  createPracticeLogDownloadFileName,
  loadPracticeLog,
  serializePracticeLogFile,
  type PracticeHeatmapData,
  type PracticeHeatmapDay,
} from '../../services/practiceLog';

interface PracticeHeatmapProps {
  readonly data: PracticeHeatmapData;
}

interface TooltipState {
  readonly text: string;
  readonly x: number;
  readonly y: number;
  readonly below: boolean;
}

/** GitHub 贡献图的五档绿色。 */
const LEVEL_CLASSES = [
  'bg-[#ebedf0]',
  'bg-[#9be9a8]',
  'bg-[#40c463]',
  'bg-[#30a14e]',
  'bg-[#216e39]',
] as const;

const WEEKDAY_LABELS = ['一', '', '三', '', '五', '', ''] as const;

/** 单个方块与列间距（px），用于按容器宽度计算能放下多少周。 */
const CELL_SIZE = 10;
const CELL_GAP = 2;
/** 左侧星期标签的固定占位宽度（px）。 */
const WEEKDAY_LABEL_WIDTH = 16;
/** 极窄容器下至少保留的周数。 */
const MIN_WEEK_COUNT = 8;

/** 服务端渲染 / 测试环境没有 window，退回 useEffect，避免 useLayoutEffect 警告。 */
const useIsomorphicLayoutEffect = typeof window !== 'undefined' ? useLayoutEffect : useEffect;

function formatDayLabel(date: Date, now: Date): string {
  const monthDay = `${date.getMonth() + 1}月${date.getDate()}日`;
  return date.getFullYear() === now.getFullYear() ? monthDay : `${date.getFullYear()}年${monthDay}`;
}

/**
 * 练习记录热力图。
 * 按容器宽度展示最近若干周（桌面约一年、移动端几个月），年份与月份随周变化标记。
 * 宽度始终由容器决定，不会出现横向滚动条。
 */
const PracticeHeatmap: React.FC<PracticeHeatmapProps> = ({ data }) => {
  const [tooltip, setTooltip] = useState<TooltipState | null>(null);
  const now = useMemo(() => new Date(), []);
  const containerRef = useRef<HTMLDivElement>(null);
  const [visibleWeekCount, setVisibleWeekCount] = useState(() => data.weeks.length);

  // 根据实际可用宽度决定显示多少周，保证网格不超出容器。
  useIsomorphicLayoutEffect(() => {
    const element = containerRef.current;
    if (!element) return;
    const maxCount = data.weeks.length;
    const measure = () => {
      const width = element.clientWidth;
      if (width <= 0) return;
      const stride = CELL_SIZE + CELL_GAP;
      const fit = Math.floor((width - WEEKDAY_LABEL_WIDTH - CELL_GAP) / stride);
      setVisibleWeekCount(Math.max(MIN_WEEK_COUNT, Math.min(maxCount, fit)));
    };
    measure();
    if (typeof ResizeObserver === 'function') {
      const observer = new ResizeObserver(measure);
      observer.observe(element);
      return () => observer.disconnect();
    }
    window.addEventListener('resize', measure);
    return () => window.removeEventListener('resize', measure);
  }, [data.weeks.length]);

  const weeks = useMemo(
    () => data.weeks.slice(-Math.min(visibleWeekCount, data.weeks.length)),
    [data.weeks, visibleWeekCount],
  );
  const isFullRange = weeks.length >= data.weeks.length;
  const rangeMonths = Math.max(1, Math.round(weeks.length / (52 / 12)));
  const rangeLabel = isFullRange ? '过去一年' : `近 ${rangeMonths} 个月`;

  const { totalCount, activeDays } = useMemo(() => {
    let total = 0;
    let active = 0;
    for (const week of weeks) {
      for (const day of week.days) {
        if (day.isFuture) continue;
        total += day.count;
        if (day.count > 0) active += 1;
      }
    }
    return { totalCount: total, activeDays: active };
  }, [weeks]);

  const summary = totalCount > 0
    ? `${rangeLabel}练习 ${totalCount} 遍 · 坚持 ${activeDays} 天`
    : '完成一次录音练习后，这里会点亮';

  const ariaLabel = totalCount > 0
    ? `${rangeLabel}练习热力图：共练习 ${totalCount} 遍，坚持 ${activeDays} 天`
    : `${rangeLabel}暂无练习记录`;

  const handleEnter = useCallback((event: React.MouseEvent<HTMLElement>, day: PracticeHeatmapDay) => {
    if (day.isFuture) return;
    const rect = event.currentTarget.getBoundingClientRect();
    const below = rect.top < 44;
    const x = typeof window === 'undefined'
      ? rect.left
      : Math.min(Math.max(rect.left + rect.width / 2, 64), window.innerWidth - 64);
    setTooltip({
      text: day.count > 0
        ? `${formatDayLabel(day.date, now)} · 练习 ${day.count} 遍`
        : `${formatDayLabel(day.date, now)} · 没有练习`,
      x,
      y: below ? rect.bottom + 6 : rect.top - 6,
      below,
    });
  }, [now]);

  const handleLeave = useCallback(() => setTooltip(null), []);

  // 下载的是每日记录本身，而不是曲谱或录音；格式与所选目录中的镜像文件一致。
  const handleDownload = useCallback(() => {
    const text = serializePracticeLogFile(loadPracticeLog());
    const blob = new Blob([text], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = createPracticeLogDownloadFileName();
    anchor.click();
    URL.revokeObjectURL(url);
  }, []);

  return (
    <section
      aria-labelledby="practice-heatmap-heading"
      className="rounded-xl border border-gray-200 bg-white px-4 py-4 sm:px-5"
    >
      <div className="mb-3 flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
        <div className="flex items-center gap-2">
          <h2 id="practice-heatmap-heading" className="text-sm font-semibold uppercase tracking-wider text-gray-500">
            练习记录
          </h2>
          {data.currentStreak >= 2 && (
            <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-medium text-emerald-700">
              连续 {data.currentStreak} 天
            </span>
          )}
        </div>
        <p className="text-xs text-gray-400">{summary}</p>
      </div>

      <div ref={containerRef} className="w-full min-w-0 overflow-hidden pb-1">
        <div className="w-max" role="img" aria-label={ariaLabel}>
          {/* 年份：年份发生变化的那一周标出，方便跨年查看。 */}
          <div className="mb-0.5 flex gap-[2px]" aria-hidden="true">
            <div className="shrink-0" style={{ width: WEEKDAY_LABEL_WIDTH }} />
            {weeks.map((week, weekIndex) => {
              const year = week.days[0].date.getFullYear();
              const previousYear = weekIndex > 0 ? weeks[weekIndex - 1].days[0].date.getFullYear() : null;
              return (
                <div key={week.days[0].dateKey} className="relative h-3.5 text-[9px] leading-none text-gray-400" style={{ width: CELL_SIZE }}>
                  {year !== previousYear && (
                    <span className="absolute left-0 top-0 whitespace-nowrap">{year}</span>
                  )}
                </div>
              );
            })}
          </div>

          {/* 月份标签与下方网格共用列宽，标签短且不换行。 */}
          <div className="mb-1 flex gap-[2px]" aria-hidden="true">
            <div className="shrink-0" style={{ width: WEEKDAY_LABEL_WIDTH }} />
            {weeks.map((week, weekIndex) => {
              const monthLabel = week.monthLabel
                ?? (weekIndex === 0 ? `${week.days[0].date.getMonth() + 1}月` : null);
              return (
                <div key={week.days[0].dateKey} className="relative h-3.5 text-[10px] leading-none text-gray-400" style={{ width: CELL_SIZE }}>
                  {monthLabel && (
                    <span className="absolute left-0 top-0 whitespace-nowrap">{monthLabel}</span>
                  )}
                </div>
              );
            })}
          </div>

          <div className="flex gap-[2px]">
            <div className="flex shrink-0 flex-col gap-[2px]" aria-hidden="true" style={{ width: WEEKDAY_LABEL_WIDTH }}>
              {WEEKDAY_LABELS.map((label, index) => (
                <span
                  key={index}
                  className="text-right text-[9px] leading-[10px] text-gray-400"
                  style={{ width: WEEKDAY_LABEL_WIDTH, height: CELL_SIZE }}
                >
                  {label}
                </span>
              ))}
            </div>

            {weeks.map((week) => (
              <div key={week.days[0].dateKey} className="flex flex-col gap-[2px]">
                {week.days.map((day) => (
                  <div
                    key={day.dateKey}
                    className={[
                      'practice-heatmap-cell rounded-[2px] transition-shadow duration-150',
                      day.isFuture ? 'invisible' : LEVEL_CLASSES[day.level],
                      day.isToday ? 'ring-1 ring-stone-500' : 'hover:ring-1 hover:ring-stone-400',
                    ].join(' ')}
                    style={{ width: CELL_SIZE, height: CELL_SIZE }}
                    onMouseEnter={(event) => handleEnter(event, day)}
                    onMouseLeave={handleLeave}
                    aria-hidden="true"
                  />
                ))}
              </div>
            ))}
          </div>
        </div>
      </div>

      <div className="mt-2 flex items-center justify-between gap-3">
        <div className="flex items-center gap-1 text-[10px] text-gray-400" aria-hidden="true">
          <span>少</span>
          {LEVEL_CLASSES.map((className, level) => (
            <span key={level} className={`rounded-[2px] ${className}`} style={{ width: CELL_SIZE, height: CELL_SIZE }} />
          ))}
          <span>多</span>
        </div>

        <ButtonTip
          tipContent={(
            <span>
              仅含每日练习日期与次数
              <br />
              不含曲谱、录音与曲目
            </span>
          )}
          position="top"
          onClick={handleDownload}
          variant="nude"
          size="sm"
          className="text-gray-400 transition-colors hover:text-blue-500"
          aria-label="下载练习记录 JSON，仅含每个练习日期和当天练习遍数，不含曲谱、录音和练习曲目"
        >
          下载练习记录
        </ButtonTip>
      </div>

      {tooltip && typeof document !== 'undefined' && createPortal(
        <div
          role="tooltip"
          className={[
            'pointer-events-none fixed z-[60] -translate-x-1/2 rounded-md bg-stone-800 px-2 py-1 text-[11px] leading-none text-white shadow-lg',
            tooltip.below ? '' : '-translate-y-full',
          ].join(' ')}
          style={{ left: tooltip.x, top: tooltip.y }}
        >
          {tooltip.text}
        </div>,
        document.body,
      )}
    </section>
  );
};

export default PracticeHeatmap;
