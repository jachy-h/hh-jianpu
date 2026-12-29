import React, { useCallback, useMemo, useState } from 'react';
import ButtonTip from '../ui/ButtonTip';
import PracticeCalendarGrid from './PracticeCalendarGrid';
import { useVisiblePracticeCalendarWeeks } from '../../hooks/useVisiblePracticeCalendarWeeks';
import {
  createPracticeLogDownloadFileName,
  loadPracticeLog,
  serializePracticeLogFile,
  type PracticeHeatmapData,
  type PracticeHeatmapDay,
  type PracticeLog,
} from '../../services/practiceLog';
import type { PersonalGrowthFeedback } from '../../services/practiceGrowth';
import type { PersonalPracticeStatus } from '../../services/practicePersonal';
import { formatPracticeHeatmapDaySummary } from '../../practicePanelConfig';
import { communityText as copy } from '../../communityScoresConfig';

interface PracticeHeatmapProps {
  readonly data: PracticeHeatmapData;
  readonly growth?: PersonalGrowthFeedback;
  /** 当前视图的完整每日记录；缺省保持本机读取以兼容旧调用。 */
  readonly downloadLog?: PracticeLog;
  readonly syncStatus?: PersonalPracticeStatus;
  readonly syncing?: boolean;
  readonly error?: string | null;
  readonly isAccountView?: boolean;
  readonly offlineHint?: boolean;
  readonly onRetry?: () => void;
}

/** 练习次数由浅到深，使用猫眼绿（Lime Soap）的透明度阶梯。 */
const LEVEL_CLASSES = [
  'bg-divider',
  'bg-success-fill/20',
  'bg-success-fill/40',
  'bg-success-fill/60',
  'bg-success-fill/85',
] as const;

/**
 * 练习记录热力图。
 * 按容器宽度展示最近若干周（桌面约一年、移动端几个月），年份与月份随周变化标记。
 * 宽度始终由容器决定，不会出现横向滚动条。
 */
