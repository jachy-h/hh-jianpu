import './style.css';
import React, { useMemo, useEffect, useState, useRef, useCallback } from 'react';
import { createLayout, createNoteMetrics, getMeasureTimeSignatures, getScoreVoices } from '@hh-jianpu/core';
import type { LayoutConfig, Score, ScoreLayout, PlaybackPosition, TimeCursor } from '@hh-jianpu/core';
import { PlaybackCursor, RUNNING_CAT_BOTTOM_SPACE } from './PlaybackCursor.js';
import { NaturalNoteProgress } from './NaturalNoteProgress.js';
import { spaceNaturalNoteProgressLayout } from './natural-note-progress.js';
import { CountInIndicator } from './CountInIndicator.js';
import { countInIndicatorPlacement } from './count-in-placement.js';
import { createSlurSegments, createTieSegments } from './slur-segments.js';
import { createIntroSegments } from './intro-segments.js';
import MeasureView from './MeasureView.js';
import { currentMeasureHighlightHeight } from './measure-highlight.js';
import { isPlaybackJump, playbackScrollTop, shouldRepositionCursor, smoothScrollStep } from './playback-scroll.js';
import { createFollowResumeTimer } from './follow-resume.js';
import { PitchOverlay, type PitchOverlaySource } from './pitch-overlay.js';
import { SCORE_COLORS } from './score-colors.js';

export interface ScoreViewProps {
  /** 编辑器选区（UTF-16），与播放高亮独立。 */
  selectedSourceRange?: { from: number; to: number } | null;
  /** 点击音符或小节时返回原文范围，支持键盘确认。 */
  onSourceRangeSelect?: (range: { from: number; to: number }) => void;
  /** 点击谱面空白处时清除选区。 */
  onClearSourceRange?: () => void;
  /** 手动滚动时报告视口顶部谱行的首小节。 */
  onScrollMeasure?: (number: number, voiceId?: 'upper' | 'lower') => void;
  /** 任意滚动（含自动跟谱）后报告视口顶部谱行的首小节，用于切换谱式时保留浏览位置。 */
  onVisibleMeasureChange?: (number: number) => void;
  /** 播放定位到新小节时报告小节编号。 */
  onPlaybackMeasureChange?: (number: number) => void;
  score: Score;
  currentNoteIndex: number;
  activeNoteIndices?: number[];
  width?: number;
  measuresPerLine?: number;
  respectSourceLineBreaks?: boolean;
  layoutMode?: 'natural' | 'aligned' | 'time';
  /** 紧凑播放视图：省略重复标题和扩展说明，只保留调号与拍号。 */
  compactHeader?: boolean;
  /** 只保留播放游标与预备拍，隐藏简谱本身；用于对齐显示五线谱行的宿主。 */
  hideNotation?: boolean;
  /** 显式播放状态，区分暂停时仍保留的音符高亮。 */
  isPlaying?: boolean;
  /** 预备拍总拍数；与 countInRemaining 同时提供时在第一个音符左侧显示倒计时动画。 */
  countInTotal?: number;
  /** 预备拍当前剩余拍数；0 或省略表示未在预备拍。 */
  countInRemaining?: number;
  playbackStatus?: 'idle' | 'playing' | 'paused';
  readPlaybackPosition?: () => PlaybackPosition | null;
  /** 在自然排版当前音符与下一音符下方显示进度条（正式播放页使用）。 */
  showNoteProgress?: boolean;
  /** 附加时值播放标记，复用内置游标读取的位置和跟谱滚动。 */
  renderTimeCursor?: (position: PlaybackPosition, layout: ScoreLayout) => React.ReactNode;
  /** 显示推线的跑动猫，可与附加播放标记同时显示。 */
  showDefaultTimeCursor?: boolean;
  /** 附加谱行位于谱面下方时，小猫和播放线向下延伸的距离。 */
  timeCursorBottomOffset?: number;
  /** 手动浏览后闲置多久恢复跟随；省略或 0 表示不自动恢复。 */
  followResumeDelayMs?: number;
  /** 跟谱方式：平滑跟随、整行翻页或纯手动浏览。 */
  followMode?: 'smooth' | 'line' | 'manual';
  /** 演奏态上下边缘渐隐，提示还有内容。 */
  edgeFade?: boolean;
  /** 演奏态强化当前行聚焦并显示左侧播放线。 */
  focusCurrentLine?: boolean;
  /** 长按小节：用于直接开启循环并设置起点。 */
  onMeasureLongPress?: (measureNumber: number, voiceId?: 'upper' | 'lower') => void;
  noteFontSize?: number;
  /** 将拍号和声部名称上移，给贴近数字的唱名让出位置。 */
  noteLabelLift?: number;
  onNoteClick?: (index: number) => void;
  onMeasureClick?: (measureNumber: number, voiceId?: 'upper' | 'lower') => void;
  loopSelection?: { startMeasure: number; endMeasure: number | null } | null;
  /** 滚动到指定小节编号（从 1 开始） */
  scrollToMeasure?: number;
  /** 谱面设置切换后重新定位，手动跟谱下播放中也能保留当前浏览小节。 */
  layoutAnchor?: { readonly measure: number; readonly token: number } | null;
  /** 录音音高叠加层；双声部曲谱暂不渲染。 */
  pitchOverlay?: PitchOverlaySource | null;
  /** 谱面宿主可覆盖当前排版的显示参数。 */
  layoutConfig?: Partial<LayoutConfig>;
  /** 布局计算完成后回传实际使用的布局，供宿主复用同一份坐标与音符顺序。 */
  onLayoutChange?: (layout: ScoreLayout) => void;
  /** 可选的外部布局变换：在共享布局上增加附加谱行空间（如五线谱+简谱对齐）。 */
  layoutTransform?: (layout: ScoreLayout) => ScoreLayout;
  /** 播放游标下方的 SVG 标注，共用简谱的坐标和居中偏移。 */
  notationOverlay?: (layout: ScoreLayout) => React.ReactNode;
  /** 可选叠加层：与曲谱 SVG 共用滚动坐标，用于绘制对齐的附加谱行。 */
  systemOverlay?: (context: {
    readonly layout: ScoreLayout;
    readonly width: number;
    readonly height: number;
    readonly scoreOffset: number;
  }) => React.ReactNode;
  /** 供宿主页接入曲谱滚动区自身的焦点与键盘操作。 */
  viewportProps?: Pick<React.HTMLAttributes<HTMLDivElement>,
    'className' | 'role' | 'aria-label' | 'aria-keyshortcuts' | 'onClick' | 'onFocus' | 'onBlur' | 'onKeyDown'>
    & { 'data-playback-area'?: string };
}

