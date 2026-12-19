import React, { memo, useId } from 'react';
import { buildScoreLandscape } from '../../utils/scoreLandscape';
import './CommunityScorePattern.css';

interface CommunityScorePatternProps {
  readonly seed: string;
}

/** 社区曲谱卡片的装饰版画，随曲名固定，不参与交互。 */
export const CommunityScorePattern: React.FC<CommunityScorePatternProps> = memo(({ seed }) => {
  const { palette, sun, distant, slope, tide, gold, grain } = buildScoreLandscape(seed);
  const sunId = useId();
  return (
    <div className="community-score-pattern" data-palette={palette} aria-hidden="true">
      <svg viewBox="0 0 200 90" preserveAspectRatio="xMaxYMax meet" focusable="false" fill="currentColor">
        <path d={distant} opacity=".13" />
        {sun && (
          <g transform={`translate(${sun.x} ${sun.y})`}>
            <linearGradient id={sunId} x2=".2" y2="1">
              <stop stopColor="#cc8a39" />
              <stop offset="1" stopColor="#f6d897" />
            </linearGradient>
            <circle r="9" fill={`url(#${sunId})`} />
            <circle r="11.5" fill="none" stroke="#c5954f" strokeWidth=".55" opacity=".55" />
          </g>
        )}
        <path d={slope.wash} opacity=".18" />
        <path d={tide.wash} opacity=".16" />
        <g fill="none" stroke="currentColor" strokeWidth=".75">
          <path d={slope.lines} opacity=".82" />
          <path d={tide.lines} opacity=".65" />
          <path d={gold} stroke="#bf8a42" strokeWidth=".9" />
        </g>
        <g fill="none" stroke="currentColor" strokeLinecap="round">
          <path d={grain.fine} strokeWidth=".72" opacity=".42" />
          <path d={grain.coarse} strokeWidth="1.05" opacity=".35" />
        </g>
      </svg>
    </div>
  );
});

CommunityScorePattern.displayName = 'CommunityScorePattern';

export default CommunityScorePattern;
