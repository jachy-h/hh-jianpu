import React, { useEffect, useRef, useState } from 'react';
import type { PlaybackPosition, PlaybackStatus } from '@hh-jianpu/core';
import { STAFF_LAB_COPY } from './config';
import { drawStaff, loadStaffFonts } from './draw';
import type { StaffDrawing } from './draw';
import type { StaffModel } from './model';
import type { StaffLayoutMode } from './time-layout';
import StaffPlaybackCursor from './StaffPlaybackCursor';

interface StaffScoreProps {
  readonly model: StaffModel;
  readonly compare: boolean;
  readonly mode: StaffLayoutMode;
  readonly activeIndex: number;
  readonly status: PlaybackStatus;
  readonly readPosition: () => PlaybackPosition | null;
  readonly onReady: (ready: boolean) => void;
}

const StaffScore: React.FC<StaffScoreProps> = ({ model, compare, mode, activeIndex, status, readPosition, onReady }) => {
  const hostRef = useRef<HTMLDivElement>(null);
  const [drawing, setDrawing] = useState<StaffDrawing | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    let disposed = false;
    let observer: ResizeObserver | undefined;
    let previousWidth = 0;
    const handleError = () => {
      if (disposed) return;
      host.replaceChildren();
      setDrawing(null);
      onReady(false);
      setFailed(true);
    };
    void loadStaffFonts().then(() => {
      if (disposed) return;
      const render = () => {
        const width = Math.floor(host.clientWidth);
        if (width < 1 || width === previousWidth) return;
        previousWidth = width;
        try {
          setDrawing(drawStaff(host, model, width, compare, mode));
          setFailed(false);
          onReady(true);
        } catch {
          handleError();
        }
      };
      render();
      observer = new ResizeObserver(render);
      observer.observe(host);
    }).catch(handleError);
    return () => {
      disposed = true;
      observer?.disconnect();
    };
  }, [model, compare, mode, onReady]);

  useEffect(() => {
    const nodes = drawing?.sourceTargets.get(activeIndex) ?? [];
    for (const node of nodes) node.classList.add('staff-active');
    const current = nodes[0];
    if (current && mode === 'natural') current.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    return () => {
      for (const node of nodes) node.classList.remove('staff-active');
    };
  }, [activeIndex, drawing, mode]);

  return (
    <>
      <div className="staff-systems" ref={hostRef} role="img" aria-label="曲谱的五线谱视图" />
      {mode === 'time' && status !== 'idle' && drawing && hostRef.current && (
        <StaffPlaybackCursor host={hostRef.current} drawing={drawing} status={status} readPosition={readPosition} />
      )}
      {failed && <p className="staff-message" role="alert">{STAFF_LAB_COPY.drawingError}</p>}
    </>
  );
};

export default StaffScore;