const ScoreView: React.FC<ScoreViewProps> = ({
  score,
  selectedSourceRange,
  onSourceRangeSelect,
  onClearSourceRange,
  onScrollMeasure,
  onVisibleMeasureChange,
  onPlaybackMeasureChange,
  currentNoteIndex,
  activeNoteIndices,
  width,
  measuresPerLine,
  respectSourceLineBreaks,
  layoutMode,
  onLayoutChange,
  compactHeader = false,
  hideNotation = false,
  isPlaying = false,
  countInTotal = 0,
  countInRemaining = 0,
  playbackStatus = 'idle',
  readPlaybackPosition,
  showNoteProgress = false,
  renderTimeCursor,
  showDefaultTimeCursor = true,
  timeCursorBottomOffset = 0,
  followResumeDelayMs,
  followMode = 'smooth',
  edgeFade = false,
  focusCurrentLine = false,
  onMeasureLongPress,
  noteFontSize = 18,
  noteLabelLift,
  onNoteClick,
  onMeasureClick,
  loopSelection,
  scrollToMeasure,
  layoutAnchor,
  pitchOverlay = null,
  layoutConfig,
  layoutTransform,
  notationOverlay,
  systemOverlay,
  viewportProps,
}) => {
  // 响应式：根据预览容器宽度自动调整
  const [containerWidth, setContainerWidth] = useState(width || 800);
  const [followPlayback, setFollowPlayback] = useState(true);
  const autoFollow = followMode !== 'manual' && followPlayback;
  // 容器引用，用于滚动
  const containerRef = useRef<HTMLDivElement>(null);
  const [viewportHeight, setViewportHeight] = useState(0);
  const userScroll = useRef(false);
  const lastVisibleMeasure = useRef<number>();
  const lastViewportMeasure = useRef<number>();
  const touchStart = useRef<{ x: number; y: number } | null>(null);
  const interactionHeld = useRef(false);
  const previousScroll = useRef<{ layout: ReturnType<typeof createLayout>; line: number; measure: number; height: number } | null>(null);
  const wasCountIn = useRef(false);

  useEffect(() => {
    if (followMode !== 'manual') setFollowPlayback(true);
  }, [followMode]);

  useEffect(() => {
    if (!followResumeDelayMs || !Number.isFinite(followResumeDelayMs) || followResumeDelayMs < 0) return;
    const idle = createFollowResumeTimer(followResumeDelayMs, () => setFollowPlayback(true));
    idle.hold(interactionHeld.current);
    idle.enable(isPlaying && followMode !== 'manual' && !followPlayback);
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
  }, [isPlaying, followMode, followPlayback, followResumeDelayMs]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    const updateHeight = () => setViewportHeight(container.clientHeight);
    updateHeight();
    window.addEventListener('resize', updateHeight);
    const observer = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(updateHeight) : null;
    observer?.observe(container);
    return () => { observer?.disconnect(); window.removeEventListener('resize', updateHeight); };
  }, []);

  useEffect(() => {
    if (width !== undefined) return;
    const container = containerRef.current;
    if (!container) return;
    const updateDimensions = () => {
      const availableWidth = container.clientWidth;
      setContainerWidth(Math.max(160, availableWidth - 16));
    };
    updateDimensions();
    if (typeof ResizeObserver !== 'undefined') {
      const observer = new ResizeObserver(updateDimensions);
      observer.observe(container);
      return () => observer.disconnect();
    }
    window.addEventListener('resize', updateDimensions);
    return () => window.removeEventListener('resize', updateDimensions);
  }, [width]);

  const finalWidth = width || containerWidth;

  const baseLayout = useMemo(
    () => createLayout(score, {
      width: finalWidth,
      measuresPerLine,
      respectSourceLineBreaks,
      layoutMode,
      noteFontSize,
      ...(compactHeader ? { marginTop: 48 } : {}),
      ...layoutConfig,
    }),
    [score, finalWidth, measuresPerLine, respectSourceLineBreaks, layoutMode, noteFontSize, compactHeader, layoutConfig]
  );
  const transformedLayout = useMemo(
    () => layoutTransform ? layoutTransform(baseLayout) : baseLayout,
    [baseLayout, layoutTransform]
  );
  const layout = useMemo(
    () => showNoteProgress && layoutMode === 'natural'
      ? spaceNaturalNoteProgressLayout(transformedLayout, noteFontSize)
      : transformedLayout,
    [transformedLayout, showNoteProgress, layoutMode, noteFontSize]
  );

  useEffect(() => {
    onLayoutChange?.(layout);
  }, [layout, onLayoutChange]);

  const firstNote = useMemo(
    () => layout.allNotes.find(position => (!loopSelection?.endMeasure || position.measureNumber === loopSelection.startMeasure) && (position.note.type === 'note' || position.note.type === 'rest')) ?? layout.allNotes[0],
    [layout, loopSelection]
  );
  const countInActive = countInRemaining > 0 && countInTotal > 0 && Boolean(firstNote);

  // 时值模式在最后一行下方还有播放小猫，SVG 需要额外的底部画布，否则会被裁掉。
  const lastLine = layout.lines[layout.lines.length - 1];
  const canvasHeight = layoutMode === 'time' && readPlaybackPosition && showDefaultTimeCursor
    ? Math.max(layout.height, (lastLine ? lastLine.y + lastLine.height : 0) + timeCursorBottomOffset) + RUNNING_CAT_BOTTOM_SPACE
    : layout.height;

  // 以最长谱行为基准整体居中，保留各行共同的左起点。
  const scoreOffset = useMemo(() => {
    const measures = layout.lines.flatMap(line => [...line.measures, ...(line.secondaryMeasures ?? [])]);
    if (!measures.length) return 0;
    const left = Math.min(...measures.map(measure => measure.x));
    const right = Math.max(...measures.map(measure => measure.x + measure.width));
    return Math.max(0, (layout.width - (right - left)) / 2 - left);
  }, [layout]);

  const activeIndices = activeNoteIndices ?? (currentNoteIndex < 0 ? [] : [currentNoteIndex]);
  const showMergedNoteProgress = showNoteProgress && layoutMode === 'natural' && !hideNotation && Boolean(readPlaybackPosition);
  const voiceIndex = (voiceId?: 'upper' | 'lower'): number => score.secondaryVoice
    ? activeIndices.find(index => layout.allNotes[index]?.voiceId === voiceId) ?? -1 : currentNoteIndex;
  const voices = getScoreVoices(score);
  const timeSignatures = useMemo(() => {
    const signatures = getMeasureTimeSignatures(score.measures, score.metadata.timeSignature);
    return new Map(score.measures.map((measure, index) => [measure.number, signatures[index]]));
  }, [score]);
  const latestActive = activeIndices.map(index => layout.allNotes[index]).filter(Boolean)
    .sort((a, b) => (b.startBeat ?? 0) - (a.startBeat ?? 0))[0];

  const slurs = useMemo(() => createSlurSegments(layout, noteFontSize), [layout, noteFontSize]);
  const ties = useMemo(() => createTieSegments(layout, noteFontSize), [layout, noteFontSize]);
  const intros = useMemo(() => createIntroSegments(layout, noteFontSize), [layout, noteFontSize]);
  const noteMetrics = useMemo(() => createNoteMetrics(noteFontSize), [noteFontSize]);

  useEffect(() => {
    if (currentNoteIndex < 0) setFollowPlayback(true);
  }, [currentNoteIndex]);

  const playbackMeasure = latestActive?.measureNumber ?? layout.allNotes[currentNoteIndex]?.measureNumber;

  useEffect(() => {
    if (playbackMeasure !== undefined) onPlaybackMeasureChange?.(playbackMeasure);
  }, [playbackMeasure, onPlaybackMeasureChange]);

  const cursorScroll = useRef<{ layout: typeof layout; line: number; measure: number; height: number } | null>(null);
  const verticalSmooth = useRef<{ target: number; until: number } | null>(null);
  const handleCursorPosition = useCallback((cursor: TimeCursor) => {
    const container = containerRef.current;
    if (!container || !autoFollow) {
      cursorScroll.current = null;
      verticalSmooth.current = null;
      return;
    }
    const previous = cursorScroll.current;
    const line = layout.lines[cursor.lineIndex];
    const x = cursor.x + scoreOffset;
    const padding = Math.min(container.clientWidth * 0.2, noteFontSize * 3);
    const maxLeft = Math.max(0, container.scrollWidth - container.clientWidth);
    let left = container.scrollLeft;
    if (x < container.scrollLeft + padding) {
      left = Math.max(0, Math.min(maxLeft, x - container.clientWidth * 0.35));
    } else if (x > container.scrollLeft + container.clientWidth - padding) {
      left = Math.max(0, Math.min(maxLeft, x - container.clientWidth * 0.65));
    }
    const lineChanged = shouldRepositionCursor(previous, layout, cursor.lineIndex, container.clientHeight);
    const jump = previous && (cursor.measureNumber < previous.measure || cursor.measureNumber > previous.measure + 1);
    cursorScroll.current = { layout, line: cursor.lineIndex, measure: cursor.measureNumber, height: container.clientHeight };

    if (lineChanged || jump) {
      // 与自然排版完全一致：只在换行时把新行移到视口上方三分之一处。
      const top = playbackScrollTop(line.y, container.clientHeight, container.scrollHeight);
      const reducedMotion = typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      const behavior = followMode === 'line' || jump || reducedMotion || playbackStatus === 'paused' ? 'auto' : 'smooth';
      if (typeof container.scrollTo === 'function') {
        if (behavior === 'smooth') {
          // 新行起点先横向立即到位，纵向交给浏览器 smooth，与自然排版使用同一条滚动路径。
          container.scrollLeft = left;
          container.scrollTo({ top, behavior: 'smooth' });
          verticalSmooth.current = { target: top, until: performance.now() + 800 };
        } else {
          container.scrollTo({ top, left, behavior: 'auto' });
          verticalSmooth.current = null;
        }
      } else {
        container.scrollTop = top;
        container.scrollLeft = left;
        verticalSmooth.current = null;
      }
      return;
    }

    // 纵向 smooth 期间不写 scrollLeft，避免打断浏览器的换行滚动。
    const smoothing = verticalSmooth.current;
    if (smoothing) {
      const finished = Math.abs(container.scrollTop - smoothing.target) < 1;
      if (finished || performance.now() >= smoothing.until) verticalSmooth.current = null;
      else return;
    }

    const nextLeft = smoothScrollStep(container.scrollLeft, left);
    if (nextLeft !== container.scrollLeft) container.scrollLeft = nextLeft;
  }, [autoFollow, followMode, layout, noteFontSize, scoreOffset, playbackStatus]);

  useEffect(() => {
    cursorScroll.current = null;
    verticalSmooth.current = null;
  }, [layout]);

  useEffect(() => {
    if (playbackStatus === 'idle') {
      cursorScroll.current = null;
      verticalSmooth.current = null;
    }
  }, [playbackStatus]);

  // 预备拍开始时把第一个音符所在谱行带回视野，确保左侧倒计时提示可见。
  useEffect(() => {
    const started = countInActive && !wasCountIn.current;
    wasCountIn.current = countInActive;
    if (!started || !firstNote || !autoFollow) return;
    const container = containerRef.current;
    if (!container) return;
    const line = layout.lines.find(item =>
      item.measures.some(measure => measure.measure.number === firstNote.measureNumber)
      || item.secondaryMeasures?.some(measure => measure.measure.number === firstNote.measureNumber));
    if (!line) return;
    const top = playbackScrollTop(line.y, container.clientHeight, container.scrollHeight);
    const maxLeft = Math.max(0, container.scrollWidth - container.clientWidth);
    const left = layoutMode === 'time'
      ? Math.max(0, Math.min(maxLeft, firstNote.x + scoreOffset - container.clientWidth * 0.35))
      : 0;
    const reducedMotion = typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    cursorScroll.current = null;
    verticalSmooth.current = null;
    previousScroll.current = null;
    if (typeof container.scrollTo === 'function') {
      container.scrollTo({ top, left, behavior: reducedMotion ? 'auto' : 'smooth' });
    } else {
      container.scrollTop = top;
      container.scrollLeft = left;
    }
  }, [countInActive, firstNote, layout, autoFollow, layoutMode, scoreOffset]);

  // 每次换行主动将播放行放到视口上方三分之一处；手动浏览后暂停跟随。
  useEffect(() => {
    const container = containerRef.current;
    const isPlayback = currentNoteIndex >= 0;
    if (isPlayback && layoutMode === 'time' && readPlaybackPosition) return;
    if (!container || (isPlayback && !autoFollow)) { previousScroll.current = null; return; }
    const activeMeasure = isPlayback ? playbackMeasure : scrollToMeasure;
    if (!isPlayback) previousScroll.current = null;
    if (activeMeasure === undefined) return;
    const lineIndex = layout.lines.findIndex((item) => item.measures.some((measure) => measure.measure.number === activeMeasure));
    const line = layout.lines[lineIndex];
    if (!line) return;
    const previous = previousScroll.current;
    const activeNote = isPlayback ? (latestActive ?? layout.allNotes[currentNoteIndex]) : undefined;
    const targetMeasure = line.measures.find(measure => measure.measure.number === activeMeasure);
    let left = container.scrollLeft;
    if (layoutMode === 'time') {
      const targetX = isPlayback ? activeNote?.x : (targetMeasure?.notes[0]?.x ?? targetMeasure?.x);
      if (targetX !== undefined) {
        const position = targetX + scoreOffset;
        const padding = Math.min(container.clientWidth * 0.2, noteFontSize * 3);
        if (position < left + padding || position > left + container.clientWidth - padding) {
          left = Math.max(0, position - container.clientWidth / 2);
        }
      }
    }
    const jump = isPlayback && previous !== null && isPlaybackJump(previous.measure, activeMeasure, previous.line, lineIndex);
    if (isPlayback) {
      previousScroll.current = { layout, line: lineIndex, measure: activeMeasure, height: viewportHeight };
      if (!jump && previous?.layout === layout && previous.line === lineIndex && previous.height === viewportHeight && left === container.scrollLeft) return;
    }
    const top = isPlayback
      ? playbackScrollTop(line.y, container.clientHeight, container.scrollHeight)
      : Math.max(0, line.y - 20);
    const reducedMotion = typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const behavior = followMode === 'line' || jump || reducedMotion ? 'auto' : 'smooth';
    userScroll.current = false;
    lastVisibleMeasure.current = undefined;
    if (typeof container.scrollTo === 'function') container.scrollTo({ top, left, behavior: isPlayback ? behavior : 'auto' });
    else { container.scrollTop = top; container.scrollLeft = left; }
  }, [scrollToMeasure, layout, currentNoteIndex, playbackMeasure, autoFollow, followMode, viewportHeight, layoutMode, scoreOffset, noteFontSize, latestActive, readPlaybackPosition]);

  const appliedLayoutAnchor = useRef<ScoreViewProps['layoutAnchor']>();
  // 暂停时允许源码定位，手动跟谱时优先应用明确请求的布局锚点。
  useEffect(() => {
    const container = containerRef.current;
    const anchor = layoutAnchor !== appliedLayoutAnchor.current ? layoutAnchor : null;
    appliedLayoutAnchor.current = layoutAnchor;
    const target = anchor?.measure ?? scrollToMeasure;
    if (!container || target === undefined || (isPlaying && (!anchor || autoFollow))) return;
    const line = layout.lines.find(item => item.measures.some(measure => measure.measure.number === target));
    if (!line) return;
    const measure = line.measures.find(item => item.measure.number === target);
    userScroll.current = false;
    lastVisibleMeasure.current = undefined;
    const top = layoutAnchor?.measure === target && line === layout.lines[0] ? 0 : Math.max(0, line.y - 20);
    container.scrollTo({ top,
      ...(layoutMode === 'time' && measure ? { left: Math.max(0, measure.x + scoreOffset - 20) } : {}),
      behavior: 'auto' });
  }, [scrollToMeasure, layout, isPlaying, layoutMode, scoreOffset, layoutAnchor, autoFollow]);

  return (
    <div className={`score-frame${edgeFade ? ' score-frame--fades' : ''}`}>
      {currentNoteIndex >= 0 && followMode !== 'manual' && !followPlayback && (
        <button type="button" onClick={() => setFollowPlayback(true)} className="score-follow">
          恢复播放跟随
        </button>
      )}
      <div ref={containerRef} {...viewportProps} className={`score-view ${viewportProps?.className ?? ''}`.trim()} onClick={(event) => {
        const target = event.target;
        if (target instanceof Element && target.closest('[role="button"]')) return;
        onClearSourceRange?.();
        viewportProps?.onClick?.(event);
      }} onPointerDown={() => { userScroll.current = true; }} onScroll={() => {
        const container = containerRef.current;
        if (!container) return;
        const line = layout.lines.find(item => item.y + item.height > container.scrollTop + 20) ?? layout.lines[layout.lines.length - 1];
        const measure = line?.measures[0];
        if (measure && lastViewportMeasure.current !== measure.measure.number) {
          lastViewportMeasure.current = measure.measure.number;
          onVisibleMeasureChange?.(measure.measure.number);
        }
        if (!userScroll.current || isPlaying) return;
        if (measure && lastVisibleMeasure.current !== measure.measure.number) {
          lastVisibleMeasure.current = measure.measure.number;
          onScrollMeasure?.(measure.measure.number, measure.voiceId);
        }
      }} onWheel={() => { userScroll.current = true; setFollowPlayback(false); }} onTouchStart={(event) => {
        userScroll.current = true;
        const touch = event.touches[0];
        touchStart.current = touch ? { x: touch.clientX, y: touch.clientY } : null;
      }} onTouchMove={(event) => {
        const touch = event.touches[0];
        const start = touchStart.current;
        if (touch && start && Math.hypot(touch.clientX - start.x, touch.clientY - start.y) > 8) {
          setFollowPlayback(false);
          touchStart.current = null;
        }
      }} onTouchEnd={() => { touchStart.current = null; }} onTouchCancel={() => { touchStart.current = null; }} onKeyDown={(event) => {
        viewportProps?.onKeyDown?.(event);
        if (event.defaultPrevented) return;
        userScroll.current = true;
        if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'PageUp', 'PageDown', 'Home', 'End', ' '].includes(event.key)) setFollowPlayback(false);
      }} tabIndex={0} aria-label={viewportProps?.['aria-label'] ?? '曲谱预览'}>
      <div className="score-canvas" style={{ width: layout.width, height: canvasHeight }}>
      <svg
        width={layout.width}
        height={canvasHeight}
        viewBox={`0 0 ${layout.width} ${canvasHeight}`}
        className="score-svg"
      >
        {/* 标题 */}
        {!compactHeader && score.metadata.title && (
          <text
            x={layout.width / 2}
            y={40}
            textAnchor="middle"
            fontSize={22}
            fontWeight={600}
            fill={SCORE_COLORS.ink}
          >
            {score.metadata.title}
          </text>
        )}

        {/* 元信息行（基础信息） */}
        <text
          x={layout.width / 2}
          y={compactHeader ? 20 : 65}
          textAnchor="middle"
          fontSize={13}
          fill={SCORE_COLORS.muted}
          fontFamily="'JetBrains Mono', monospace"
        >
          1={score.metadata.key}  {score.metadata.timeSignature.beats}/{score.metadata.timeSignature.beatValue}{!compactHeader && `  ♩=${score.metadata.tempo}`}
        </text>

        {/* 扩展元信息行（作曲、作词等） */}
        {!compactHeader && renderExtendedMetadata(score, layout.width)}

        <g transform={`translate(${scoreOffset}, 0)`}>
        {!hideNotation && (<>
        {/* 合并进度框模式下，当前小节背景先绘制，进度框叠在其上、音符绘制在进度框之上 */}
        {showMergedNoteProgress && currentNoteIndex >= 0 && layout.lines.flatMap(line => [...line.measures, ...(line.secondaryMeasures ?? [])])
          .filter(measureLayout => measureLayout.measure.number === playbackMeasure)
          .map(measureLayout => (
            <rect key={`progress-measure-bg-${measureLayout.voiceId ?? 'upper'}-${measureLayout.measure.number}`}
              data-current-measure={measureLayout.measure.number}
              x={measureLayout.x + 1} y={measureLayout.y}
              width={Math.max(0, measureLayout.width - 2)}
              height={currentMeasureHighlightHeight(measureLayout, noteFontSize)}
              rx={4} fill={SCORE_COLORS.currentMeasure} pointerEvents="none" />
          ))}
        {showMergedNoteProgress && readPlaybackPosition && (
          <NaturalNoteProgress layout={layout} score={score} status={playbackStatus}
            readPosition={readPlaybackPosition} noteFontSize={noteFontSize} />
        )}
        {/* 小节 */}
        {layout.lines.map((line, lineIdx) => (
          <g
            key={lineIdx}
          >
            {focusCurrentLine && currentNoteIndex >= 0 && line.measures.some(item => item.measure.number === playbackMeasure) && (
              <>
                <rect x={Math.max(0, (line.measures[0]?.x ?? 0) - 15)} y={line.y - 6}
                  width={3} height={line.height + 12} rx={1.5} fill={SCORE_COLORS.beat} pointerEvents="none" />
                {latestActive && !(layoutMode === 'time' && readPlaybackPosition) && (
                  <line x1={latestActive.x} x2={latestActive.x} y1={line.y + 2} y2={line.y + line.height - 2}
                    stroke={SCORE_COLORS.outline} strokeWidth={1.5} pointerEvents="none" />
                )}
              </>
            )}
            {/* 行首小节线 */}
            <line
              x1={line.measures[0]?.x ?? 0}
              y1={line.y + 8}
              x2={line.measures[0]?.x ?? 0}
              y2={line.y + line.height - 8}
              stroke={SCORE_COLORS.barline}
              strokeWidth={1}
            />
            {line.secondaryMeasures && (() => {
              const x = (line.measures[0]?.x ?? 40) - 12;
              const top = line.y + 8;
              const bottom = line.y + line.height - 8;
              const mid = (top + bottom) / 2;
              return <g aria-label="双声部联谱">
                <path d={`M ${x},${top} C ${x - 12},${top} ${x},${mid - 12} ${x - 12},${mid} C ${x},${mid + 12} ${x - 12},${bottom} ${x},${bottom}`} fill="none" stroke={SCORE_COLORS.ink} strokeWidth={1.5} />
                {[line.measures, line.secondaryMeasures].map((row, index) => (
                  <text key={index} x={noteLabelLift !== undefined ? x + 10 : row[0]?.x}
                    y={(row[0]?.y ?? top) + (noteLabelLift !== undefined ? -7 - noteLabelLift - (row[0]?.labelHeadroom ?? 0) : noteFontSize * 0.65)}
                    textAnchor={noteLabelLift !== undefined ? 'end' : undefined}
                    fontSize={noteFontSize * 0.55} fill={SCORE_COLORS.muted}>{voices[index].name}</text>
                ))}
                {(layoutMode !== 'time' || !readPlaybackPosition) && latestActive && line.measures.some(item => item.measure.number === latestActive.measureNumber) && <rect x={latestActive.x - 3} y={top} width={6} height={bottom - top} fill={SCORE_COLORS.beat} opacity={0.28} pointerEvents="none" />}
              </g>;
            })()}
            {[...line.measures, ...(line.secondaryMeasures ?? [])].map((measureLayout) => {
              const signature = timeSignatures.get(measureLayout.measure.number);
              const isLineStart = line.measures[0] === measureLayout;
              const differsFromInitial = signature !== undefined
                && (signature.beats !== score.metadata.timeSignature.beats
                  || signature.beatValue !== score.metadata.timeSignature.beatValue);
              const showTimeSignature = measureLayout.voiceId !== 'lower'
                && (Boolean(measureLayout.measure.timeSignatureChange) || (isLineStart && differsFromInitial));
              return (
                <MeasureView
                  key={`${measureLayout.voiceId ?? 'upper'}-${measureLayout.measure.number}`}
                  layout={measureLayout}
                  isCurrentMeasure={currentNoteIndex >= 0 && measureLayout.measure.number === playbackMeasure}
                  timeSignature={signature}
                  showTimeSignature={showTimeSignature}
                  timeSignatureYOffset={noteLabelLift !== undefined ? -14 - noteLabelLift - (measureLayout.labelHeadroom ?? 0) : undefined}
                  joinedRepeatStart={Boolean([...line.measures, ...(line.secondaryMeasures ?? [])].some(previous =>
                    previous.voiceId === measureLayout.voiceId && previous.measure.number === measureLayout.measure.number - 1 && previous.measure.combinedRepeat))}
                  joinedRepeatEnd={Boolean(measureLayout.measure.combinedRepeat && [...line.measures, ...(line.secondaryMeasures ?? [])].some(next =>
                    next.voiceId === measureLayout.voiceId && next.measure.number === measureLayout.measure.number + 1 && next.measure.repeatStart))}
                  currentNoteIndex={voiceIndex(measureLayout.voiceId)}
                  noteFontSize={noteFontSize}
                  suppressActiveHighlight={showMergedNoteProgress}
                  hideCurrentMeasureBackground={showMergedNoteProgress}
                  selectedSourceRange={selectedSourceRange}
                  onNoteClick={onSourceRangeSelect ? index => {
                    const range = layout.allNotes[index]?.note.sourceRange;
                    if (range) onSourceRangeSelect(range);
                    onNoteClick?.(index);
                  } : onNoteClick}
                  onMeasureClick={onSourceRangeSelect ? (number, voiceId) => {
                    const range = (voiceId === 'lower' ? score.secondaryVoice?.measures : score.measures)
                      ?.find(item => item.number === number)?.sourceRange;
                    if (range) onSourceRangeSelect(range);
                    onMeasureClick?.(number, voiceId);
                  } : onMeasureClick}
                  onMeasureLongPress={onMeasureLongPress}
                  isLoopSelected={Boolean(loopSelection && measureLayout.measure.number >= loopSelection.startMeasure && measureLayout.measure.number <= (loopSelection.endMeasure ?? loopSelection.startMeasure))}
                />
              );
            })}
          </g>
        ))}

        </>
        )}
        {/* 前奏小括号（源码方括号，按行成对渲染） */}
        {!hideNotation && (<>
        {intros.flatMap((segment) => {
          const current = voiceIndex(segment.voiceId);
          const hasActive = segment.notes.some((note) => note.index === current);
          const hasPlayed = segment.notes.some((note) => current >= 0 && note.index < current);
          const stroke = hasActive ? SCORE_COLORS.active : hasPlayed ? SCORE_COLORS.played : SCORE_COLORS.ink;
          const key = `intro-${segment.voiceId ?? 'upper'}-${segment.group}-${segment.line}`;
          return [
            <path key={`${key}-open`} d={segment.openPath} fill="none" stroke={stroke} strokeWidth={1.5} strokeLinecap="round" opacity={0.8} />,
            <path key={`${key}-close`} d={segment.closePath} fill="none" stroke={stroke} strokeWidth={1.5} strokeLinecap="round" opacity={0.8} />,
          ];
        })}
        {/* 圆滑线（在所有音符之上渲染，支持跨小节） */}
        {slurs.map((segment) => {
          const current = voiceIndex(segment.voiceId);
          const hasActive = segment.notes.some((note) => note.index === current);
          const hasPlayed = segment.notes.some((note) => current >= 0 && note.index < current);
          return <path key={`slur-${segment.voiceId}-${segment.group}-${segment.line}`} data-connection="slur" d={segment.path} fill="none" stroke={hasActive ? SCORE_COLORS.active : hasPlayed ? SCORE_COLORS.played : SCORE_COLORS.ink} strokeWidth={noteMetrics.slur.strokeWidth} opacity={0.8} />;
        })}
        {/* 同音连线（同音延续，显示在同一上方弧线层） */}
        {ties.map((segment) => {
          const current = voiceIndex(segment.voiceId);
          const hasActive = segment.notes.some((note) => note.index === current);
          const hasPlayed = segment.notes.some((note) => current >= 0 && note.index < current);
          return <path key={`tie-${segment.voiceId}-${segment.group}-${segment.line}`} data-connection="tie" d={segment.path} fill="none" stroke={hasActive ? SCORE_COLORS.active : hasPlayed ? SCORE_COLORS.played : SCORE_COLORS.ink} strokeWidth={noteMetrics.slur.strokeWidth} opacity={0.8} />;
        })}
        {pitchOverlay && !score.secondaryVoice && (
          <PitchOverlay layout={layout} score={score} noteFontSize={noteFontSize} source={pitchOverlay} />
        )}
        </>)}
        {notationOverlay?.(layout)}
        {layoutMode === 'time' && readPlaybackPosition && <PlaybackCursor layout={layout} status={playbackStatus}
          readPosition={readPlaybackPosition} onPosition={handleCursorPosition} renderCursor={renderTimeCursor}
          showDefaultCursor={showDefaultTimeCursor} bottomOffset={timeCursorBottomOffset} />}
        {countInActive && firstNote && (() => {
          const placement = countInIndicatorPlacement(firstNote.x, firstNote.y, noteFontSize);
          return <CountInIndicator key={countInRemaining} x={placement.x} y={placement.y} radius={placement.radius}
            remaining={countInRemaining} total={countInTotal} />;
        })()}
        </g>
      </svg>
      {systemOverlay && (
        <div className="score-system-overlay">
          {systemOverlay({ layout, width: layout.width, height: canvasHeight, scoreOffset })}
        </div>
      )}
      </div>
      </div>
    </div>
  );
};

export default React.memo(ScoreView);

// 辅助函数：渲染扩展元信息（所有 custom 字段）
function renderExtendedMetadata(score: Score, width: number) {
  const { metadata } = score;
  const parts: string[] = [];

  // 渲染所有 custom 字段
  if (metadata.custom) {
    for (const [key, value] of Object.entries(metadata.custom)) {
      parts.push(`${key}：${value}`);
    }
  }

  if (parts.length === 0) return null;

  return (
    <text
      x={width / 2}
      y={85}
      textAnchor="middle"
      fontSize={12}
      fill={SCORE_COLORS.muted}
      fontFamily="'JetBrains Mono', monospace"
    >
      {parts.join('  ')}
    </text>
  );
}
