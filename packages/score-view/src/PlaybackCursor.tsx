import React, { useEffect, useState } from 'react';
import { resolveTimeCursor } from '@hh-jianpu/core';
import type { PlaybackPosition, ScoreLayout, TimeCursor } from '@hh-jianpu/core';
import { startCursorAnimation } from './cursor-animation.js';
import { RunningCat, RUNNING_CAT_DEFAULT_SCALE, RUNNING_CAT_GEOMETRY } from './RunningCat.js';
import { SCORE_COLORS } from './score-colors.js';

/** 播放线末端到小猫爪子的距离。 */
export const RUNNING_CAT_ANCHOR_GAP = 15;
/** 小猫在锚点下方占用的空间，用于给 SVG 底部留出画布。 */
export const RUNNING_CAT_BOTTOM_SPACE = Math.ceil(
  RUNNING_CAT_ANCHOR_GAP + (RUNNING_CAT_GEOMETRY.frameHeight - RUNNING_CAT_GEOMETRY.pawY) * RUNNING_CAT_DEFAULT_SCALE,
);

interface PlaybackCursorProps {
  readonly layout: ScoreLayout;
  readonly status: 'idle' | 'playing' | 'paused';
  readonly readPosition: () => PlaybackPosition | null;
  readonly onPosition: (position: TimeCursor) => void;
  readonly renderCursor?: (position: PlaybackPosition, layout: ScoreLayout) => React.ReactNode;
  readonly showDefaultCursor: boolean;
  readonly bottomOffset: number;
}

/** 独立动画层，逐帧更新不会触发整张谱面重新渲染。 */
export const PlaybackCursor: React.FC<PlaybackCursorProps> = ({
  layout, status, readPosition, onPosition, renderCursor, showDefaultCursor, bottomOffset,
}) => {
  const [frame, setFrame] = useState<{ cursor: TimeCursor; position: PlaybackPosition } | null>(null);
  useEffect(() => {
    const update = () => {
      const position = readPosition();
      const next = position ? resolveTimeCursor(layout, position.measureNumber, position.writtenBeat) : null;
      setFrame(position && next ? { cursor: next, position } : null);
      if (next) onPosition(next);
    };
    if (status === 'idle') { setFrame(null); return; }
    if (status === 'paused') { update(); return; }
    return startCursorAnimation({
      request: callback => requestAnimationFrame(callback),
      cancel: id => cancelAnimationFrame(id),
      isHidden: () => document.hidden,
      subscribe: callback => {
        document.addEventListener('visibilitychange', callback);
        return () => document.removeEventListener('visibilitychange', callback);
      },
    }, update);
  }, [layout, status, readPosition, onPosition]);
  if (!frame || status === 'idle') return null;
  const { cursor } = frame;
  const pawY = cursor.bottom + bottomOffset + RUNNING_CAT_ANCHOR_GAP;
  return <>
    {showDefaultCursor && <>
      <line className="score-time-cursor" x1={cursor.x} x2={cursor.x} y1={cursor.top} y2={pawY}
        stroke={SCORE_COLORS.outline} strokeWidth={2} pointerEvents="none" aria-hidden="true" />
      <RunningCat x={cursor.x} y={pawY} isPlaying={status === 'playing'} />
    </>}
    {renderCursor?.(frame.position, layout)}
  </>;
};
