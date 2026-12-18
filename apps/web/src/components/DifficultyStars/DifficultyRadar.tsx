import React from 'react';
import { DIFFICULTY_DIMENSIONS, type DifficultyDimension, type ScoreDifficulty } from '@hh-jianpu/core';
import {
  DIFFICULTY_DIMENSION_RADAR_LABELS,
  DIFFICULTY_INSTRUMENT_LABELS,
  DIFFICULTY_STARS_COPY as COPY,
} from './config';

const VIEW_WIDTH = 320;
const VIEW_HEIGHT = 260;
const CENTER_X = VIEW_WIDTH / 2;
const CENTER_Y = 122;
const RADIUS = 72;
const LABEL_RADIUS = 92;
const GRID_LEVELS = [0.25, 0.5, 0.75, 1] as const;

interface RadarPoint {
  readonly dimension: DifficultyDimension;
  readonly score: number;
  readonly angle: number;
}

function polarPoint(radius: number, angle: number): readonly [number, number] {
  return [
    CENTER_X + Math.cos(angle) * radius,
    CENTER_Y + Math.sin(angle) * radius,
  ];
}

function pointString(radius: number, angle: number): string {
  const [x, y] = polarPoint(radius, angle);
  return `${x.toFixed(2)},${y.toFixed(2)}`;
}

function scoreFor(result: ScoreDifficulty, dimension: DifficultyDimension): number {
  return result.breakdown.find(item => item.dimension === dimension)?.dimensionScore ?? 0;
}

/** 六维难度雷达图，供难度星悬浮提示展示。 */
export const DifficultyRadar: React.FC<{ readonly result: ScoreDifficulty }> = ({ result }) => {
  const points: RadarPoint[] = DIFFICULTY_DIMENSIONS.map((dimension, index) => ({
    dimension,
    score: Math.min(100, Math.max(0, scoreFor(result, dimension))),
    angle: -Math.PI / 2 + (index * 2 * Math.PI) / DIFFICULTY_DIMENSIONS.length,
  }));
  const dataPoints = points
    .map(point => pointString((point.score / 100) * RADIUS, point.angle))
    .join(' ');
  const summary = points
    .map(point => `${DIFFICULTY_DIMENSION_RADAR_LABELS[point.dimension]} ${point.score.toFixed(1)}`)
    .join('，');

  return (
    <div className="difficulty-radar-tip">
      <div className="difficulty-radar-head">
        <div className="difficulty-radar-head-name">
          <strong>{DIFFICULTY_INSTRUMENT_LABELS[result.instrument]}</strong>
          <span className="difficulty-radar-switch-hint">{COPY.radarSwitchHint}</span>
        </div>
        <span className="difficulty-radar-score">{COPY.radarSubtitle(result.total, result.stars)}</span>
      </div>
      <svg
        className="difficulty-radar"
        viewBox={`0 0 ${VIEW_WIDTH} ${VIEW_HEIGHT}`}
        role="img"
        aria-label={COPY.radarAriaLabel(summary)}
      >
        {GRID_LEVELS.map(level => (
          <polygon
            key={level}
            className="difficulty-radar-grid"
            points={points.map(point => pointString(RADIUS * level, point.angle)).join(' ')}
          />
        ))}
        {points.map(point => {
          const [endX, endY] = polarPoint(RADIUS, point.angle);
          return (
            <line
              key={`axis-${point.dimension}`}
              className="difficulty-radar-axis"
              x1={CENTER_X}
              y1={CENTER_Y}
              x2={endX.toFixed(2)}
              y2={endY.toFixed(2)}
            />
          );
        })}
        <polygon className="difficulty-radar-area" points={dataPoints} />
        {points.map(point => {
          const [x, y] = polarPoint((point.score / 100) * RADIUS, point.angle);
          return (
            <circle
              key={`dot-${point.dimension}`}
              className="difficulty-radar-dot"
              cx={x.toFixed(2)}
              cy={y.toFixed(2)}
              r="2.6"
            />
          );
        })}
        {points.map(point => {
          const [x, y] = polarPoint(LABEL_RADIUS, point.angle);
          const cosine = Math.cos(point.angle);
          const sine = Math.sin(point.angle);
          const textAnchor = cosine > 0.25 ? 'start' : cosine < -0.25 ? 'end' : 'middle';
          const labelY = sine < -0.5 ? y - 12 : sine > 0.5 ? y + 2 : y - 1;
          const textX = x.toFixed(1);
          return (
            <text
              key={`label-${point.dimension}`}
              className="difficulty-radar-label"
              x={textX}
              y={labelY.toFixed(1)}
              textAnchor={textAnchor}
            >
              <tspan x={textX}>{DIFFICULTY_DIMENSION_RADAR_LABELS[point.dimension]}</tspan>
              <tspan className="difficulty-radar-value" x={textX} dy="12">
                {point.score.toFixed(1)}
              </tspan>
            </text>
          );
        })}
      </svg>
    </div>
  );
};

export default DifficultyRadar;
