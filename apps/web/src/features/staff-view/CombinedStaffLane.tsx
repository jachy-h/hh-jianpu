import React, { useCallback, useEffect, useRef, useState } from 'react';
import type { ScoreLayout } from '@hh-jianpu/core';
import { drawCombinedStaff, loadStaffFonts } from './draw';
import type { CombinedStaffDrawing } from './draw';
import { combinedStaffRegions } from './combined-layout';
import type { StaffModel } from './model';
import './staff-view.css';

const LONG_PRESS_MS = 480;
const LONG_PRESS_MOVE_PX = 8;

interface CombinedStaffLaneProps {
  readonly model: StaffModel;
  readonly layout: ScoreLayout;
  readonly scoreOffset: number;
  readonly activeIndices: readonly number[];
  readonly loopSelection: { startMeasure: number; endMeasure: number | null } | null;
  readonly onMeasureClick?: (measureNumber: number) => void;
  readonly onMeasureLongPress?: (measureNumber: number) => void;
  readonly onReady: (ready: boolean) => void;
  readonly onError?: () => void;
  readonly compare?: boolean;
}

/** 叠加在 ScoreView 上的五线谱行；坐标完全来自共享简谱时值布局。 */
const CombinedStaffLane: React.FC<CombinedStaffLaneProps> = ({
  model, layout, scoreOffset, activeIndices, loopSelection,
  onMeasureClick, onMeasureLongPress, onReady, onError, compare = false,
}) => {
  const hostRef = useRef<HTMLDivElement>(null);
  const [rendered, setRendered] = useState<{
    readonly drawing: CombinedStaffDrawing;
    readonly layout: ScoreLayout;
    readonly model: StaffModel;
  } | null>(null);
  const onReadyRef = useRef(onReady);
  const onErrorRef = useRef(onError);
  const pressRef = useRef<{ timer: number; startX: number; startY: number; fired: boolean } | null>(null);
  onReadyRef.current = onReady;
  onErrorRef.current = onError;
  const activeKey = activeIndices.join(',');
  const interactive = Boolean(onMeasureClick || onMeasureLongPress);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    let disposed = false;
    const regions = combinedStaffRegions(layout, model, compare);
    void loadStaffFonts().then(() => {
      if (disposed) return;
      try {
        const drawing = drawCombinedStaff(host, model, layout, regions, scoreOffset, compare);
        setRendered({ drawing, layout, model });
        onReadyRef.current(true);
      } catch {
        host.replaceChildren();
        setRendered(null);
        onReadyRef.current(false);
        onErrorRef.current?.();
      }
    }).catch(() => {
      if (disposed) return;
      host.replaceChildren();
      setRendered(null);
      onReadyRef.current(false);
      onErrorRef.current?.();
    });
    return () => { disposed = true; };
  }, [model, layout, scoreOffset, compare]);

  const drawing = rendered && rendered.layout === layout && rendered.model === model
    ? rendered.drawing : null;

  useEffect(() => {
    if (!drawing || !activeKey) return;
    const nodes = new Set<SVGElement>();
    for (const index of activeIndices) {
      for (const node of drawing.sourceTargets.get(index) ?? []) nodes.add(node);
    }
    for (const node of nodes) node.classList.add('staff-active');
    return () => {
      for (const node of nodes) node.classList.remove('staff-active');
    };
  }, [drawing, activeIndices, activeKey]);

  useEffect(() => {
    if (!drawing) return;
    for (const [number, element] of drawing.measureElements) {
      const selected = Boolean(loopSelection && number >= loopSelection.startMeasure
        && number <= (loopSelection.endMeasure ?? loopSelection.startMeasure));
      element.classList.toggle('staff-loop-selected', selected);
      if (interactive) element.setAttribute('aria-pressed', String(selected));
    }
  }, [drawing, loopSelection, interactive]);

  useEffect(() => {
    if (!drawing) return;
    for (const [number, element] of drawing.measureElements) {
      element.style.pointerEvents = interactive ? 'all' : 'none';
      if (interactive) {
        element.setAttribute('role', 'button');
        element.setAttribute('tabindex', '0');
        element.setAttribute('aria-label', onMeasureLongPress
          ? onMeasureClick
            ? `第 ${number} 小节：点击设置循环终点，长按重新设起点`
            : `长按第 ${number} 小节设置循环起点`
          : `选择第 ${number} 小节`);
      } else {
        element.removeAttribute('role');
        element.removeAttribute('tabindex');
        element.removeAttribute('aria-label');
        element.removeAttribute('aria-pressed');
      }
    }
  }, [drawing, interactive, onMeasureClick, onMeasureLongPress]);

  useEffect(() => () => {
    const press = pressRef.current;
    if (press) window.clearTimeout(press.timer);
  }, []);

  const measureFromTarget = (target: EventTarget | null): number | undefined => {
    if (!(target instanceof Element)) return undefined;
    const element = target.closest('[data-measure-number]');
    const value = element?.getAttribute('data-measure-number');
    return value ? Number(value) : undefined;
  };

  const clearLongPress = useCallback(() => {
    const press = pressRef.current;
    if (!press) return;
    window.clearTimeout(press.timer);
    if (!press.fired) pressRef.current = null;
  }, []);

  const handlePointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
    if (!onMeasureLongPress || event.button !== 0) return;
    const measure = measureFromTarget(event.target);
    if (measure === undefined) return;
    clearLongPress();
    const timer = window.setTimeout(() => {
      const press = pressRef.current;
      if (!press) return;
      press.fired = true;
      onMeasureLongPress(measure);
    }, LONG_PRESS_MS);
    pressRef.current = { timer, startX: event.clientX, startY: event.clientY, fired: false };
  };

  const handlePointerMove = (event: React.PointerEvent<HTMLDivElement>) => {
    const press = pressRef.current;
    if (!press) return;
    if (Math.hypot(event.clientX - press.startX, event.clientY - press.startY) > LONG_PRESS_MOVE_PX) clearLongPress();
  };

  const handlePointerUp = () => {
    const press = pressRef.current;
    if (!press) return;
    window.clearTimeout(press.timer);
    if (!press.fired) pressRef.current = null;
  };

  return (
    <div
      ref={hostRef}
      className="combined-staff-lanes"
      onPointerDown={(event) => {
        if (onMeasureLongPress) handlePointerDown(event);
        else clearLongPress();
      }}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={clearLongPress}
      onPointerLeave={clearLongPress}
      onContextMenu={(event) => { if (onMeasureLongPress) event.preventDefault(); }}
      onClick={(event) => {
        const press = pressRef.current;
        if (press?.fired) {
          pressRef.current = null;
          event.preventDefault();
          event.stopPropagation();
          return;
        }
        pressRef.current = null;
        const measure = measureFromTarget(event.target);
        if (measure !== undefined && onMeasureClick) {
          event.stopPropagation();
          onMeasureClick(measure);
        }
      }}
      onKeyDown={(event) => {
        const measure = measureFromTarget(event.target);
        if (measure === undefined || (event.key !== 'Enter' && event.key !== ' ')) return;
        if (!onMeasureClick && !onMeasureLongPress) return;
        event.preventDefault();
        if (onMeasureClick) onMeasureClick(measure);
        else onMeasureLongPress?.(measure);
      }}
    />
  );
};

export default CombinedStaffLane;
