import React, { useCallback, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  DEFAULT_TREND_WINDOW,
  buildPresetCurves,
  summarizePreset,
} from '../features/beat-visualizer-lab/presetCurves';
import type { PresetCurve } from '../features/beat-visualizer-lab/presetCurves';
import { NOISE_PRESETS } from '../features/beat-visualizer-lab/scene3d/types';
import type { NoisePreset, NoisePresetOption } from '../features/beat-visualizer-lab/scene3d/types';
import './beat-curves.css';

type FocusValue = NoisePreset | 'all';

const BEATS_MIN = 24;
const BEATS_MAX = 240;
const DEFAULT_BEATS = 160;

const CHART_WIDTH = 1000;
const CHART_HEIGHT = 440;
const CHART_MARGIN = { top: 26, right: 26, bottom: 48, left: 58 } as const;
const PLOT_WIDTH = CHART_WIDTH - CHART_MARGIN.left - CHART_MARGIN.right;
const PLOT_HEIGHT = CHART_HEIGHT - CHART_MARGIN.top - CHART_MARGIN.bottom;

const PRESET_COLORS: Record<NoisePreset, string> = {
  wave: '#3c7fa6',
  rolling: '#5f8b5a',
  ridged: '#b5663f',
  turbulent: '#84639a',
  calm: '#8f9884',
};

const PRESET_BY_ID = NOISE_PRESETS.reduce<Record<NoisePreset, NoisePresetOption>>(
  (accumulator, option) => {
    accumulator[option.id] = option;
    return accumulator;
  },
  {} as Record<NoisePreset, NoisePresetOption>,
);

const clamp = (value: number, min: number, max: number): number =>
  Math.min(max, Math.max(min, value));

const NICE_STEPS = [1, 2, 2.5, 5, 10] as const;

/** 把任意跨度收敛到 1 / 2 / 2.5 / 5 × 10ⁿ 的坐标刻度。 */
const niceStep = (rough: number): number => {
  if (!Number.isFinite(rough) || rough <= 0) return 1;
  const magnitude = 10 ** Math.floor(Math.log10(rough));
  const normalized = rough / magnitude;
  const nice = NICE_STEPS.find((value) => normalized <= value) ?? 10;
  return nice * magnitude;
};

const formatTick = (value: number): string =>
  Math.abs(value) < 1e-9 ? '0.0' : value.toFixed(1);

interface SparklineProps {
  readonly curve: PresetCurve;
  readonly showTrend: boolean;
}

const Sparkline: React.FC<SparklineProps> = ({ curve, showTrend }) => {
  const width = 240;
  const height = 56;
  const padding = 5;
  const values = curve.heights;
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = max - min || 1;

  const buildPath = (series: readonly number[]): string =>
    series
      .map((value, index) => {
        const x = padding + (index / Math.max(1, series.length - 1)) * (width - padding * 2);
        const y = padding + ((max - value) / span) * (height - padding * 2);
        return `${index === 0 ? 'M' : 'L'}${x.toFixed(2)},${y.toFixed(2)}`;
      })
      .join(' ');

  return (
    <svg className="curve-sparkline" viewBox={`0 0 ${width} ${height}`} aria-hidden="true">
      <path d={buildPath(values)} fill="none" stroke={PRESET_COLORS[curve.preset]} strokeWidth={showTrend ? 1 : 1.8} opacity={showTrend ? 0.28 : 0.85} />
      {showTrend && (
        <path d={buildPath(curve.trend)} fill="none" stroke={PRESET_COLORS[curve.preset]} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" />
      )}
    </svg>
  );
};