const PracticeHeatmap: React.FC<PracticeHeatmapProps> = ({
  data, growth, downloadLog, syncStatus = 'guest', syncing = false, error = null,
  isAccountView = false, offlineHint = false, onRetry,
}) => {
  const now = useMemo(() => new Date(), []);
  const { containerRef, visibleWeekCount } = useVisiblePracticeCalendarWeeks(data.weeks.length);
  const [hoveredDateKey, setHoveredDateKey] = useState<string | null>(null);

  const weeks = useMemo(
    () => data.weeks.slice(-Math.min(visibleWeekCount, data.weeks.length)),
    [data.weeks, visibleWeekCount],
  );
  const dayByDateKey = useMemo(() => {
    const map = new Map<string, PracticeHeatmapDay>();
    for (const week of weeks) {
      for (const day of week.days) map.set(day.dateKey, day);
    }
    return map;
  }, [weeks]);
  const hoveredDay = hoveredDateKey ? dayByDateKey.get(hoveredDateKey) : undefined;
  const activeDay = hoveredDay && !hoveredDay.isFuture ? hoveredDay : undefined;
  const hoverSummary = activeDay ? formatPracticeHeatmapDaySummary(activeDay, now) : null;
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

  const emptyMessage = syncStatus === 'loading'
    ? copy.personalPracticeLoading
    : syncStatus === 'error'
      ? (error || copy.personalPracticeSyncError)
      : isAccountView
        ? copy.personalPracticeEmptyHint
        : '播放或录音后，这里会点亮';
  const summary = totalCount > 0
    ? `${rangeLabel}练习 ${totalCount} 遍 · 坚持 ${activeDays} 天`
    : emptyMessage;

  const ariaLabel = totalCount > 0
    ? `${rangeLabel}练习热力图：共练习 ${totalCount} 遍，坚持 ${activeDays} 天`
    : syncStatus === 'loading'
      ? copy.personalPracticeLoading
      : syncStatus === 'error'
        ? copy.personalPracticeSyncError
        : `${rangeLabel}暂无练习记录`;

  // 下载的是当前视图的每日记录本身（游客未归属或当前账号的个人记录），格式保持 v1。
  const handleDownload = useCallback(() => {
    const text = serializePracticeLogFile(downloadLog ?? loadPracticeLog());
    const blob = new Blob([text], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = createPracticeLogDownloadFileName();
    anchor.click();
    URL.revokeObjectURL(url);
  }, [downloadLog]);

  const cellClassName = useCallback((day: PracticeHeatmapDay) => [
    'practice-heatmap-cell ring-inset rounded-[2px] transition-shadow duration-150',
    day.isFuture ? 'invisible' : LEVEL_CLASSES[day.level],
    day.isToday || day.dateKey === hoveredDateKey
      ? 'ring-1 ring-link'
      : 'hover:ring-1 hover:ring-link',
  ].join(' '), [hoveredDateKey]);

  const handleGridPointerMove = useCallback((event: React.PointerEvent<HTMLDivElement>) => {
    if (event.pointerType !== 'mouse') return;
    const target = event.target as HTMLElement | null;
    const element = target?.closest?.<HTMLElement>('[data-date-key]');
    const dateKey = element?.dataset.dateKey;
    if (!dateKey) return;
    const day = dayByDateKey.get(dateKey);
    if (!day || day.isFuture) return;
    setHoveredDateKey(previous => (previous === dateKey ? previous : dateKey));
  }, [dayByDateKey]);

  const lastHover = React.useRef(hoverSummary);
  React.useEffect(() => {
    if (hoverSummary) lastHover.current = hoverSummary;
  }, [hoverSummary]);

  const handleGridPointerLeave = useCallback(() => {
    setHoveredDateKey(null);
  }, []);

  return (
    <section
      aria-labelledby="practice-heatmap-heading"
      className="rounded-xl border border-divider bg-score-paper px-4 py-4 sm:px-5"
    >
      <div className="mb-3 flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
        <div className="flex items-center gap-2">
          <h2 id="practice-heatmap-heading" className="text-sm font-semibold uppercase tracking-wider text-secondary">
            练习记录
          </h2>
          {data.currentStreak >= 2 && (
            <span className="rounded-full bg-success-fill/70 px-2 py-0.5 text-[10px] font-medium text-ink">
              连续 {data.currentStreak} 天
            </span>
          )}
        </div>
        <div className="flex min-w-0 flex-wrap items-center justify-end gap-x-4 gap-y-1 text-xs">
          <p data-practice-heatmap-hover="" aria-live="polite" aria-hidden={!hoverSummary}
            className={`min-w-[9rem] text-right text-ink transition-[opacity,transform] duration-200 motion-reduce:transition-none ${
              hoverSummary ? 'translate-y-0 opacity-100' : 'translate-y-1 opacity-0'
            }`}>
            {hoverSummary || lastHover.current}
          </p>
          <p className="text-secondary">{summary}</p>
        </div>
      </div>

      {syncStatus === 'loading' && (
        <p role="status" className="mb-3 text-xs leading-5 text-secondary">{copy.personalPracticeLoading}</p>
      )}
      {syncStatus === 'error' && (
        <div role="alert" className="mb-3 flex flex-wrap items-center gap-2 rounded-lg bg-warning-soft px-3 py-2 text-xs leading-5 text-error">
          <span>{error || copy.personalPracticeSyncError}</span>
          {onRetry && (
            <ButtonTip tipContent={copy.personalPracticeRetry} position="top" onClick={onRetry} variant="ghost" size="sm">
              {copy.personalPracticeRetry}
            </ButtonTip>
          )}
        </div>
      )}
      {syncStatus === 'ready' && syncing && (
        <p role="status" className="mb-3 text-xs leading-5 text-secondary">{copy.personalPracticeSyncing}</p>
      )}

      {(growth?.welcomeBackNotice || growth?.monthlyNotice) && (
        <div className="mb-3 space-y-0.5">
          {growth?.welcomeBackNotice && (
            <p data-personal-welcome-back="" className="text-xs leading-5 text-link">
              {growth.welcomeBackNotice}
            </p>
          )}
          {growth?.monthlyNotice && (
            <p data-personal-month-notice="" className="text-xs leading-5 text-secondary">
              {growth.monthlyNotice}
            </p>
          )}
        </div>
      )}

      <div ref={containerRef} className="w-full min-w-0 overflow-hidden pb-1">
        <PracticeCalendarGrid
          weeks={weeks}
          getCellClassName={cellClassName}
          bodyProps={{
            className: 'practice-calendar-fit',
            role: 'img',
            'aria-label': ariaLabel,
            onPointerMove: handleGridPointerMove,
            onPointerLeave: handleGridPointerLeave,
          }}
        />
      </div>

      <div className="mt-2 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between sm:gap-3">
        <div className="flex items-center gap-1 text-[10px] text-secondary" aria-hidden="true">
          <span>少</span>
          {LEVEL_CLASSES.map((className, level) => (
            <span key={level} className={`rounded-[2px] ${className}`} style={{ width: 10, height: 10 }} />
          ))}
          <span>多</span>
        </div>

        <div className="flex flex-wrap items-center gap-2 sm:justify-end">
          {offlineHint && (
            <p className="text-[10px] leading-4 text-secondary">{copy.personalPracticeOfflineHint}</p>
          )}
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
            className="text-[10px] font-normal text-secondary transition-colors hover:text-link focus-visible:text-link"
            aria-label="下载练习记录 JSON，仅含每个练习日期和当天练习遍数，不含曲谱、录音和练习曲目"
          >
            下载练习记录
          </ButtonTip>
        </div>
      </div>
    </section>
  );
};

export default PracticeHeatmap;
