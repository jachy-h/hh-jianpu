import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import type { PlaybackPosition, PlaybackStatus } from '@hh-jianpu/core';
import { RunningCat, RUNNING_CAT_ANCHOR_GAP, startCursorAnimation } from '@hh-jianpu/score-view';
import type { StaffCursorRow, StaffDrawing } from './draw';
import { resolveStaffTimeCursor } from './time-layout';

interface StaffPlaybackCursorProps {
  readonly host: HTMLDivElement;
  readonly drawing: StaffDrawing;
  readonly status: PlaybackStatus;
  readonly readPosition: () => PlaybackPosition | null;
}

function keepCursorVisible(host: HTMLDivElement, row: HTMLDivElement, x: number): void {
  const top = row.offsetTop;
  const bottom = top + row.offsetHeight;
  if (top < host.scrollTop) host.scrollTop = top;
  else if (bottom > host.scrollTop + host.clientHeight) {
    host.scrollTop = Math.min(top, bottom - host.clientHeight);
  }
  if (x - 50 < host.scrollLeft) host.scrollLeft = x - 50;
  else if (x + 24 > host.scrollLeft + host.clientWidth) host.scrollLeft = x + 24 - host.clientWidth;
}

/** 独立动画层，谱面绘制只在排版数据变化时执行。 */
const StaffPlaybackCursor: React.FC<StaffPlaybackCursorProps> = ({ host, drawing, status, readPosition }) => {
  const [cursor, setCursor] = useState<{ readonly row: StaffCursorRow; readonly x: number } | null>(null);

  useEffect(() => {
    const update = () => {
      const position = readPosition();
      const point = position && resolveStaffTimeCursor(drawing.timeMeasures, position);
      const row = point && drawing.cursorRows[point.row];
      if (!point || !row) {
        setCursor(null);
        return;
      }
      keepCursorVisible(host, row.system, point.x);
      setCursor({ row, x: point.x });
    };
    if (status === 'paused') {
      update();
      return;
    }
    if (status !== 'playing') return;
    return startCursorAnimation({
      request: callback => requestAnimationFrame(callback),
      cancel: id => cancelAnimationFrame(id),
      isHidden: () => document.hidden,
      subscribe: callback => {
        document.addEventListener('visibilitychange', callback);
        return () => document.removeEventListener('visibilitychange', callback);
      },
    }, update);
  }, [drawing, host, readPosition, status]);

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