const BeatCurvesLabPage: React.FC = () => {
  const [beats, setBeats] = useState(DEFAULT_BEATS);
  const [focus, setFocus] = useState<FocusValue>('all');
  const [showTrend, setShowTrend] = useState(true);
  const [hoverIndex, setHoverIndex] = useState<number | null>(null);

  const curves = useMemo(() => buildPresetCurves(beats, DEFAULT_TREND_WINDOW), [beats]);
  const visibleCurves = useMemo(
    () => (focus === 'all' ? curves : curves.filter((curve) => curve.preset === focus)),
    [curves, focus],
  );
  const summaries = useMemo(
    () => curves.map((curve) => ({ curve, summary: summarizePreset(curve.heights) })),
    [curves],
  );

  const yDomain = useMemo(() => {
    const values = visibleCurves.flatMap((curve) => curve.heights);
    if (values.length === 0) return { min: -1, max: 1, step: 0.5 };
    const min = Math.min(...values);
    const max = Math.max(...values);
    const span = max - min || 1;
    const step = niceStep((span * 1.12) / 6);
    return {
      min: Math.floor((min - span * 0.04) / step) * step,
      max: Math.ceil((max + span * 0.04) / step) * step,
      step,
    };
  }, [visibleCurves]);

  const xFor = useCallback(
    (index: number): number =>
      CHART_MARGIN.left + (index / Math.max(1, beats - 1)) * PLOT_WIDTH,
    [beats],
  );

  const yFor = useCallback(
    (value: number): number =>
      CHART_MARGIN.top + ((yDomain.max - value) / (yDomain.max - yDomain.min)) * PLOT_HEIGHT,
    [yDomain],
  );

  const buildPath = useCallback(
    (values: readonly number[]): string =>
      values
        .map((value, index) => `${index === 0 ? 'M' : 'L'}${xFor(index).toFixed(2)},${yFor(value).toFixed(2)}`)
        .join(' '),
    [xFor, yFor],
  );

  const yTicks = useMemo(() => {
    const count = Math.max(1, Math.round((yDomain.max - yDomain.min) / yDomain.step));
    return Array.from(
      { length: count + 1 },
      (_, index) => yDomain.min + yDomain.step * index,
    );
  }, [yDomain]);

  const xTickStep = useMemo(() => Math.max(10, Math.ceil(beats / 6 / 10) * 10), [beats]);
  const xTicks = useMemo(() => {
    const ticks: number[] = [];
    for (let beat = 0; beat < beats; beat += xTickStep) ticks.push(beat);
    return ticks;
  }, [beats, xTickStep]);

  const handleBeatCount = useCallback((event: React.ChangeEvent<HTMLInputElement>): void => {
    setBeats(Number(event.target.value));
    setHoverIndex(null);
  }, []);

  const handleFocus = useCallback((value: FocusValue): void => {
    setFocus(value);
    setHoverIndex(null);
  }, []);

  const handleToggleTrend = useCallback((): void => {
    setShowTrend((current) => !current);
  }, []);

  const handlePointerMove = useCallback(
    (event: React.PointerEvent<SVGSVGElement>): void => {
      const rect = event.currentTarget.getBoundingClientRect();
      if (rect.width === 0) return;
      const xInView = ((event.clientX - rect.left) / rect.width) * CHART_WIDTH;
      const ratio = clamp((xInView - CHART_MARGIN.left) / PLOT_WIDTH, 0, 1);
      setHoverIndex(Math.round(ratio * (beats - 1)));
    },
    [beats],
  );

  const handlePointerLeave = useCallback((): void => {
    setHoverIndex(null);
  }, []);

  const focusCurve = focus === 'all' ? null : curves.find((curve) => curve.preset === focus) ?? null;

  const hover = useMemo(() => {
    if (hoverIndex === null) return null;
    const x = xFor(hoverIndex);
    const boxWidth = 192;
    const boxHeight = 40 + visibleCurves.length * 20;
    const boxX =
      x + 16 + boxWidth > CHART_WIDTH - CHART_MARGIN.right
        ? x - 16 - boxWidth
        : x + 16;
    return {
      index: hoverIndex,
      x,
      boxX: clamp(boxX, CHART_MARGIN.left, CHART_WIDTH - CHART_MARGIN.right - boxWidth),
      boxWidth,
      boxHeight,
      rows: visibleCurves,
    };
  }, [hoverIndex, visibleCurves, xFor]);

  return (
    <main className="curves-page">
      <header className="curves-header">
        <Link to="/labs">← 返回实验室</Link>
        <span>HH JIANPU / LAB 06</span>
      </header>

      <section className="curves-content">
        <div className="curves-intro">
          <p className="curves-eyebrow">BEAT VISUALIZER / TERRAIN</p>
          <h1>
            起伏趋势<span> / Terrain Curves</span>
          </h1>
          <div className="curves-lede">
            <p>
              把三维微缩世界里的五种起伏预设展开成二维曲线。横轴是拍，纵轴是每一座岛的高度；
              细线保留原始起伏，粗线是 {DEFAULT_TREND_WINDOW} 拍滑动平均后的趋势。
            </p>
            <a
              className="curves-jump"
              href="/labs/beat-visualizer-3d/"
              target="_blank"
              rel="noopener noreferrer"
            >
              打开三维微缩世界 <span aria-hidden="true">↗</span>
            </a>
          </div>
        </div>

        <div className="curves-controls">
          <div className="curves-chips" role="group" aria-label="起伏预设">
            <button
              type="button"
              className="curves-chip"
              data-active={focus === 'all'}
              aria-pressed={focus === 'all'}
              onClick={() => handleFocus('all')}
            >
              <span className="curves-chip-dot" data-multi="true" aria-hidden="true" />
              全部叠加
            </button>
            {NOISE_PRESETS.map((option) => (
              <button
                key={option.id}
                type="button"
                className="curves-chip"
                data-active={focus === option.id}
                aria-pressed={focus === option.id}
                title={option.hint}
                onClick={() => handleFocus(option.id)}
              >
                <span
                  className="curves-chip-dot"
                  style={{ background: PRESET_COLORS[option.id] }}
                  aria-hidden="true"
                />
                {option.label}
              </button>
            ))}
          </div>

          <div className="curves-range">
            <label htmlFor="curves-beats">显示拍数</label>
            <input
              id="curves-beats"
              type="range"
              min={BEATS_MIN}
              max={BEATS_MAX}
              step={8}
              value={beats}
              onChange={handleBeatCount}
            />
            <output htmlFor="curves-beats">{beats} 拍</output>
          </div>

          <button
            type="button"
            className="curves-toggle"
            data-active={showTrend}
            aria-pressed={showTrend}
            onClick={handleToggleTrend}
          >
            <span className="curves-toggle-track" aria-hidden="true"><span /></span>
            趋势线
          </button>
        </div>

        <figure className="curves-chart-card">
          <figcaption>
            <span>{focusCurve ? `${PRESET_BY_ID[focusCurve.preset].label} · ${PRESET_BY_ID[focusCurve.preset].hint}` : '五种预设叠加对比'}</span>
            <span className="curves-chart-axis-note">高度 / 世界单位</span>
          </figcaption>

          <div className="curves-chart-wrap">
            <svg
              className="curves-chart"
              viewBox={`0 0 ${CHART_WIDTH} ${CHART_HEIGHT}`}
              role="img"
              aria-label="起伏预设的高度趋势曲线"
              onPointerMove={handlePointerMove}
              onPointerLeave={handlePointerLeave}
            >
              {yTicks.map((tick) => (
                <g key={`y-${tick}`}>
                  <line
                    x1={CHART_MARGIN.left}
                    y1={yFor(tick)}
                    x2={CHART_WIDTH - CHART_MARGIN.right}
                    y2={yFor(tick)}
                    className="curves-grid-line"
                  />
                  <text
                    x={CHART_MARGIN.left - 12}
                    y={yFor(tick) + 4}
                    textAnchor="end"
                    className="curves-axis-label"
                  >
                    {formatTick(tick)}
                  </text>
                </g>
              ))}

              {yDomain.min < 0 && yDomain.max > 0 && (
                <line
                  x1={CHART_MARGIN.left}
                  y1={yFor(0)}
                  x2={CHART_WIDTH - CHART_MARGIN.right}
                  y2={yFor(0)}
                  className="curves-zero-line"
                />
              )}

              {xTicks.map((beat) => (
                <g key={`x-${beat}`}>
                  <line
                    x1={xFor(beat)}
                    y1={CHART_MARGIN.top}
                    x2={xFor(beat)}
                    y2={CHART_MARGIN.top + PLOT_HEIGHT}
                    className="curves-grid-line curves-grid-line--vertical"
                  />
                  <text
                    x={xFor(beat)}
                    y={CHART_MARGIN.top + PLOT_HEIGHT + 24}
                    textAnchor="middle"
                    className="curves-axis-label"
                  >
                    {beat + 1}
                  </text>
                </g>
              ))}
              <text
                x={CHART_WIDTH - CHART_MARGIN.right}
                y={CHART_HEIGHT - 8}
                textAnchor="end"
                className="curves-axis-label curves-axis-label--unit"
              >
                拍
              </text>

              {focusCurve && (
                <path
                  d={`${buildPath(showTrend ? focusCurve.trend : focusCurve.heights)} L${xFor(beats - 1).toFixed(2)},${(CHART_MARGIN.top + PLOT_HEIGHT).toFixed(2)} L${xFor(0).toFixed(2)},${(CHART_MARGIN.top + PLOT_HEIGHT).toFixed(2)} Z`}
                  fill={PRESET_COLORS[focusCurve.preset]}
                  opacity={0.1}
                />
              )}

              {visibleCurves.map((curve) => (
                <g key={curve.preset}>
                  <path
                    d={buildPath(curve.heights)}
                    fill="none"
                    stroke={PRESET_COLORS[curve.preset]}
                    strokeWidth={showTrend ? 1.4 : focus === curve.preset ? 3 : 2.2}
                    opacity={showTrend ? 0.32 : 0.9}
                    strokeLinejoin="round"
                  />
                  {showTrend && (
                    <path
                      d={buildPath(curve.trend)}
                      fill="none"
                      stroke={PRESET_COLORS[curve.preset]}
                      strokeWidth={focus === curve.preset ? 3 : 2.2}
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  )}
                  {focus === curve.preset && beats <= 120 && (
                    <g fill={PRESET_COLORS[curve.preset]}>
                      {curve.heights.map((value, index) => (
                        <circle key={index} cx={xFor(index)} cy={yFor(value)} r={1.8} opacity={0.55} />
                      ))}
                    </g>
                  )}
                </g>
              ))}

              {hover && (
                <g pointerEvents="none">
                  <line
                    x1={hover.x}
                    y1={CHART_MARGIN.top}
                    x2={hover.x}
                    y2={CHART_MARGIN.top + PLOT_HEIGHT}
                    className="curves-hover-line"
                  />
                  {hover.rows.map((curve) => (
                    <circle
                      key={curve.preset}
                      cx={hover.x}
                      cy={yFor(curve.heights[hover.index])}
                      r={4}
                      fill={PRESET_COLORS[curve.preset]}
                      stroke="#fbfaf4"
                      strokeWidth={2}
                    />
                  ))}
                  <rect
                    x={hover.boxX}
                    y={CHART_MARGIN.top + 10}
                    width={hover.boxWidth}
                    height={hover.boxHeight}
                    rx={10}
                    className="curves-tooltip"
                  />
                  <text
                    x={hover.boxX + 12}
                    y={CHART_MARGIN.top + 30}
                    className="curves-tooltip-title"
                  >
                    第 {hover.index + 1} 拍
                  </text>
                  {hover.rows.map((curve, index) => {
                    const rowY = CHART_MARGIN.top + 50 + index * 20;
                    return (
                      <g key={curve.preset}>
                        <circle cx={hover.boxX + 16} cy={rowY - 4} r={3.5} fill={PRESET_COLORS[curve.preset]} />
                        <text x={hover.boxX + 28} y={rowY} className="curves-tooltip-label">
                          {PRESET_BY_ID[curve.preset].label}
                        </text>
                        <text
                          x={hover.boxX + hover.boxWidth - 12}
                          y={rowY}
                          textAnchor="end"
                          className="curves-tooltip-value"
                        >
                          {curve.heights[hover.index].toFixed(2)}
                        </text>
                      </g>
                    );
                  })}
                </g>
              )}
            </svg>
          </div>
        </figure>

        <div className="curves-cards-head">
          <h2>曲线特征</h2>
          <span>卡片内走势各自缩放 · 振幅见数值</span>
        </div>
        <section className="curves-cards" aria-label="各预设的曲线特征">
          {summaries.map(({ curve, summary }) => (
            <button
              key={curve.preset}
              type="button"
              className="curves-card"
              data-active={focus === curve.preset}
              aria-pressed={focus === curve.preset}
              onClick={() => handleFocus(curve.preset)}
            >
              <span className="curves-card-head">
                <span className="curves-card-name">
                  <span
                    className="curves-chip-dot"
                    style={{ background: PRESET_COLORS[curve.preset] }}
                    aria-hidden="true"
                  />
                  {PRESET_BY_ID[curve.preset].label}
                </span>
                <span className="curves-card-hint">{PRESET_BY_ID[curve.preset].hint}</span>
              </span>
              <Sparkline curve={curve} showTrend={showTrend} />
              <span className="curves-card-stats">
                <span title="最高点与最低点之差">
                  <span className="curves-stat-value">{summary.range.toFixed(1)}</span>
                  <span className="curves-stat-label">振幅</span>
                </span>
                <span title="相邻两拍高度差的平均值">
                  <span className="curves-stat-value">{summary.meanChange.toFixed(2)}</span>
                  <span className="curves-stat-label">平均变化</span>
                </span>
                <span title="连续上升的最长拍数">
                  <span className="curves-stat-value">{summary.longestRise}</span>
                  <span className="curves-stat-label">最长上行</span>
                </span>
                <span title="连续下降的最长拍数">
                  <span className="curves-stat-value">{summary.longestFall}</span>
                  <span className="curves-stat-label">最长下行</span>
                </span>
              </span>
            </button>
          ))}
        </section>

        <p className="curves-footnote">
          曲线直接取自三维页面的 <code>heightForPreset</code>，与场景中的平台高度共用同一套算法；
          切换「起伏预设」时看到的上下坡就是这里的曲线。在图表上悬停可以读取每一拍的高度。
        </p>
      </section>

      <footer className="curves-footer">
        <span>READ THE TERRAIN</span>
        <span>SHAKE / ROLL / RIDGE / TURBULENCE / CALM</span>
      </footer>
    </main>
  );
};

export default BeatCurvesLabPage;
