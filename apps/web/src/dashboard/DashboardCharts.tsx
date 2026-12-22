import React, { useId, useRef, useState } from 'react';
import { formatWeekdayLabel } from '../practiceReport/dates.js';
import { formatUsageRatio } from '../practiceReport/siteUsage.js';
import { dashboardText as copy } from './dashboardConfig.js';
import type { SiteChartPoint, UsageRatioPoint } from './dashboardSeries.js';

interface ComicLineChartProps {
  readonly points: readonly SiteChartPoint[];
  readonly hint: string;
  /** 仅测试用：初始高亮数据点索引。 */
  readonly defaultHoveredIndex?: number;
}

/** 黄黑漫画风累计趋势折线图：实线为累计访问，虚线为累计使用，悬停/聚焦显示明细。 */
export const ComicLineChart: React.FC<ComicLineChartProps> = ({
  points, hint, defaultHoveredIndex,
}) => {
  const [hoveredIndex, setHoveredIndex] = useState<number | null>(defaultHoveredIndex ?? null);
  const tooltipId = useId();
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
  const ariaSummary = `访问 ${first.visited} 人 至 ${last.visited} 人，使用 ${first.used} 人 至 ${last.used} 人`;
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
          <polygon points={visitedArea} className="comic-chart-area" />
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
          <span><i className="comic-legend-mark comic-legend-mark--visited" />{copy.legendVisited}</span>
          <span><i className="comic-legend-mark comic-legend-mark--used" />{copy.legendUsed}</span>
        </span>
      </figcaption>
    </figure>
  );
};

interface ComicRatioChartProps {
  readonly points: readonly UsageRatioPoint[];
  readonly hint: string;
  /** 仅测试用：初始高亮数据点索引。 */
  readonly defaultHoveredIndex?: number;
}

