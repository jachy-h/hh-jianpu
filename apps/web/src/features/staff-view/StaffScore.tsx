import { Button } from '../../components/ui/shadcn';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { PlaybackPosition, PlaybackStatus } from '@hh-jianpu/core';
import type { FollowMode } from '../../services/playbackPreferences';
import { createFollowResumeTimer, playbackScrollTop } from '@hh-jianpu/score-view';
import { drawStaff, loadStaffFonts } from './draw';
import type { StaffDrawing } from './draw';
import type { StaffModel } from './model';
import type { StaffLayoutMode } from './time-layout';
import StaffPlaybackCursor from './StaffPlaybackCursor';
import './staff-view.css';

const LONG_PRESS_MS = 480;
const LONG_PRESS_MOVE_PX = 8;

type ViewportProps = Pick<React.HTMLAttributes<HTMLDivElement>,
  'className' | 'role' | 'aria-label' | 'aria-keyshortcuts' | 'onClick' | 'onFocus' | 'onBlur' | 'onKeyDown'>
  & { 'data-playback-area'?: string };

interface StaffScoreProps {
  readonly model: StaffModel;
  readonly compare: boolean;
  readonly mode: StaffLayoutMode;
  /** 实验室兼容：单个高亮事件索引。 */
  readonly activeIndex?: number;
  /** 正式播放页：可同时高亮同一声部的多个延续事件。 */
  readonly activeIndices?: readonly number[];
  readonly status: PlaybackStatus;
  readonly readPosition: () => PlaybackPosition | null;
  readonly onReady: (ready: boolean) => void;
  readonly onError?: () => void;
  readonly errorMessage?: string;
  readonly loopSelection?: { startMeasure: number; endMeasure: number | null } | null;
  readonly onMeasureClick?: (measureNumber: number) => void;
  readonly onMeasureLongPress?: (measureNumber: number) => void;
  readonly followMode?: FollowMode;
  readonly followResumeDelayMs?: number;
  readonly edgeFade?: boolean;
  /** 每次 token 变化时定位到指定小节；用于切换谱式、排版或数字提示。 */
  readonly locate?: { readonly measure: number; readonly token: number } | null;
  readonly onVisibleMeasureChange?: (measureNumber: number) => void;
  readonly onActiveMeasureChange?: (measureNumber: number) => void;
  readonly viewportProps?: ViewportProps;
}

