import React, { useEffect, useMemo, useState } from 'react';
import {
  buildMPracticeHeatmapFromLog,
  formatMPracticeHeatmapDaySummary,
  M_PRACTICE_HEATMAP_LEVEL_MAX,
} from '../practiceStats';
import { TonePill } from './Chrome';

const WEEKDAY_LABELS = ['一', '', '三', '', '五', '', ''] as const;
const HEATMAP_LEVELS = Array.from({ length: M_PRACTICE_HEATMAP_LEVEL_MAX + 1 }, (_, index) => index);

export interface PracticeHeatmapProps {
  /** 当前视图（社区账号云端或游客本机）按本地日期汇总的每日练习次数。 */
  readonly log: Readonly<Record<string, number>>;
  readonly durationLog?: Readonly<Record<string, number>>;
  readonly busy?: boolean;
  /** 固定参考时间，便于测试与截图复现。 */
  readonly now?: number;
}

export const PracticeHeatmap: React.FC<PracticeHeatmapProps> = ({
  log, durationLog = {}, busy = false, now,
}) => {
  const referenceNow = useMemo(() => now ?? Date.now(), [now]);
  const data = useMemo(
    () => buildMPracticeHeatmapFromLog(log, durationLog, referenceNow),
    [log, durationLog, referenceNow],
  );
  const { weeks } = data;
  const [selectedDateKey, setSelectedDateKey] = useState<string | null>(null);
  const dayByDateKey = useMemo(() => {
    const map = new Map<string, (typeof weeks)[number]['days'][number]>();
    for (const week of weeks) {
      for (const day of week.days) map.set(day.dateKey, day);
    }
    return map;
  }, [weeks]);
  const selectedDay = selectedDateKey ? dayByDateKey.get(selectedDateKey) : undefined;
  const rangeSummary = `近 ${data.weeks.length} 周练习 ${data.totalCount} 次 · 坚持 ${data.activeDays} 天`;
  const detailSummary = selectedDay && !selectedDay.isFuture
    ? formatMPracticeHeatmapDaySummary(selectedDay, referenceNow)
    : null;
  const gridVars = { '--m-heatmap-weeks': data.weeks.length } as React.CSSProperties;

  const selectDay = (dateKey: string) => {
    setSelectedDateKey(previous => (previous === dateKey ? null : dateKey));
  };

  useEffect(() => {
    if (!selectedDateKey) return undefined;
    const clearIfOutsideCell = (event: PointerEvent) => {
      const target = event.target as HTMLElement | null;
      if (target?.closest('[data-m-heatmap-cell]')) return;
      setSelectedDateKey(null);
    };
    document.addEventListener('pointerdown', clearIfOutsideCell);
    return () => document.removeEventListener('pointerdown', clearIfOutsideCell);
  }, [selectedDateKey]);

  return (
    <div className="m-heatmap-card" aria-busy={busy || undefined}>
      <div className="m-heatmap-head">
        <p className={`m-heatmap-summary${detailSummary ? ' is-detail' : ''}`} aria-live="polite">
          {detailSummary ?? rangeSummary}
        </p>
        {data.currentStreak >= 2 && <TonePill tone="mint">连续 {data.currentStreak} 天</TonePill>}
      </div>

      <div className="m-heatmap-months" style={gridVars} aria-hidden="true">
        <span />
        {data.weeks.map((week, index) => (
          <span key={week.days[0]?.dateKey ?? index} className="m-heatmap-month">
            {week.monthLabel ?? ''}
          </span>
        ))}
      </div>

      <div
        className="m-heatmap-body"
        style={gridVars}
        role="group"
        aria-label={`近 ${data.weeks.length} 周练习热力图：共练习 ${data.totalCount} 次，坚持 ${data.activeDays} 天`}
        onPointerLeave={event => {
          if (event.pointerType === 'mouse') setSelectedDateKey(null);
        }}
      >
        <div className="m-heatmap-weekdays" aria-hidden="true">
          {WEEKDAY_LABELS.map((label, index) => (
            <span key={index}>{label}</span>
          ))}
        </div>
        {data.weeks.map(week => (
          <div key={week.days[0]?.dateKey} className="m-heatmap-week">
            {week.days.map(day => {
              if (day.isFuture) {
                return (
                  <span
                    key={day.dateKey}
                    className="m-heatmap-cell m-heatmap-cell--future"
                    aria-hidden="true"
                  />
                );
              }
              const selected = selectedDateKey === day.dateKey;
              return (
                <span
                  key={day.dateKey}
                  role="button"
                  tabIndex={-1}
                  data-m-heatmap-cell={day.dateKey}
                  className={`m-heatmap-cell m-heatmap-cell--${day.level}${day.isToday ? ' is-today' : ''}${selected ? ' is-selected' : ''}`}
                  aria-label={formatMPracticeHeatmapDaySummary(day, referenceNow)}
                  aria-pressed={selected}
                  onClick={() => selectDay(day.dateKey)}
                  onPointerEnter={event => {
                    if (event.pointerType === 'mouse') setSelectedDateKey(day.dateKey);
                  }}
                />
              );
            })}
          </div>
        ))}
      </div>

      <div className="m-heatmap-foot">
        <span className="m-heatmap-legend" aria-hidden="true">
          <span>少</span>
          {HEATMAP_LEVELS.map(level => (
            <i key={level} className={`m-heatmap-swatch m-heatmap-cell--${level}`} />
          ))}
          <span>多</span>
        </span>
      </div>
    </div>
  );
};