/** 黄黑漫画风累计使用占比折线图（纵轴 0–100%），悬停/聚焦显示明细。 */
export const ComicRatioChart: React.FC<ComicRatioChartProps> = ({
  points, hint, defaultHoveredIndex,
}) => {
  const [hoveredIndex, setHoveredIndex] = useState<number | null>(defaultHoveredIndex ?? null);
  const tooltipId = useId();
  if (points.length === 0) {
    return <p className="comic-chart-empty">{copy.chartNoData}</p>;
  }
  const visible = points.slice(-60);
  const width = 400;
  const height = 184;
  const paddingX = 38;
  const paddingY = 22;
  const plotWidth = width - paddingX * 2;
  const plotHeight = height - paddingY * 2;
  const xFor = (index: number) => (
    visible.length === 1
      ? paddingX + plotWidth / 2
      : paddingX + (index / (visible.length - 1)) * plotWidth
  );
  const yFor = (ratio: number) => height - paddingY - Math.max(0, Math.min(1, ratio)) * plotHeight;
  const coords = visible.map((point, index) => `${xFor(index)},${yFor(point.ratio)}`);
  const area = [
    `${paddingX},${height - paddingY}`,
    ...coords,
    `${width - paddingX},${height - paddingY}`,
  ].join(' ');
  const first = visible[0]!;
  const last = visible[visible.length - 1]!;
  const summary = `占比 ${formatUsageRatio(first.ratio)} 至 ${formatUsageRatio(last.ratio)}`;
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

  return (
    <figure
      className="comic-chart comic-chart--compact"
      data-comic-ratio-chart=""
      tabIndex={0}
      aria-label={copy.trendRatioAriaLabel(summary)}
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
          aria-label={copy.trendRatioAriaLabel(summary)}
          className="comic-chart-svg"
        >
          {[0, 0.5, 1].map(ratio => {
            const y = yFor(ratio);
            return (
              <g key={ratio}>
                <line
                  x1={paddingX}
                  x2={width - paddingX}
                  y1={y}
                  y2={y}
                  className="comic-chart-grid"
                />
                <text x={2} y={y + 3} className="comic-chart-axis-label">
                  {Math.round(ratio * 100)}%
                </text>
              </g>
            );
          })}
          <text x={paddingX} y={height - 4} className="comic-chart-axis-label">{first.label}</text>
          <text x={width - paddingX} y={height - 4} textAnchor="end" className="comic-chart-axis-label">{last.label}</text>
          {effectiveIndex !== null && (
            <line
              x1={xFor(effectiveIndex)}
              x2={xFor(effectiveIndex)}
              y1={paddingY}
              y2={height - paddingY}
              className="comic-chart-guide"
            />
          )}
          <polygon points={area} className="comic-chart-area" />
          <polyline points={coords.join(' ')} className="comic-chart-line comic-chart-line--visited" />
          {visible.length <= 31 && visible.map((point, index) => (
            <circle
              key={point.key}
              cx={xFor(index)}
              cy={yFor(point.ratio)}
              r={2.5}
              className="comic-chart-dot comic-chart-dot--visited"
            />
          ))}
          {hovered && effectiveIndex !== null && (
            <circle
              cx={xFor(effectiveIndex)}
              cy={yFor(hovered.ratio)}
              r={4.5}
              className="comic-chart-dot--hover"
            />
          )}
        </svg>
        {hovered && effectiveIndex !== null && (
          <div
            id={tooltipId}
            role="tooltip"
            className="comic-chart-tooltip"
            style={{
              left: `clamp(84px, ${(xFor(effectiveIndex) / width) * 100}%, calc(100% - 84px))`,
              top: `clamp(0%, ${(yFor(hovered.ratio) / height) * 100}%, 100%)`,
            }}
          >
            <strong>{hovered.key} {formatWeekdayLabel(hovered.key)}</strong>
            <span>{copy.tooltipVisited(hovered.visited)}</span>
            <span>{copy.tooltipUsed(hovered.used)}</span>
            <span>{copy.tooltipRatio(formatUsageRatio(hovered.ratio))}</span>
          </div>
        )}
      </div>
      <figcaption className="comic-chart-caption">
        <span>{hint}</span>
        <span className="comic-chart-legend">
          <span><i className="comic-legend-mark comic-legend-mark--auto" />{copy.legendRatio}</span>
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
  /** 仅测试用：初始高亮柱子 key。 */
  readonly defaultHoveredKey?: string;
}

/** 黄黑漫画风柱状图；悬停/聚焦显示明细，传入 onSelect 时每根柱子可点击切换周期。 */
export const ComicBarChart: React.FC<ComicBarChartProps> = ({
  items,
  ariaLabel,
  selectedKey,
  onSelect,
  defaultHoveredKey,
}) => {
  const [hovered, setHovered] = useState<{ key: string; x: number; y: number } | null>(() => (
    defaultHoveredKey ? { key: defaultHoveredKey, x: 0, y: 0 } : null
  ));
  const wrapRef = useRef<HTMLDivElement>(null);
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
    const itemRect = event.currentTarget.getBoundingClientRect();
    const wrapRect = wrap.getBoundingClientRect();
    setHovered({
      key: item.key,
      x: itemRect.left + itemRect.width / 2 - wrapRect.left,
      y: itemRect.top - wrapRect.top,
    });
  };

  return (
    <div
      className="comic-bars-wrap"
      ref={wrapRef}
      onContextMenu={(event) => event.preventDefault()}
    >
      <div className="comic-bars" role="group" aria-label={ariaLabel} data-comic-bar-chart="">
        {items.map((item, index) => {
          const itemStyle = { '--comic-i': index } as React.CSSProperties;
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
              {item.valueLabel && <span className="comic-bar-value">{item.valueLabel}</span>}
              <span className="comic-bar-label">{item.label}</span>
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
              <button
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
              </button>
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
          role="tooltip"
          className="comic-chart-tooltip comic-bar-tooltip"
          style={{
            left: `clamp(84px, ${Math.max(84, hovered.x)}px, calc(100% - 84px))`,
            top: `${Math.max(4, hovered.y)}px`,
          }}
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
  readonly selectedKey?: string;
  readonly onSelect?: (key: string) => void;
  /** 仅测试用：初始高亮行 key。 */
  readonly defaultHoveredKey?: string;
}

/** 黄黑漫画风横向条形图：左侧为周期标签，避免长日期文案挤在 X 轴。 */
export const ComicHorizontalBarChart: React.FC<ComicHorizontalBarChartProps> = ({
  items,
  ariaLabel,
  selectedKey,
  onSelect,
  defaultHoveredKey,
}) => {
  const [hovered, setHovered] = useState<{ key: string; x: number; y: number } | null>(() => (
    defaultHoveredKey ? { key: defaultHoveredKey, x: 0, y: 0 } : null
  ));
  const wrapRef = useRef<HTMLDivElement>(null);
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
    const itemRect = event.currentTarget.getBoundingClientRect();
    const wrapRect = wrap.getBoundingClientRect();
    setHovered({
      key: item.key,
      x: itemRect.left + itemRect.width / 2 - wrapRect.left,
      y: itemRect.top - wrapRect.top,
    });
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
                    ? Math.max(2, Math.round((value.value / maxValue) * 100))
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
              <button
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
              </button>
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
          role="tooltip"
          className="comic-chart-tooltip comic-hbar-tooltip"
          style={{
            left: `clamp(84px, ${Math.max(84, hovered.x)}px, calc(100% - 84px))`,
            top: `${Math.max(4, hovered.y)}px`,
          }}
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
