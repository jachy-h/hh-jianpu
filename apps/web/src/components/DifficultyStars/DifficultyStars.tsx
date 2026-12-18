import React from 'react';
import { DIFFICULTY_MAX_STARS, type ScoreDifficulty } from '@hh-jianpu/core';
import Tooltip from '../ui/Tooltip';
import DifficultyRadar from './DifficultyRadar';
import {
  DIFFICULTY_INSTRUMENT_LABELS,
  DIFFICULTY_STARS_COPY as COPY,
  formatDifficultyStars,
} from './config';
import './DifficultyStars.css';

export interface DifficultyStarsProps {
  /** 曲谱在某个乐器画像下的难度结果，用于显示星级与悬浮雷达图。 */
  readonly result: ScoreDifficulty;
  /** 星级右侧附带 `2.5 / 5` 数值。 */
  readonly showValue?: boolean;
  /** 允许键盘聚焦以查看雷达图。 */
  readonly focusable?: boolean;
  /** 无障碍标签前附带乐器名称，例如列表名旁无法直接看出画像时使用。 */
  readonly includeInstrument?: boolean;
  readonly size?: 'sm' | 'md';
  readonly className?: string;
}

/**
 * 可复用难度星组件。
 * 支持半星显示；悬浮或聚焦显示当前难度结果的六维雷达图。
 */
export const DifficultyStars: React.FC<DifficultyStarsProps> = ({
  result,
  showValue = false,
  focusable = false,
  includeInstrument = false,
  size = 'md',
  className = '',
}) => {
  const label = includeInstrument
    ? `${DIFFICULTY_INSTRUMENT_LABELS[result.instrument]} ${COPY.starsLabel(result.stars)}`
    : COPY.starsLabel(result.stars);
  const rating = (
    <span
      className={`difficulty-stars difficulty-stars--${size}${className ? ` ${className}` : ''}`}
      role="img"
      aria-label={label}
      tabIndex={focusable ? 0 : undefined}
    >
      <span className="difficulty-stars-glyphs" aria-hidden="true">
        {Array.from({ length: DIFFICULTY_MAX_STARS }, (_, index) => {
          const fill = Math.max(0, Math.min(1, result.stars - index));
          return (
            <span className="difficulty-star" key={index}>
              <span className="difficulty-star-base">☆</span>
              {fill > 0 && (
                <span className="difficulty-star-fill" style={{ width: `${fill * 100}%` }}>
                  ★
                </span>
              )}
            </span>
          );
        })}
      </span>
      {showValue && (
        <span className="difficulty-stars-value" aria-hidden="true">
          {formatDifficultyStars(result.stars)} / {DIFFICULTY_MAX_STARS}
        </span>
      )}
    </span>
  );

  return (
    <Tooltip content={<DifficultyRadar result={result} />} tone="light" placement="top" interactive>
      {rating}
    </Tooltip>
  );
};

export default DifficultyStars;
