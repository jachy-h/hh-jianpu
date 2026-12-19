import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { PlaybackPosition, PlaybackStatus } from '@hh-jianpu/core';
import {
  RunningCat, RUNNING_CAT_ANCHOR_GAP, playbackScrollTop, smoothScrollStep, startCursorAnimation,
} from '@hh-jianpu/score-view';
import type { StaffCursorRow, StaffDrawing } from './draw';
import type { StaffLayoutMode } from './time-layout';
import { resolveStaffTimeCursor } from './time-layout';

interface StaffPlaybackCursorProps {
  readonly host: HTMLDivElement;
  readonly drawing: StaffDrawing;
  readonly status: PlaybackStatus;
  readonly readPosition: () => PlaybackPosition | null;
  readonly follow: boolean;
  readonly followMode: StaffLayoutMode | 'smooth' | 'line' | 'manual';
}

/** 跟随光标移动视口；换行时把新行放到视口上方三分之一处。 */
function scrollToCursor(
  host: HTMLDivElement,
  row: StaffCursorRow,
  x: number,
  followMode: StaffPlaybackCursorProps['followMode'],
  status: PlaybackStatus,
  state: { row: number | null; verticalUntil: number },
): void {
  const rowChanged = state.row !== row.row;
  state.row = row.row;
  if (rowChanged) {
    const targetTop = playbackScrollTop(row.system.offsetTop, host.clientHeight, host.scrollHeight);
    const reducedMotion = typeof window.matchMedia === 'function'
      && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const behavior = followMode === 'line' || status === 'paused' || reducedMotion ? 'auto' : 'smooth';
    if (typeof host.scrollTo === 'function') {
      host.scrollTo({ top: targetTop, left: host.scrollLeft, behavior });
      state.verticalUntil = behavior === 'smooth' ? performance.now() + 800 : 0;
    } else {
      host.scrollTop = targetTop;
      state.verticalUntil = 0;
    }
  }
  if (state.verticalUntil && performance.now() < state.verticalUntil) return;
  const padding = Math.min(host.clientWidth * 0.2, 90);
  const maxLeft = Math.max(0, host.scrollWidth - host.clientWidth);
  let left = host.scrollLeft;
  if (x < host.scrollLeft + padding) left = Math.max(0, Math.min(maxLeft, x - host.clientWidth * 0.35));
  else if (x > host.scrollLeft + host.clientWidth - padding) {
    left = Math.max(0, Math.min(maxLeft, x - host.clientWidth * 0.65));
  }
  const nextLeft = followMode === 'line' || status === 'paused'
    ? left : smoothScrollStep(host.scrollLeft, left);
  if (nextLeft !== host.scrollLeft) host.scrollLeft = nextLeft;
}

/** 独立动画层，谱面绘制只在排版数据变化时执行。 */
const StaffPlaybackCursor: React.FC<StaffPlaybackCursorProps> = ({
  host, drawing, status, readPosition, follow, followMode,
}) => {
  const [cursor, setCursor] = useState<{ readonly row: StaffCursorRow; readonly x: number } | null>(null);
  const followRef = useRef(follow);
  const modeRef = useRef(followMode);
  const scrollState = useRef<{ row: number | null; verticalUntil: number }>({ row: null, verticalUntil: 0 });
  followRef.current = follow;
  modeRef.current = followMode;

  useEffect(() => {
    if (follow) scrollState.current = { row: null, verticalUntil: 0 };
  }, [follow]);

  useEffect(() => {
    const update = () => {
      const position = readPosition();
      const point = position && resolveStaffTimeCursor(drawing.timeMeasures, position);
      const row = point && drawing.cursorRows[point.row];
      if (!point || !row) {
        setCursor(null);
        return;
      }
      if (followRef.current) {
        scrollToCursor(host, row, point.x, modeRef.current, status, scrollState.current);
      }
      setCursor({ row, x: point.x });
    };
    if (status === 'paused') {
      update();
      return;
    }
    if (status !== 'playing') {
      scrollState.current = { row: null, verticalUntil: 0 };
      return;
    }
    return startCursorAnimation({
      request: callback => requestAnimationFrame(callback),
      cancel: id => cancelAnimationFrame(id),
      isHidden: () => document.hidden,
      subscribe: callback => {
        document.addEventListener('visibilitychange', callback);
        return () => document.removeEventListener('visibilitychange', callback);
      },
    }, update);
  }, [drawing, host, readPosition, status, follow, followMode]);

  if (!cursor || status === 'idle' || !drawing.cursorRows.includes(cursor.row)) return null;
  const { x, row } = cursor;
  const pawY = row.bottom + RUNNING_CAT_ANCHOR_GAP;
  return createPortal(
    <g className="staff-playback-cursor" pointerEvents="none" aria-hidden="true">
      <line x1={x} x2={x} y1={row.top} y2={pawY} />
      <RunningCat x={x} y={pawY} isPlaying={status === 'playing'} />
    </g>,
    row.mount,
  );
};

export default StaffPlaybackCursor;
