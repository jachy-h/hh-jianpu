import { Button } from '../ui/shadcn';
import React, { useCallback, useRef, useState } from 'react';
import { formatRecordingTime } from '../../services/recording';
import { RECORDING_GRADE_DOT_CLASS, RECORDING_GRADE_LABEL } from './recordingGradeStyle';
import {
  SCORE_CHART_MAX,
  SCORE_CHART_MIN,
  nearestScoreChartPoint,
  scoreChartDisplayXPercent,
  type ScoreChartPoint,
} from './recordingPresentation';

interface PracticeScoreChartProps {
  readonly points: readonly ScoreChartPoint[];
}

const Y_TICKS = [SCORE_CHART_MAX, 50, SCORE_CHART_MIN] as const;
function tickTopPercent(value: number): number {
  return ((SCORE_CHART_MAX - value) / (SCORE_CHART_MAX - SCORE_CHART_MIN)) * 100;
}

/**
 * 单首曲谱的评分趋势图。
 * 纵轴为录音总分（0–100），横轴按「第 N 条」录音顺序均分；
 * 鼠标在绘图区内移动时自动对齐最近的节点并显示竖线与详情，无需悬停在点上。
 */
const PracticeScoreChart: React.FC<PracticeScoreChartProps> = ({ points }) => {
  const plotRef = useRef<HTMLDivElement>(null);
  const [activePointId, setActivePointId] = useState<string | null>(null);
  const activePoint = activePointId ? points.find(point => point.id === activePointId) ?? null : null;
  const firstOrder = points[0]?.orderNo ?? 1;
  const lastOrder = points[points.length - 1]?.orderNo ?? 1;

  const handlePointerMove = useCallback((event: React.PointerEvent<HTMLDivElement>) => {
    const element = plotRef.current;
    if (!element || points.length === 0) return;
    const rect = element.getBoundingClientRect();
    if (rect.width <= 0) return;
    const pointerX = ((event.clientX - rect.left) / rect.width) * 100;
    const nearest = nearestScoreChartPoint(points, pointerX);
    if (nearest) setActivePointId(nearest.id);
  }, [points]);

  const handlePointerLeave = useCallback(() => {
    setActivePointId(null);
  }, []);

  const activeGradeLabel = activePoint ? RECORDING_GRADE_LABEL[activePoint.grade] : null;
  const popoverHorizontalClass = activePoint
    ? activePoint.xPercent <= 30
      ? 'left-0'
      : activePoint.xPercent >= 70
        ? 'right-0'
        : 'left-0 -translate-x-1/2'
    : '';
  const popoverVerticalClass = activePoint && activePoint.yPercent < 40
    ? 'top-full mt-2'
    : 'bottom-full mb-2';

  return (
    <section
      aria-label="评分趋势"
      className="rounded-xl border border-divider bg-score-paper px-3 py-3 sm:px-4"
    >
      <div className="mb-2 flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5">
        <h4 className="text-xs font-semibold text-ink">评分趋势</h4>
        <span className="text-[10px] tabular-nums text-secondary">
          {points.length > 0 ? `共 ${points.length} 条有评分录音` : '按第 N 条录音排列'}
        </span>
      </div>

      {points.length === 0 ? (
        <p className="flex min-h-28 items-center justify-center rounded-lg bg-canvas/60 px-3 py-6 text-center text-[11px] leading-5 text-secondary">
          有音高轨迹的录音会在这里画出评分变化。
        </p>
      ) : (
        <div className="flex gap-1.5">
          {/* 纵轴刻度：固定在绘图区左侧，和横线对齐。 */}
          <div className="relative h-36 w-6 shrink-0 text-right text-[10px] leading-none tabular-nums text-secondary" aria-hidden="true">
            {Y_TICKS.map(tick => (
              <span
                key={tick}
                className="absolute right-0 -translate-y-1/2"
                style={{ top: `${tickTopPercent(tick)}%` }}
              >
                {tick}
              </span>
            ))}
          </div>

          <div className="min-w-0 flex-1">
            <div
              ref={plotRef}
              className="relative h-36"
              onPointerMove={handlePointerMove}
              onPointerDown={handlePointerMove}
              onPointerLeave={handlePointerLeave}
              onPointerCancel={handlePointerLeave}
            >
              {/* 横向参考线：100 / 50 / 0 分。 */}
              <div className="pointer-events-none absolute inset-x-0 top-0 border-t border-divider/70" aria-hidden="true" />
              <div className="pointer-events-none absolute inset-x-0 top-1/2 border-t border-dashed border-divider/70" aria-hidden="true" />
              <div className="pointer-events-none absolute inset-x-0 bottom-0 border-t border-divider/70" aria-hidden="true" />

              <svg
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 h-full w-full overflow-visible"
                viewBox="0 0 100 100"
                preserveAspectRatio="none"
              >
                {points.length > 1 && (
                  <polyline
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.5"
                    vectorEffect="non-scaling-stroke"
                    className="text-secondary/45"
                    points={points.map(point => `${scoreChartDisplayXPercent(point.xPercent)},${point.yPercent}`).join(' ')}
                  />
                )}
              </svg>

              {activePoint && (
                <>
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-y-0 z-10 w-px -translate-x-1/2 bg-secondary/40"
                    style={{ left: `${scoreChartDisplayXPercent(activePoint.xPercent)}%` }}
                  />
                  <div
                    className="pointer-events-none absolute z-40"
                    style={{
                      left: `${scoreChartDisplayXPercent(activePoint.xPercent)}%`,
                      top: `${activePoint.yPercent}%`,
                    }}
                  >
                    <div
                      className={`absolute w-max whitespace-nowrap rounded-md bg-[var(--hh-tooltip-background)] px-2.5 py-1.5 text-[11px] leading-[1.5] text-[var(--hh-tooltip-foreground)] shadow-[0_4px_12px_rgb(0_0_0/0.16)] ${popoverHorizontalClass} ${popoverVerticalClass}`}
                    >
                      <div className="flex items-center gap-1.5">
                        <span aria-hidden="true" className={`h-1.5 w-1.5 shrink-0 rounded-full ${RECORDING_GRADE_DOT_CLASS[activePoint.grade]}`} />
                        <span className="font-medium">第 {activePoint.orderNo} 条</span>
                        <span aria-hidden="true" className="opacity-50">·</span>
                        <span className="font-semibold tabular-nums">{activePoint.total} 分</span>
                        <span aria-hidden="true" className="opacity-50">·</span>
                        <span>{activeGradeLabel}</span>
                      </div>
                      <div className="mt-0.5 text-[10px] tabular-nums opacity-75">
                        {formatRecordingTime(activePoint.createdAt)}
                      </div>
                    </div>
                  </div>
                </>
              )}

              {points.map(point => {
                const gradeLabel = RECORDING_GRADE_LABEL[point.grade];
                const timeLabel = formatRecordingTime(point.createdAt);
                const isActive = activePoint?.id === point.id;
                return (
                  <Button variant="unstyled" size={null}
                    key={point.id}
                    type="button"
                    onFocus={() => setActivePointId(point.id)}
                    onBlur={() => setActivePointId(previous => (previous === point.id ? null : previous))}
                    onClick={() => setActivePointId(point.id)}
                    aria-label={`第 ${point.orderNo} 条录音，${point.total} 分，${gradeLabel}，${timeLabel}`}
                    className={`pointer-events-none absolute z-20 grid h-5 w-5 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full transition-transform focus-visible:outline focus-visible:outline-2 focus-visible:outline-focus ${
                      isActive ? 'scale-125' : ''
                    }`}
                    style={{ left: `${scoreChartDisplayXPercent(point.xPercent)}%`, top: `${point.yPercent}%` }}
                  >
                    <span
                      aria-hidden="true"
                      className={`rounded-full ${RECORDING_GRADE_DOT_CLASS[point.grade]} ${
                        isActive ? 'h-3 w-3 ring-4 ring-selection' : 'h-2.5 w-2.5 ring-2 ring-score-paper'
                      }`}
                    />
                  </Button>
                );
              })}

              {/* 透明交互层：鼠标经过绘图区任意位置都对齐最近的节点。 */}
              <div className="absolute inset-0 z-30 cursor-crosshair" aria-hidden="true" />
            </div>

            <div className="mt-1 flex justify-between text-[10px] leading-none tabular-nums text-secondary" aria-hidden="true">
              <span>第 {firstOrder} 条</span>
              {points.length > 1 && <span>第 {lastOrder} 条</span>}
            </div>
          </div>
        </div>
      )}
    </section>
  );
};

export default PracticeScoreChart;
