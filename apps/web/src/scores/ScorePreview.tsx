import React from 'react';
import { ScoreExcerpt } from '@hh-jianpu/score-view/excerpt';
import type { Score } from '@hh-jianpu/core';
import { createScoreSvgModel, type ScoreSvgOptions } from './scoreSvg';

export interface ScorePreviewProps extends ScoreSvgOptions {
  readonly score: Score;
  readonly ariaLabel: string;
  readonly className?: string;
}

/** 静态谱面预览；与编辑器共用 Core 布局和 score-view 音符组件。 */
export const ScorePreview: React.FC<ScorePreviewProps> = ({ score, ariaLabel, className, ...options }) => {
  const model = createScoreSvgModel(score, options);
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      className={className ?? 'score-svg-static'}
      width={model.width}
      height={model.height}
      viewBox={`0 0 ${model.width} ${model.height}`}
      role="img"
      aria-label={ariaLabel}
      data-line-limit={model.lineLimit}
      data-total-lines={model.totalLines}
    >
      <ScoreExcerpt
        score={score}
        layout={model.layout}
        noteFontSize={model.noteFontSize}
        lineLimit={model.lineLimit}
        currentNoteIndex={-1}
      />
    </svg>
  );
};
