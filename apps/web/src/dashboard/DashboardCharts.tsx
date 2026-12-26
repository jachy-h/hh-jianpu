import { Button } from '../components/ui/shadcn';
import React, { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { formatWeekdayLabel } from '../practiceReport/dates.js';
import { formatUsageRatio } from '../practiceReport/siteUsage.js';
import { dashboardText as copy } from './dashboardConfig.js';
import { MetricHelp } from './MetricHelp.js';
import { placeChartTooltip, type SiteChartPoint } from './dashboardSeries.js';

const useIsomorphicLayoutEffect = typeof window !== 'undefined' ? useLayoutEffect : useEffect;

interface ChartTooltipAnchor {
  readonly key: string;
  readonly x: number;
  readonly y: number;
}

function useChartTooltipPosition(
  wrapRef: React.RefObject<HTMLDivElement>,
  tooltipRef: React.RefObject<HTMLDivElement>,
  anchor: ChartTooltipAnchor | null,
): { readonly left: number; readonly top: number } {
  const [position, setPosition] = useState<{ readonly left: number; readonly top: number }>({ left: 4, top: 4 });
  useIsomorphicLayoutEffect(() => {
    if (!anchor) return;
    const wrap = wrapRef.current;
    const tooltip = tooltipRef.current;
    if (!wrap || !tooltip) return;
    const wrapRect = wrap.getBoundingClientRect();
    const tooltipRect = tooltip.getBoundingClientRect();
    const next = placeChartTooltip(
      wrapRect.width,
      wrapRect.height,
      anchor.x,
      anchor.y,
      tooltipRect.width,
      tooltipRect.height,
    );
    setPosition(previous => (
      previous.left === next.left && previous.top === next.top ? previous : next
    ));
  }, [anchor, wrapRef, tooltipRef]);
  return position;
}

function pointerAnchor(
  event: React.SyntheticEvent<Element>,
  wrap: HTMLElement,
): { x: number; y: number } {
  const wrapRect = wrap.getBoundingClientRect();
  if (event.type.startsWith('pointer')) {
    const pointer = event as React.PointerEvent<Element>;
    return {
      x: pointer.clientX - wrapRect.left,
      y: pointer.clientY - wrapRect.top,
    };
  }
  const itemRect = (event.currentTarget as Element).getBoundingClientRect();
  return {
    x: itemRect.left + itemRect.width / 2 - wrapRect.left,
    y: itemRect.top - wrapRect.top,
  };
}

interface ComicLineChartProps {
  readonly points: readonly SiteChartPoint[];
  readonly hint: string;
  /** 仅测试用：初始高亮数据点索引。 */
  readonly defaultHoveredIndex?: number;
}

/** 累计趋势折线图：实线为累计访问，虚线为累计使用，悬停/聚焦显示明细。 */
export const ComicLineChart: React.FC<ComicLineChartProps> = ({
  points, hint, defaultHoveredIndex,
}) => {
  const [hoveredIndex, setHoveredIndex] = useState<number | null>(defaultHoveredIndex ?? null);
  const tooltipId = useId();
  const areaGradientId = `dash-area-${useId().replace(/:/g, '')}`;
  if (points.length === 0) {
    return <p className="comic-chart-empty">{copy.chartNoData}</p>;
  }
  const visible = points.slice(-60);
  const width = 400;
  const height = 184;
  const paddingX = 38;
  const paddingY = 20;
  const plotWidth = width - paddingX * 2;
  const plotHeight = height - paddingY * 2;
  const maxValue = Math.max(
    1,
    ...visible.map(point => Math.max(point.visited, point.used)),
  );
  const xFor = (index: number) => (
    visible.length === 1
      ? paddingX + plotWidth / 2
      : paddingX + (index / (visible.length - 1)) * plotWidth
  );
  const yFor = (value: number) => height - paddingY - (value / maxValue) * plotHeight;
  const visitedCoords = visible.map((point, index) => `${xFor(index)},${yFor(point.visited)}`);
  const usedCoords = visible.map((point, index) => `${xFor(index)},${yFor(point.used)}`);
  const visitedArea = [
    `${paddingX},${height - paddingY}`,
    ...visitedCoords,
    `${width - paddingX},${height - paddingY}`,
  ].join(' ');
  const first = visible[0]!;
  const last = visible[visible.length - 1]!;
  const ariaSummary = `访客 ${first.visited} 个 至 ${last.visited} 个，有效使用 ${first.used} 个 至 ${last.used} 个`;
  const effectiveIndex = hoveredIndex !== null
    && hoveredIndex >= 0
    && hoveredIndex < visible.length
    ? hoveredIndex
    : null;
  const hovered = effectiveIndex !== null ? visible[effectiveIndex] : undefined;

  const handlePointerMove = (event: React.PointerEvent<HTMLElement>) => {
    const rect = event.currentTarget.getBoundingClientRect();
    if (rect.width <= 0) return;
    const xView = ((event.clientX - rect.left) / rect.width) * width;
    const rawIndex = visible.length <= 1
      ? 0
      : Math.round(((xView - paddingX) / plotWidth) * (visible.length - 1));
    setHoveredIndex(Math.max(0, Math.min(visible.length - 1, rawIndex)));
  };

  const handleKeyDown = (event: React.KeyboardEvent<HTMLElement>) => {
    if (visible.length === 0) return;
    const base = effectiveIndex ?? visible.length - 1;
    let next = base;
    if (event.key === 'ArrowLeft') next = base - 1;
    else if (event.key === 'ArrowRight') next = base + 1;
    else if (event.key === 'Home') next = 0;
    else if (event.key === 'End') next = visible.length - 1;
    else return;
    event.preventDefault();
    setHoveredIndex(Math.max(0, Math.min(visible.length - 1, next)));
  };

  const hoveredRatio = hovered
    ? hovered.visited > 0
      ? formatUsageRatio(hovered.used / hovered.visited)
      : '—'
    : '';

  return (
    <figure
      className="comic-chart"
      data-comic-line-chart=""
      tabIndex={0}
      aria-label={copy.trendCumulativeAriaLabel(ariaSummary)}
      aria-describedby={hovered ? tooltipId : undefined}
      onPointerMove={handlePointerMove}
      onPointerLeave={() => setHoveredIndex(null)}
      onPointerDown={handlePointerMove}
      onFocus={() => {
        if (effectiveIndex === null) setHoveredIndex(visible.length - 1);
      }}
      onBlur={() => setHoveredIndex(null)}
      onKeyDown={handleKeyDown}
      onContextMenu={(event) => event.preventDefault()}
    >
      <div className="comic-chart-plot">
        <svg
          viewBox={`0 0 ${width} ${height}`}
          role="img"
          aria-label={copy.trendCumulativeAriaLabel(ariaSummary)}
          className="comic-chart-svg"
        >
          <defs>
            <linearGradient id={areaGradientId} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#34D399" stopOpacity="0.38" />
              <stop offset="55%" stopColor="#34D399" stopOpacity="0.12" />
              <stop offset="100%" stopColor="#34D399" stopOpacity="0" />
            </linearGradient>
          </defs>
          {[0, 0.25, 0.5, 0.75, 1].map(ratio => {
            const y = height - paddingY - ratio * plotHeight;
            return (
              <line
                key={ratio}
                x1={paddingX}
                x2={width - paddingX}
                y1={y}
                y2={y}
                className="comic-chart-grid"
              />
            );
          })}
          <text x={paddingX} y={height - 5} className="comic-chart-axis-label">{first.label}</text>
          <text x={width - paddingX} y={height - 5} textAnchor="end" className="comic-chart-axis-label">{last.label}</text>
          <text x={paddingX} y={14} className="comic-chart-axis-label">峰值 {maxValue}</text>
          {effectiveIndex !== null && (
            <line
              x1={xFor(effectiveIndex)}
              x2={xFor(effectiveIndex)}
              y1={paddingY}
              y2={height - paddingY}
              className="comic-chart-guide"
            />
          )}
          <polygon points={visitedArea} fill={`url(#${areaGradientId})`} className="comic-chart-area" />
          <polyline points={visitedCoords.join(' ')} className="comic-chart-line comic-chart-line--visited" />
          <polyline points={usedCoords.join(' ')} className="comic-chart-line comic-chart-line--used" />
          {visible.length <= 31 && visible.map((point, index) => (
            <React.Fragment key={point.key}>
              <circle
                cx={xFor(index)}
                cy={yFor(point.visited)}
                r={3}
                className="comic-chart-dot comic-chart-dot--visited"
              />
              <circle
                cx={xFor(index)}
                cy={yFor(point.used)}
                r={2.5}
                className="comic-chart-dot comic-chart-dot--used"
              />
            </React.Fragment>
          ))}
          {hovered && effectiveIndex !== null && (
            <>
              <circle
                cx={xFor(effectiveIndex)}
                cy={yFor(hovered.visited)}
                r={4.5}
                className="comic-chart-dot--hover"
              />
              <circle
                cx={xFor(effectiveIndex)}
                cy={yFor(hovered.used)}
                r={4}
                className="comic-chart-dot--hover"
              />
            </>
          )}
        </svg>
        {hovered && effectiveIndex !== null && (
          <div
            id={tooltipId}
            role="tooltip"
            className="comic-chart-tooltip"
            style={{
              left: `clamp(84px, ${(xFor(effectiveIndex) / width) * 100}%, calc(100% - 84px))`,
              top: `clamp(0%, ${(yFor(hovered.visited) / height) * 100}%, 100%)`,
            }}
          >
            <strong>{hovered.key} {formatWeekdayLabel(hovered.key)}</strong>
            <span>{copy.tooltipVisited(hovered.visited)}</span>
            <span>{copy.tooltipUsed(hovered.used)}</span>
            <span>{copy.tooltipRatio(hoveredRatio)}</span>
          </div>
        )}
      </div>
      <figcaption className="comic-chart-caption">
        <span>{hint}</span>
        <span className="comic-chart-legend">
          <span><i className="comic-legend-mark comic-legend-mark--visited" /><MetricHelp metric="siteVisited">{copy.legendVisited}</MetricHelp></span>
          <span><i className="comic-legend-mark comic-legend-mark--used" /><MetricHelp metric="siteUsed">{copy.legendUsed}</MetricHelp></span>
        </span>
      </figcaption>
    </figure>
  );
};

export interface ComicBarValue {
  readonly value: number;
  readonly tone: 'ink' | 'gold';
}

export interface ComicBarTooltip {
  readonly title: string;
  readonly lines: readonly string[];
}

export interface ComicBarItem {
  readonly key: string;
  readonly label: string;
  readonly valueLabel?: string;
  readonly values: readonly ComicBarValue[];
  readonly ariaLabel?: string;
  readonly tooltip?: ComicBarTooltip;
}

interface ComicBarChartProps {
  readonly items: readonly ComicBarItem[];
  readonly ariaLabel: string;
  readonly selectedKey?: string;
  readonly onSelect?: (key: string) => void;
  /** 紧凑模式：柱子均分容器宽度，仅间隔显示标签，避免多日图表横向滚动。 */
  readonly compact?: boolean;
  /** 仅测试用：初始高亮柱子 key。 */
  readonly defaultHoveredKey?: string;
}

/** 柱状图；悬停/聚焦显示明细，传入 onSelect 时每根柱子可点击切换周期。 */
export const ComicBarChart: React.FC<ComicBarChartProps> = ({
  items,
  ariaLabel,
  selectedKey,
  onSelect,
  compact,
  defaultHoveredKey,
}) => {
  const [hovered, setHovered] = useState<ChartTooltipAnchor | null>(() => (
    defaultHoveredKey ? { key: defaultHoveredKey, x: 4, y: 4 } : null
  ));
  const wrapRef = useRef<HTMLDivElement>(null);
  const tooltipRef = useRef<HTMLDivElement>(null);
  const tooltipPosition = useChartTooltipPosition(wrapRef, tooltipRef, hovered);
  const tooltipId = useId();
  if (items.length === 0) {
    return <p className="comic-chart-empty">{copy.chartNoData}</p>;
  }
  const maxValue = Math.max(
    1,
    ...items.flatMap(item => item.values.map(value => value.value)),
  );
  const hoveredItem = hovered ? items.find(item => item.key === hovered.key) : undefined;

  const showTooltip = (event: React.SyntheticEvent<HTMLElement>, item: ComicBarItem) => {
    const wrap = wrapRef.current;
    if (!wrap) return;
    const anchor = pointerAnchor(event, wrap);
    setHovered({ key: item.key, x: anchor.x, y: anchor.y });
  };

  return (
    <div
      className="comic-bars-wrap"
      ref={wrapRef}
      onContextMenu={(event) => event.preventDefault()}
    >
      <div
        className={`comic-bars${compact ? ' comic-bars--compact' : ''}`}
        role="group"
        aria-label={ariaLabel}
        data-comic-bar-chart=""
      >
        {items.map((item, index) => {
          const itemStyle = { '--comic-i': index } as React.CSSProperties;
          const showLabel = !compact
            || index === 0
            || index === items.length - 1
            || ((index + 1) % 5 === 0 && items.length - 1 - index >= 2);
          const content = (
            <>
              <span className="comic-bar-columns">
                {item.values.map((value, index) => {
                  const percent = value.value > 0
                    ? Math.max(4, Math.round((value.value / maxValue) * 100))
                    : 0;
                  return (
                    <span
                      key={index}
                      className={`comic-bar-fill comic-bar-fill--${value.tone}`}
                      style={{ height: `${percent}%` }}
                    />
                  );
                })}
              </span>
              {item.valueLabel && !compact && <span className="comic-bar-value">{item.valueLabel}</span>}
              <span
                className="comic-bar-label"
                aria-hidden={compact && !showLabel ? true : undefined}
              >
                {compact && !showLabel ? '\u00A0' : item.label}
              </span>
            </>
          );
          const accessibleLabel = item.ariaLabel ?? item.label;
          const eventHandlers = {
            onPointerEnter: (event: React.PointerEvent<HTMLElement>) => showTooltip(event, item),
            onPointerMove: (event: React.PointerEvent<HTMLElement>) => showTooltip(event, item),
            onPointerLeave: () => setHovered(null),
            onPointerDown: (event: React.PointerEvent<HTMLElement>) => showTooltip(event, item),
            onFocus: (event: React.FocusEvent<HTMLElement>) => showTooltip(event, item),
            onBlur: () => setHovered(null),
          };
          if (onSelect) {
            const selected = selectedKey === item.key;
            return (
              <Button variant="unstyled"
                key={item.key}
                type="button"
                aria-pressed={selected}
                aria-label={accessibleLabel}
                aria-describedby={hovered?.key === item.key ? tooltipId : undefined}
                onClick={() => onSelect(item.key)}
                className={`comic-bar-item comic-bar-item--button${selected ? ' is-selected' : ''}`}
                style={itemStyle}
                {...eventHandlers}
              >
                {content}
              </Button>
            );
          }
          return (
            <div
              key={item.key}
              role="img"
              aria-label={accessibleLabel}
              aria-describedby={hovered?.key === item.key ? tooltipId : undefined}
              className="comic-bar-item"
              style={itemStyle}
              {...eventHandlers}
            >
              {content}
            </div>
          );
        })}
      </div>
      {hovered && hoveredItem && (
        <div
          id={tooltipId}
          ref={tooltipRef}
          role="tooltip"
          className="comic-chart-tooltip comic-bar-tooltip"
          style={{ left: `${tooltipPosition.left}px`, top: `${tooltipPosition.top}px` }}
        >
          <strong>{hoveredItem.tooltip?.title ?? hoveredItem.label}</strong>
          {(hoveredItem.tooltip?.lines ?? [hoveredItem.ariaLabel ?? hoveredItem.label]).map((line, index) => (
            <span key={index}>{line}</span>
          ))}
        </div>
      )}
    </div>
  );
};

interface ComicHorizontalBarChartProps {
  readonly items: readonly ComicBarItem[];
  readonly ariaLabel: string;
  /** 条形图固定满格值（如占比图传 100）；未传时按最大分类缩放。 */
  readonly axisMax?: number;
  readonly selectedKey?: string;
  readonly onSelect?: (key: string) => void;
  /** 仅测试用：初始高亮行 key。 */
  readonly defaultHoveredKey?: string;
}

/** 横向条形图：左侧为周期标签，避免长日期文案挤在 X 轴。 */
export const ComicHorizontalBarChart: React.FC<ComicHorizontalBarChartProps> = ({
  items,
  ariaLabel,
  axisMax,
  selectedKey,
  onSelect,
  defaultHoveredKey,
}) => {
  const [hovered, setHovered] = useState<ChartTooltipAnchor | null>(() => (
    defaultHoveredKey ? { key: defaultHoveredKey, x: 4, y: 4 } : null
  ));
  const wrapRef = useRef<HTMLDivElement>(null);
  const tooltipRef = useRef<HTMLDivElement>(null);
  const tooltipPosition = useChartTooltipPosition(wrapRef, tooltipRef, hovered);
  const tooltipId = useId();
  if (items.length === 0) {
    return <p className="comic-chart-empty">{copy.chartNoData}</p>;
  }
  const maxValue = Math.max(
    1,
    axisMax ?? Math.max(...items.flatMap(item => item.values.map(value => value.value))),
  );
  const hoveredItem = hovered ? items.find(item => item.key === hovered.key) : undefined;

  const showTooltip = (event: React.SyntheticEvent<HTMLElement>, item: ComicBarItem) => {
    const wrap = wrapRef.current;
    if (!wrap) return;
    const anchor = pointerAnchor(event, wrap);
    setHovered({ key: item.key, x: anchor.x, y: anchor.y });
  };

  return (
    <div
      className="comic-hbars-wrap"
      ref={wrapRef}
      onContextMenu={(event) => event.preventDefault()}
    >
      <div className="comic-hbars" role="group" aria-label={ariaLabel} data-comic-hbar-chart="">
        {items.map((item, index) => {
          const itemStyle = { '--comic-i': index } as React.CSSProperties;
          const content = (
            <>
              <span className="comic-hbar-label">{item.label}</span>
              <span className="comic-hbar-track">
                {item.values.map((value, index) => {
                  const percent = value.value > 0
                    ? Math.min(100, Math.max(2, Math.round((value.value / maxValue) * 100)))
                    : 0;
                  return (
                    <span
                      key={index}
                      className={`comic-hbar-fill comic-hbar-fill--${value.tone}${value.value <= 0 ? ' is-zero' : ''}`}
                      style={{ width: `${percent}%` }}
                    />
                  );
                })}
              </span>
              {item.valueLabel && <span className="comic-hbar-value">{item.valueLabel}</span>}
            </>
          );
          const accessibleLabel = item.ariaLabel ?? item.label;
          const eventHandlers = {
            onPointerEnter: (event: React.PointerEvent<HTMLElement>) => showTooltip(event, item),
            onPointerMove: (event: React.PointerEvent<HTMLElement>) => showTooltip(event, item),
            onPointerLeave: () => setHovered(null),
            onPointerDown: (event: React.PointerEvent<HTMLElement>) => showTooltip(event, item),
            onFocus: (event: React.FocusEvent<HTMLElement>) => showTooltip(event, item),
            onBlur: () => setHovered(null),
          };
          if (onSelect) {
            const selected = selectedKey === item.key;
            return (
              <Button variant="unstyled"
                key={item.key}
                type="button"
                aria-pressed={selected}
                aria-label={accessibleLabel}
                aria-describedby={hovered?.key === item.key ? tooltipId : undefined}
                onClick={() => onSelect(item.key)}
                className={`comic-hbar-row comic-hbar-row--button${selected ? ' is-selected' : ''}`}
                style={itemStyle}
                {...eventHandlers}
              >
                {content}
              </Button>
            );
          }
          return (
            <div
              key={item.key}
              role="img"
              aria-label={accessibleLabel}
              aria-describedby={hovered?.key === item.key ? tooltipId : undefined}
              className="comic-hbar-row"
              style={itemStyle}
              {...eventHandlers}
            >
              {content}
            </div>
          );
        })}
      </div>
      {hovered && hoveredItem && (
        <div
          id={tooltipId}
          ref={tooltipRef}
          role="tooltip"
          className="comic-chart-tooltip comic-hbar-tooltip"
          style={{ left: `${tooltipPosition.left}px`, top: `${tooltipPosition.top}px` }}
        >
          <strong>{hoveredItem.tooltip?.title ?? hoveredItem.label}</strong>
          {(hoveredItem.tooltip?.lines ?? [hoveredItem.ariaLabel ?? hoveredItem.label]).map((line, index) => (
            <span key={index}>{line}</span>
          ))}
        </div>
      )}
    </div>
  );
};

const PIE_TONES = ['ink', 'gold', 'ink-soft', 'olive', 'gold-soft'] as const;

export interface ComicPieItem {
  readonly key: string;
  readonly label: string;
  readonly valueLabel: string;
  /** 该分类占总样本的百分比（0–100）。 */
  readonly share: number;
  readonly ariaLabel?: string;
  readonly tooltip?: ComicBarTooltip;
}

interface ComicPieChartProps {
  readonly items: readonly ComicPieItem[];
  readonly ariaLabel: string;
  /** 仅测试用：初始高亮分类 key。 */
  readonly defaultHoveredKey?: string;
}

function piePoint(radius: number, angle: number): { readonly x: number; readonly y: number } {
  const radian = ((angle - 90) * Math.PI) / 180;
  return {
    x: 50 + radius * Math.cos(radian),
    y: 50 + radius * Math.sin(radian),
  };
}

/** 饼图：图例列出各分类次数与占比，悬停扇区或图例显示明细。 */
export const ComicPieChart: React.FC<ComicPieChartProps> = ({
  items,
  ariaLabel,
  defaultHoveredKey,
}) => {
  const [hovered, setHovered] = useState<ChartTooltipAnchor | null>(() => (
    defaultHoveredKey ? { key: defaultHoveredKey, x: 4, y: 4 } : null
  ));
  const wrapRef = useRef<HTMLDivElement>(null);
  const tooltipRef = useRef<HTMLDivElement>(null);
  const tooltipPosition = useChartTooltipPosition(wrapRef, tooltipRef, hovered);
  const tooltipId = useId();
  if (items.length === 0) {
    return <p className="comic-chart-empty">{copy.chartNoData}</p>;
  }
  const totalShare = items.reduce((sum, item) => sum + Math.max(0, item.share), 0);
  const denominator = totalShare > 0 ? totalShare : 100;
  let angle = 0;
  const slices = items.map((item, index) => {
    const sweep = (Math.max(0, item.share) / denominator) * 360;
    const slice = {
      item,
      tone: PIE_TONES[index % PIE_TONES.length],
      startAngle: angle,
      sweep,
    };
    angle += sweep;
    return slice;
  }).filter(slice => slice.sweep > 0);
  const hoveredItem = hovered ? items.find(item => item.key === hovered.key) : undefined;

  const showTooltip = (event: React.SyntheticEvent<Element>, item: ComicPieItem) => {
    const wrap = wrapRef.current;
    if (!wrap) return;
    const anchor = pointerAnchor(event, wrap);
    setHovered({ key: item.key, x: anchor.x, y: anchor.y });
  };

  return (
    <div
      className="comic-pie-wrap"
      ref={wrapRef}
      onContextMenu={(event) => event.preventDefault()}
      role="group"
      aria-label={ariaLabel}
      data-comic-pie-chart=""
    >
      <div className="comic-pie-body">
        <svg className="comic-pie-svg" viewBox="0 0 100 100" aria-hidden="true" focusable="false">
          {slices.length === 1 ? (
            <circle
              cx="50"
              cy="50"
              r="44"
              className={`comic-pie-slice comic-pie-slice--${slices[0]!.tone}${hovered?.key === slices[0]!.item.key ? ' is-active' : ''}`}
              onPointerEnter={(event) => showTooltip(event, slices[0]!.item)}
              onPointerMove={(event) => showTooltip(event, slices[0]!.item)}
              onPointerDown={(event) => showTooltip(event, slices[0]!.item)}
              onPointerLeave={() => setHovered(null)}
            />
          ) : slices.map(slice => {
            const start = piePoint(44, slice.startAngle);
            const end = piePoint(44, slice.startAngle + slice.sweep);
            const largeArc = slice.sweep > 180 ? 1 : 0;
            const path = `M 50 50 L ${start.x.toFixed(3)} ${start.y.toFixed(3)} A 44 44 0 ${largeArc} 1 ${end.x.toFixed(3)} ${end.y.toFixed(3)} Z`;
            return (
              <path
                key={slice.item.key}
                d={path}
                className={`comic-pie-slice comic-pie-slice--${slice.tone}${hovered?.key === slice.item.key ? ' is-active' : ''}`}
                onPointerEnter={(event) => showTooltip(event, slice.item)}
                onPointerMove={(event) => showTooltip(event, slice.item)}
                onPointerDown={(event) => showTooltip(event, slice.item)}
                onPointerLeave={() => setHovered(null)}
              />
            );
          })}
        </svg>
        <ul className="comic-pie-legend">
          {items.map((item, index) => {
            const tone = PIE_TONES[index % PIE_TONES.length];
            const active = hovered?.key === item.key;
            const accessibleLabel = item.ariaLabel ?? `${item.label}：${item.valueLabel}`;
            return (
              <li key={item.key}>
                <div
                  role="img"
                  tabIndex={0}
                  className={`comic-pie-legend-row${active ? ' is-active' : ''}`}
                  aria-label={accessibleLabel}
                  aria-describedby={active ? tooltipId : undefined}
                  onPointerEnter={(event) => showTooltip(event, item)}
                  onPointerMove={(event) => showTooltip(event, item)}
                  onPointerDown={(event) => showTooltip(event, item)}
                  onPointerLeave={() => setHovered(null)}
                  onFocus={(event) => showTooltip(event, item)}
                  onBlur={() => setHovered(null)}
                >
                  <i className={`comic-pie-swatch comic-pie-swatch--${tone}`} aria-hidden="true" />
                  <span className="comic-pie-label">{item.label}</span>
                  <span className="comic-pie-value">{item.valueLabel}</span>
                </div>
              </li>
            );
          })}
        </ul>
      </div>
      {hovered && hoveredItem && (
        <div
          id={tooltipId}
          ref={tooltipRef}
          role="tooltip"
          className="comic-chart-tooltip comic-pie-tooltip"
          style={{ left: `${tooltipPosition.left}px`, top: `${tooltipPosition.top}px` }}
        >
          <strong>{hoveredItem.tooltip?.title ?? hoveredItem.label}</strong>
          {(hoveredItem.tooltip?.lines ?? [hoveredItem.ariaLabel ?? hoveredItem.label]).map((line, index) => (
            <span key={index}>{line}</span>
          ))}
        </div>
      )}
    </div>
  );
};