const StaffScore: React.FC<StaffScoreProps> = ({
  model, compare, mode, activeIndex = -1, activeIndices, status, readPosition,
  onReady, onError, errorMessage = '无法绘制这份曲谱。',
  loopSelection = null, onMeasureClick, onMeasureLongPress,
  followMode = 'smooth', followResumeDelayMs, edgeFade = false, locate = null,
  onVisibleMeasureChange, onActiveMeasureChange, viewportProps,
}) => {
  const hostRef = useRef<HTMLDivElement>(null);
  const [rendered, setRendered] = useState<{
    readonly drawing: StaffDrawing;
    readonly model: StaffModel;
    readonly compare: boolean;
    readonly mode: StaffLayoutMode;
  } | null>(null);
  const [failed, setFailed] = useState(false);
  const drawing = rendered?.drawing ?? null;
  const drawingMatchesProps = rendered !== null
    && rendered.model === model && rendered.compare === compare && rendered.mode === mode;
  const [followPlayback, setFollowPlayback] = useState(true);
  const onReadyRef = useRef(onReady);
  const onErrorRef = useRef(onError);
  const touchStart = useRef<{ x: number; y: number } | null>(null);
  const interactionHeld = useRef(false);
  const pressRef = useRef<{ timer: number; startX: number; startY: number; fired: boolean } | null>(null);
  const lastLocateToken = useRef<number | null>(null);
  const lastFollowMeasure = useRef<number | undefined>(undefined);
  const lastVisibleMeasure = useRef<number | undefined>(undefined);
  onReadyRef.current = onReady;
  onErrorRef.current = onError;

  const dropdownActive = Boolean(onMeasureClick || onMeasureLongPress);
  const autoFollow = followMode !== 'manual' && followPlayback;

  const activeList = useMemo(() => {
    if (activeIndices && activeIndices.length > 0) return activeIndices;
    return activeIndex >= 0 ? [activeIndex] : [];
  }, [activeIndices, activeIndex]);
  const activeKey = activeList.join(',');

  const activeMeasure = useMemo(() => {
    if (!drawing) return undefined;
    for (const index of activeList) {
      const measure = drawing.sourceMeasures.get(index);
      if (measure !== undefined) return measure;
    }
    return undefined;
  }, [activeList, drawing]);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    let disposed = false;
    let observer: ResizeObserver | undefined;
    let previousWidth = 0;
    const handleError = () => {
      if (disposed) return;
      host.replaceChildren();
      setRendered(null);
      onReadyRef.current(false);
      setFailed(true);
      onErrorRef.current?.();
    };
    void loadStaffFonts().then(() => {
      if (disposed) return;
      const render = () => {
        const width = Math.floor(host.clientWidth);
        if (width < 1 || width === previousWidth) return;
        previousWidth = width;
        try {
          setRendered({ drawing: drawStaff(host, model, width, compare, mode), model, compare, mode });
          setFailed(false);
          onReadyRef.current(true);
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
  }, [model, compare, mode]);

  useEffect(() => {
    if (followMode !== 'manual') setFollowPlayback(true);
  }, [followMode]);

  useEffect(() => {
    if (status === 'idle') setFollowPlayback(true);
  }, [status]);

  useEffect(() => {
    if (!followResumeDelayMs || !Number.isFinite(followResumeDelayMs) || followResumeDelayMs < 0) return;
    const idle = createFollowResumeTimer(followResumeDelayMs, () => setFollowPlayback(true));
    idle.hold(interactionHeld.current);
    idle.enable(status === 'playing' && followMode !== 'manual' && !followPlayback);
    const activity = () => idle.activity();
    const hold = () => { interactionHeld.current = true; idle.hold(true); };
    const release = () => { interactionHeld.current = false; idle.hold(false); };
    const activities = ['wheel', 'pointermove', 'touchmove', 'keydown', 'scroll'];
    const holds = ['pointerdown', 'touchstart'];
    const releases = ['pointerup', 'pointercancel', 'touchend', 'touchcancel', 'blur'];
    activities.forEach(name => window.addEventListener(name, activity, { capture: true, passive: true }));
    holds.forEach(name => window.addEventListener(name, hold, { capture: true, passive: true }));
    releases.forEach(name => window.addEventListener(name, release, { capture: true, passive: true }));
    return () => {
      idle.dispose();
      activities.forEach(name => window.removeEventListener(name, activity, true));
      holds.forEach(name => window.removeEventListener(name, hold, true));
      releases.forEach(name => window.removeEventListener(name, release, true));
    };
  }, [status, followMode, followPlayback, followResumeDelayMs]);

  // 高亮当前音符（与简谱 shared score-view 使用同一组播放事件索引）。
  useEffect(() => {
    if (!drawing || !activeKey) return;
    const nodes = new Set<SVGElement>();
    for (const index of activeList) {
      for (const node of drawing.sourceTargets.get(index) ?? []) nodes.add(node);
    }
    for (const node of nodes) node.classList.add('staff-active');
    return () => {
      for (const node of nodes) node.classList.remove('staff-active');
    };
  }, [drawing, activeList, activeKey]);

  useEffect(() => {
    if (activeMeasure !== undefined) onActiveMeasureChange?.(activeMeasure);
  }, [activeMeasure, onActiveMeasureChange]);

  // 循环选段高亮。
  useEffect(() => {
    if (!drawing) return;
    for (const [number, target] of drawing.measureTargets) {
      const selected = Boolean(loopSelection && number >= loopSelection.startMeasure
        && number <= (loopSelection.endMeasure ?? loopSelection.startMeasure));
      target.element.classList.toggle('staff-loop-selected', selected);
      if (dropdownActive) target.element.setAttribute('aria-pressed', String(selected));
    }
  }, [drawing, loopSelection, dropdownActive]);

  // 小节交互：滚动点选循环、移动端长按设置循环起点。
  useEffect(() => {
    if (!drawing) return;
    for (const [number, target] of drawing.measureTargets) {
      const element = target.element;
      element.style.pointerEvents = dropdownActive ? 'all' : 'none';
      if (dropdownActive) {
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
  }, [drawing, dropdownActive, onMeasureClick, onMeasureLongPress]);

  useEffect(() => () => {
    const press = pressRef.current;
    if (press) window.clearTimeout(press.timer);
  }, []);

  // 切换谱式、排版或数字提示后的精确小节定位。
  useEffect(() => {
    if (!drawing || !locate || !drawingMatchesProps || lastLocateToken.current === locate.token) return;
    const target = drawing.measureTargets.get(locate.measure);
    const host = hostRef.current;
    if (!target || !host) return;
    lastLocateToken.current = locate.token;
    const top = playbackScrollTop(target.system.offsetTop, host.clientHeight, host.scrollHeight);
    const left = mode === 'time'
      ? Math.max(0, target.noteX - Math.min(host.clientWidth * 0.2, 90)) : 0;
    lastFollowMeasure.current = undefined;
    lastVisibleMeasure.current = locate.measure;
    if (typeof host.scrollTo === 'function') host.scrollTo({ top, left, behavior: 'auto' });
    else { host.scrollTop = top; host.scrollLeft = left; }
  }, [drawing, locate, mode, drawingMatchesProps]);

  useEffect(() => {
    lastFollowMeasure.current = undefined;
  }, [drawing]);

  // 自然排版：跟随当前小节所在行，支持平滑跟随与整行翻页。
  useEffect(() => {
    const host = hostRef.current;
    if (!drawing || !host) return;
    if (!autoFollow) {
      lastFollowMeasure.current = undefined;
      return;
    }
    if (status === 'idle' || activeMeasure === undefined) return;
    if (mode === 'time') return;
    const target = drawing.measureTargets.get(activeMeasure);
    if (!target) return;
    const previous = lastFollowMeasure.current;
    lastFollowMeasure.current = activeMeasure;
    const previousRow = previous === undefined ? undefined : drawing.measureTargets.get(previous)?.row;
    if (previous !== undefined && previousRow === target.row) return;
    const top = playbackScrollTop(target.system.offsetTop, host.clientHeight, host.scrollHeight);
    if (Math.abs(host.scrollTop - top) < 1) return;
    const jump = previous !== undefined && (activeMeasure < previous || activeMeasure > previous + 1);
    const reducedMotion = typeof window.matchMedia === 'function'
      && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const behavior = followMode === 'line' || jump || reducedMotion || status === 'paused' ? 'auto' : 'smooth';
    if (typeof host.scrollTo === 'function') host.scrollTo({ top, behavior });
    else host.scrollTop = top;
  }, [drawing, activeMeasure, status, autoFollow, followMode, mode]);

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

  const reportVisibleMeasure = useCallback(() => {
    const host = hostRef.current;
    if (!drawing || !host || !onVisibleMeasureChange) return;
    const threshold = host.scrollTop + 20;
    const row = drawing.systems.find(item => item.element.offsetTop + item.element.offsetHeight > threshold)
      ?? drawing.systems[drawing.systems.length - 1];
    const measure = row?.measureNumbers[0];
    if (measure !== undefined && measure !== lastVisibleMeasure.current) {
      lastVisibleMeasure.current = measure;
      onVisibleMeasureChange(measure);
    }
  }, [drawing, onVisibleMeasureChange]);

  const hostClassName = `staff-systems ${viewportProps?.className ?? ''}`.trim();
  const role = viewportProps?.role ?? (dropdownActive ? 'group' : 'img');

  return (
    <div className={`staff-frame${edgeFade ? ' staff-frame--fades' : ''}`}>
      {status !== 'idle' && followMode !== 'manual' && !followPlayback && (
        <Button variant="unstyled" size={null} type="button" onClick={() => setFollowPlayback(true)} className="staff-follow">
          恢复播放跟随
        </Button>
      )}
      <div
        ref={hostRef}
        className={hostClassName}
        role={role}
        aria-label={viewportProps?.['aria-label'] ?? '曲谱的五线谱视图'}
        aria-keyshortcuts={viewportProps?.['aria-keyshortcuts']}
        data-playback-area={viewportProps?.['data-playback-area']}
        tabIndex={0}
        onFocus={viewportProps?.onFocus}
        onBlur={viewportProps?.onBlur}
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
          if (measure !== undefined && onMeasureClick) onMeasureClick(measure);
          viewportProps?.onClick?.(event);
        }}
        onKeyDown={(event) => {
          const measure = measureFromTarget(event.target);
          if (measure !== undefined && (event.key === 'Enter' || event.key === ' ') && (onMeasureClick || onMeasureLongPress)) {
            event.preventDefault();
            if (onMeasureClick) onMeasureClick(measure);
            else onMeasureLongPress?.(measure);
            return;
          }
          if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'PageUp', 'PageDown', 'Home', 'End', ' '].includes(event.key)) {
            setFollowPlayback(false);
          }
          viewportProps?.onKeyDown?.(event);
        }}
        onWheel={() => { setFollowPlayback(false); }}
        onTouchStart={(event) => {
          const touch = event.touches[0];
          touchStart.current = touch ? { x: touch.clientX, y: touch.clientY } : null;
        }}
        onTouchMove={(event) => {
          const touch = event.touches[0];
          const start = touchStart.current;
          if (touch && start && Math.hypot(touch.clientX - start.x, touch.clientY - start.y) > 8) {
            setFollowPlayback(false);
            touchStart.current = null;
          }
        }}
        onTouchEnd={() => { touchStart.current = null; }}
        onTouchCancel={() => { touchStart.current = null; }}
        onScroll={reportVisibleMeasure}
      />
      {failed && <p className="staff-message" role="alert">{errorMessage}</p>}
      {mode === 'time' && status !== 'idle' && drawing && hostRef.current && (
        <StaffPlaybackCursor
          host={hostRef.current}
          drawing={drawing}
          status={status}
          readPosition={readPosition}
          follow={autoFollow}
          followMode={followMode}
        />
      )}
    </div>
  );
};

export default StaffScore;
