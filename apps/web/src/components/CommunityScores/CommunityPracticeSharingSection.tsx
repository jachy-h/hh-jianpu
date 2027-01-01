import { Button } from '../ui/shadcn';
import React, { useMemo, useState } from 'react';
import type { CommunityPracticeDay, CommunityPracticeSharing } from '../../services/communityScores';
import type { LocalPracticeSharingSummary } from '../../services/practiceSharing';
import {
  communityText as copy,
  formatLastPracticed,
  formatPracticeCount,
  formatPracticeDuration,
  formatPracticeSharingStats,
} from '../../communityScoresConfig';

const TREND_DAYS = 14;

type TrendMetric = 'count' | 'duration';

interface TrendDay {
  readonly dateKey: string;
  readonly label: string;
  readonly count: number;
  readonly durationSeconds: number;
}

interface CommunityPracticeSharingSectionProps {
  readonly sharing: CommunityPracticeSharing | null;
  readonly localSummary: LocalPracticeSharingSummary;
  readonly loading: boolean;
  readonly error: string;
  readonly onRetry: () => void;
}

function toDateKey(date: Date): string {
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${date.getFullYear()}-${month}-${day}`;
}

function buildTrendDays(days: readonly CommunityPracticeDay[]): readonly TrendDay[] {
  const byDate = new Map<string, CommunityPracticeDay>();
  for (const day of days) byDate.set(day.date, day);
  const now = new Date();
  const result: TrendDay[] = [];
  for (let offset = TREND_DAYS - 1; offset >= 0; offset -= 1) {
    const date = new Date(now.getFullYear(), now.getMonth(), now.getDate() - offset);
    const dateKey = toDateKey(date);
    const entry = byDate.get(dateKey);
    result.push({
      dateKey,
      label: `${date.getMonth() + 1}/${date.getDate()}`,
      count: entry?.practice_count ?? 0,
      durationSeconds: entry?.duration_seconds ?? 0,
    });
  }
  return result;
}

/** 练习统计：热力图下方统计描述，以及近 14 天练习趋势图。 */
const CommunityPracticeSharingSection: React.FC<CommunityPracticeSharingSectionProps> = ({
  sharing, localSummary, loading, error, onRetry,
}) => {
  const [metric, setMetric] = useState<TrendMetric>('count');
  const [hoveredIndex, setHoveredIndex] = useState<number | null>(null);
  const trendDays = useMemo(() => buildTrendDays(localSummary.days), [localSummary.days]);
  const todayKey = trendDays[trendDays.length - 1]?.dateKey ?? '';
  const metricLabel = metric === 'count' ? copy.practiceTrendCount : copy.practiceTrendDuration;
  const values = trendDays.map(day => (metric === 'count' ? day.count : day.durationSeconds));
  const maxValue = Math.max(1, ...values);
  const totalCount = trendDays.reduce((total, day) => total + day.count, 0);
  const totalDuration = trendDays.reduce((total, day) => total + day.durationSeconds, 0);
  const totalText = metric === 'count' ? formatPracticeCount(totalCount) : formatPracticeDuration(totalDuration);
  const hasTrendData = values.some(value => value > 0);
  const formatTickValue = (value: number) => {
    if (metric === 'count') return formatPracticeCount(Math.round(value));
    if (value <= 0) return '0 分钟';
    return `${Math.max(1, Math.round(value / 60))} 分钟`;
  };
  const yTicks = [maxValue, maxValue / 2, 0]
    .map(value => ({ value, top: 6 + (1 - value / maxValue) * 94 }))
    .filter((tick, index, ticks) => (
      ticks.findIndex(other => formatTickValue(other.value) === formatTickValue(tick.value)) === index
    ));
  const accountEnabled = Boolean(sharing?.enabled);
  const trendPoints = trendDays.map((day, index) => {
    const value = values[index] ?? 0;
    const x = 4 + (index / Math.max(1, trendDays.length - 1)) * 92;
    const y = 6 + (1 - value / maxValue) * 94;
    return { ...day, value, x, y };
  });
  const linePoints = trendPoints
    .map(point => `${point.x.toFixed(2)},${point.y.toFixed(2)}`)
    .join(' ');
  const hoveredPoint = hoveredIndex !== null ? trendPoints[hoveredIndex] : undefined;
  const hoveredTooltipTransform = hoveredPoint
    ? `translate(${hoveredPoint.x < 15 ? '0%' : hoveredPoint.x > 85 ? '-100%' : '-50%'}, ${hoveredPoint.y < 30 ? '8px' : 'calc(-100% - 8px)'})`
    : '';

  const handleChartPointerMove = (event: React.PointerEvent<HTMLDivElement>) => {
    const rect = event.currentTarget.getBoundingClientRect();
    if (rect.width <= 0) return;
    const ratio = Math.min(1, Math.max(0, (event.clientX - rect.left) / rect.width));
    const next = Math.round(ratio * (trendPoints.length - 1));
    setHoveredIndex(previous => (previous === next ? previous : next));
  };

  const handleChartPointerLeave = () => setHoveredIndex(null);

  return (
    <>
      <section
        aria-label={copy.practiceSummaryAriaLabel}
        className="space-y-1 px-1 text-xs leading-5 text-secondary"
      >
        {loading && <p role="status">{copy.loadingPracticeSharing}</p>}
        {!loading && !sharing && error && (
          <div className="flex flex-wrap items-center gap-2">
            <p role="alert" className="text-error">{error}</p>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="min-h-7 px-2 py-0.5 text-xs"
              onClick={onRetry}
            >
              {copy.retry}
            </Button>
          </div>
        )}
        {!loading && sharing && (
          accountEnabled ? (
            <p>
              {formatPracticeSharingStats(sharing)}
              {' · '}
              {copy.lastPracticedLabel}：{formatLastPracticed(sharing.last_practiced_at)}
            </p>
          ) : (
            <p>{copy.accountShareDisabledNote}</p>
          )
        )}
        {!loading && sharing && error && (
          <div className="flex flex-wrap items-center gap-2">
            <p role="alert" className="text-error">{error}</p>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="min-h-7 px-2 py-0.5 text-xs"
              onClick={onRetry}
            >
              {copy.retry}
            </Button>
          </div>
        )}
      </section>

      <section aria-label={copy.accountPracticeStatsTitle} className="space-y-3">
        <div className="rounded-lg border border-divider bg-paper p-4 shadow-[var(--ui-shadow-panel)]">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div className="min-w-0">
              <h4 className="text-sm font-medium text-ink">{copy.practiceTrendTitle}</h4>
              <p className="mt-0.5 text-xs text-secondary">
                {copy.practiceTrendTotalLabel} {totalText}
              </p>
            </div>
            <div
              role="group"
              aria-label={copy.practiceTrendMetricLabel}
              className="inline-flex shrink-0 rounded-md bg-control p-0.5 ring-1 ring-inset ring-divider"
            >
              {(['count', 'duration'] as const).map(value => {
                const selected = metric === value;
                return (
                  <Button
                    key={value}
                    type="button"
                    variant="ghost"
                    size="sm"
                    aria-pressed={selected}
                    className={`min-h-7 rounded-sm px-2 py-0.5 text-xs transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-focus ${selected ? 'bg-paper font-medium text-link shadow-[var(--ui-shadow-panel)]' : 'text-secondary hover:text-ink'}`}
                    onClick={() => setMetric(value)}
                  >
                    {value === 'count' ? copy.practiceTrendCount : copy.practiceTrendDuration}
                  </Button>
                );
              })}
            </div>
          </div>
          {hasTrendData ? (
            <div className="mt-4 flex gap-2">
              <div
                aria-hidden="true"
                className="relative h-36 shrink-0 text-right text-[10px] leading-none tabular-nums text-secondary"
              >
                <span className="invisible block whitespace-nowrap">{formatTickValue(maxValue)}</span>
                {yTicks.map(tick => (
                  <span
                    key={tick.value}
                    className="absolute right-0 -translate-y-1/2 whitespace-nowrap"
                    style={{ top: `${tick.top}%` }}
                  >
                    {formatTickValue(tick.value)}
                  </span>
                ))}
              </div>
              <div className="min-w-0 flex-1">
              <div
                role="img"
                aria-label={copy.practiceTrendAria(metricLabel, totalText)}
                className="relative h-36 w-full cursor-crosshair touch-none"
                onPointerMove={handleChartPointerMove}
                onPointerDown={handleChartPointerMove}
                onPointerLeave={handleChartPointerLeave}
                onPointerCancel={handleChartPointerLeave}
              >
                <div aria-hidden="true" className="pointer-events-none absolute inset-0">
                  {yTicks.map(tick => (
                    <span
                      key={tick.value}
                      className="absolute inset-x-0 h-px bg-divider/50"
                      style={{ top: `${tick.top}%` }}
                    />
                  ))}
                </div>
                <svg
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0 h-full w-full text-link"
                  viewBox="0 0 100 100"
                  preserveAspectRatio="none"
                >
                  <polygon
                    points={`${trendPoints[0]?.x ?? 4},100 ${linePoints} ${trendPoints[trendPoints.length - 1]?.x ?? 96},100`}
                    fill="currentColor"
                    opacity="0.08"
                  />
                  <polyline
                    points={linePoints}
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    vectorEffect="non-scaling-stroke"
                  />
                </svg>
                {hoveredPoint && (
                  <span
                    aria-hidden="true"
                    className="pointer-events-none absolute bottom-0 top-0 w-px -translate-x-1/2 bg-link/40"
                    style={{ left: `${hoveredPoint.x}%` }}
                  />
                )}
                {trendPoints.map((point, index) => {
                  const isHovered = hoveredIndex === index;
                  const isTodayPoint = point.dateKey === todayKey;
                  return (
                    <span
                      key={point.dateKey}
                      aria-hidden="true"
                      className={`pointer-events-none absolute -translate-x-1/2 -translate-y-1/2 rounded-full ${
                        isHovered
                          ? 'z-10 h-3 w-3 bg-link ring-2 ring-paper'
                          : point.value > 0
                            ? `bg-link ${isTodayPoint ? 'h-2.5 w-2.5 ring-2 ring-selection' : 'h-2 w-2'}`
                            : 'h-1.5 w-1.5 bg-link/35'
                      }`}
                      style={{ left: `${point.x}%`, top: `${point.y}%` }}
                    />
                  );
                })}
                {hoveredPoint && (
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute z-20 whitespace-nowrap rounded-md border border-divider bg-paper px-2 py-1 text-xs text-ink shadow-[var(--ui-shadow-panel)]"
                    style={{
                      left: `${hoveredPoint.x}%`,
                      top: `${hoveredPoint.y}%`,
                      transform: hoveredTooltipTransform,
                    }}
                  >
                    <span className="font-medium">{hoveredPoint.label}</span>
                    <span className="ml-1 text-secondary">
                      {metric === 'count'
                        ? formatPracticeCount(hoveredPoint.count)
                        : formatPracticeDuration(hoveredPoint.durationSeconds)}
                    </span>
                  </div>
                )}
              </div>
              <div className="relative mt-1.5 h-4 text-xs text-secondary" aria-hidden="true">
                {trendPoints.map((point, index) => {
                  const shouldShow = index === 0
                    || index === trendPoints.length - 1
                    || (index % 2 === 0 && index < trendPoints.length - 2);
                  if (!shouldShow) return null;
                  const alignClass = point.x < 10 ? '' : point.x > 90 ? '-translate-x-full' : '-translate-x-1/2';
                  return (
                    <span
                      key={point.dateKey}
                      className={`absolute top-0 whitespace-nowrap ${alignClass}`.trim()}
                      style={{ left: `${point.x}%` }}
                    >
                      {point.label}
                    </span>
                  );
                })}
              </div>
              </div>
            </div>
          ) : (
            <p className="mt-4 flex h-36 items-center justify-center rounded-md border border-dashed border-divider bg-canvas/50 px-3 text-xs text-secondary">
              {copy.practiceTrendEmpty}
            </p>
          )}
        </div>
      </section>
    </>
  );
};

export default CommunityPracticeSharingSection;
