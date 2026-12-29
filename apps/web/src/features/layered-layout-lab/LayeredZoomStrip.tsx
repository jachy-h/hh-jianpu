import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Button } from '../../components/ui/shadcn';
import type { LayeredClock } from './clock';
import { LAYERED_COPY, LAYERED_LAYOUT_CONFIG, LAYERED_ZOOM_CONFIG } from './config';
import { isDenseThirtySecondEvent } from './layout';
import {
  clamp,
  describeEvent,
  formatCompactBeats,
  getLongNoteRemainingBeats,
  getMeasureEvents,
  getSecondaryAnchorBeat,
  getTotalBeats,
  isLongNoteEvent,
  isTailPhase,
  resolveBeatPosition,
} from './model';
import type { LayeredEvent, LayeredMeasure, LayeredScore, LayeredViewMode } from './types';
import { resolveZoomMetrics, zoomTrackOffset } from './zoom';

const TICKS_PER_BEAT = 8;
const TAIL_RATIO = LAYERED_LAYOUT_CONFIG.tailRatio;

const shortDuration = (value: number): string => value === 0.5 ? '½' : formatCompactBeats(value);

const ZoomGlyph: React.FC<{ readonly event: LayeredEvent }> = ({ event }) => {
  if (event.kind === 'rest') {
    return (
      <span className="layered-note-glyph layered-rest-glyph">
        <span className="layered-degree">0</span>
        {event.breathAfter && <span className="layered-breath-mark" aria-hidden="true">∨</span>}
        {event.underlines > 0 && (
          <span className="layered-underlines" aria-hidden="true">
            {Array.from({ length: event.underlines }, (_, index) => <span key={index} />)}
          </span>
        )}
      </span>
    );
  }
  return (
    <span className="layered-note-glyph">
      <span className="layered-degree-row">
        <span className="layered-degree">{event.degree}</span>
        {event.dotted && <span className="layered-dot" aria-hidden="true">.</span>}
      </span>
      {event.underlines > 0 && (
        <span className="layered-underlines" aria-hidden="true">
          {Array.from({ length: event.underlines }, (_, index) => <span key={index} />)}
        </span>
      )}
    </span>
  );
};

interface ZoomTrackContentProps {
  readonly score: LayeredScore;
  readonly pxPerBeat: number;
  readonly activeMeasureId: string;
  readonly onSeek: (beat: number, measureId: string) => void;
}

/** 静态移动轨道：刻度、拍号、时值卡、尾段与附点锚点都在这里，随轨道整体平移。 */
const ZoomTrackContent: React.FC<ZoomTrackContentProps> = React.memo(({
  score,
  pxPerBeat,
  activeMeasureId,
  onSeek,
}) => {
  const totalBeats = getTotalBeats(score);

  const renderMeasure = (measure: LayeredMeasure) => {
    const events = getMeasureEvents(score, measure.id);
    const beatCount = Math.max(1, Math.round(measure.beatsPerBar));
    const beatLength = measure.durationBeats / beatCount;
    const measureWidth = measure.durationBeats * pxPerBeat;
    const tickCount = beatCount * TICKS_PER_BEAT;
    const isCurrent = measure.id === activeMeasureId;

    return (
      <div
        key={measure.id}
        className={`layered-zoom-measure${isCurrent ? ' is-current' : ' is-context'}`}
        style={{
          left: `${measure.startBeat * pxPerBeat}px`,
          width: `${measureWidth}px`,
        }}
      >
        <div className="layered-zoom-ruler" aria-hidden="true">
          {Array.from({ length: tickCount + 1 }, (_, index) => {
            const isMajor = index % TICKS_PER_BEAT === 0;
            const isMedium = !isMajor && index % 4 === 0;
            return (
              <span
                key={index}
                className={`layered-zoom-tick${isMajor ? ' is-major' : isMedium ? ' is-medium' : ''}`}
                style={{ left: `${(index / TICKS_PER_BEAT) * beatLength * pxPerBeat}px` }}
              />
            );
          })}
          {Array.from({ length: beatCount }, (_, index) => (
            <span
              key={index}
              className="layered-zoom-beat-label"
              style={{ left: `${index * beatLength * pxPerBeat}px` }}
            >
              第{index + 1}拍
            </span>
          ))}
          {Array.from({ length: Math.max(0, beatCount - 1) }, (_, index) => (
            <span
              key={`half-${index}`}
              className="layered-zoom-half-label"
              style={{ left: `${(index + 0.5) * beatLength * pxPerBeat}px` }}
            >
              {index + 1}.5
            </span>
          ))}
          <span className="layered-zoom-end-label">小节末</span>
        </div>

        {Array.from({ length: beatCount + 1 }, (_, index) => (
          <span
            key={`grid-${index}`}
            className="layered-zoom-grid-line"
            style={{ left: `${index * beatLength * pxPerBeat}px` }}
            aria-hidden="true"
          />
        ))}

        {events.map(event => {
          const width = event.durationBeats * pxPerBeat;
          const left = (event.startBeat - measure.startBeat) * pxPerBeat;
          const dense = isDenseThirtySecondEvent(event);
          const longNote = isLongNoteEvent(event);
          const dashCount = event.extensionDashes ?? 0;
          const showDuration = !dense;
          const durationText = `${shortDuration(event.durationBeats)} ${LAYERED_COPY.beatUnit}`
            + (event.kind === 'rest' && event.breathAfter ? ` · ${LAYERED_COPY.breathPrompt}` : '');
          return (
            <Button
              key={event.id}
              variant="unstyled"
              size={null}
              type="button"
              className={[
                'layered-zoom-tile',
                dense ? 'layered-zoom-tile--dense' : '',
                longNote ? 'layered-zoom-tile--long' : '',
                event.kind === 'rest' ? 'layered-zoom-tile--rest' : '',
                event.dotted ? 'layered-zoom-tile--dotted' : '',
              ].filter(Boolean).join(' ')}
              style={{ left: `${left}px`, width: `${width}px` }}
              aria-label={`第 ${measure.number} 小节，${describeEvent(event)}，起点 ${formatCompactBeats(event.startBeat)} 拍，点击跳转`}
              tabIndex={isCurrent ? 0 : -1}
              onClick={() => onSeek(event.startBeat, measure.id)}
            >
              {longNote && dashCount > 0 && <span className="layered-zoom-tile-tail" style={{ width: `${TAIL_RATIO * 100}%` }} aria-hidden="true"><span>{LAYERED_COPY.tailLabel}</span></span>}
              <span className="layered-zoom-tile-notes">
                {dashCount > 0 ? (
                  <span className="layered-long-segments">
                    {Array.from({ length: dashCount + 1 }, (_, index) => (
                      index === 0
                        ? <ZoomGlyph key={index} event={event} />
                        : <span className="layered-long-dash" key={index} aria-hidden="true">-</span>
                    ))}
                  </span>
                ) : <ZoomGlyph event={event} />}
              </span>
              {showDuration && <span className="layered-zoom-tile-duration">{durationText}</span>}
            </Button>
          );
        })}

        {events.map(event => {
          const anchor = getSecondaryAnchorBeat(event);
          if (anchor === null) return null;
          return (
            <span
              key={`anchor-${event.id}`}
              className="layered-zoom-anchor"
              style={{ left: `${(anchor - measure.startBeat) * pxPerBeat}px` }}
              aria-hidden="true"
            >
              <span className="layered-zoom-anchor-line" />
              <span className="layered-zoom-anchor-tag">{LAYERED_COPY.anchorLabel}</span>
            </span>
          );
        })}

      </div>
    );
  };

  return (
    <>
      {score.measures.map(renderMeasure)}
      <span
        className="layered-zoom-endcap"
        style={{ left: `${totalBeats * pxPerBeat + 18}px` }}
        aria-hidden="true"
      >
        {LAYERED_COPY.endcap}
      </span>
    </>
  );
});
ZoomTrackContent.displayName = 'ZoomTrackContent';

export interface LayeredZoomStripProps {
  readonly score: LayeredScore;
  readonly measureId: string;
  readonly view: LayeredViewMode;
  readonly clock: LayeredClock;
  readonly playing: boolean;
  readonly revision: number;
  readonly onSeek: (beat: number, measureId: string) => void;
}

const LayeredZoomStripInner: React.FC<LayeredZoomStripProps> = ({
  score,
  measureId,
  view,
  clock,
  playing,
  revision,
  onSeek,
}) => {
  const totalBeats = getTotalBeats(score);
  const viewportRef = useRef<HTMLDivElement>(null);
  const trackRef = useRef<HTMLDivElement>(null);
  const activeRef = useRef<HTMLSpanElement>(null);
  const countdownRef = useRef<HTMLSpanElement>(null);
  const offsetRef = useRef(0);
  const [viewportWidth, setViewportWidth] = useState<number>(LAYERED_ZOOM_CONFIG.defaultViewportWidth);
  const metrics = useMemo(() => resolveZoomMetrics(viewportWidth), [viewportWidth]);

  useEffect(() => {
    const viewport = viewportRef.current;
    if (!viewport) return;
    const applyWidth = () => {
      const nextWidth = viewport.clientWidth;
      if (nextWidth > 0) setViewportWidth(current => Math.abs(current - nextWidth) > 0.5 ? nextWidth : current);
    };
    applyWidth();
    if (typeof ResizeObserver !== 'undefined') {
      const observer = new ResizeObserver(applyWidth);
      observer.observe(viewport);
      return () => observer.disconnect();
    }
    window.addEventListener('resize', applyWidth);
    return () => window.removeEventListener('resize', applyWidth);
  }, []);

  useEffect(() => {
    let raf = 0;
    const applyFrame = () => {
      const beat = clamp(clock.readBeat(), 0, totalBeats);
      const offset = zoomTrackOffset(beat, metrics.pxPerBeat, metrics.playheadX);
      offsetRef.current = offset;
      if (trackRef.current) {
        trackRef.current.style.transform = `translate3d(${offset}px, 0, 0)`;
      }
      if (view === 'compare') return;

      const position = resolveBeatPosition(score, beat);
      const active = activeRef.current;
      const countdown = countdownRef.current;
      if (!position || !active || !countdown) return;

      const { event } = position;
      const eventLeft = event.startBeat * metrics.pxPerBeat;
      const eventWidth = event.durationBeats * metrics.pxPerBeat;
      active.style.display = 'block';
      active.style.width = `${eventWidth}px`;
      active.style.transform = `translate3d(${eventLeft}px, 0, 0)`;

      const longRemaining = getLongNoteRemainingBeats(event, position.beat);
      const tail = isTailPhase(event, position.beat);
      const breathRest = event.kind === 'rest' && event.breathAfter === true;
      let prompt = '';
      if (longRemaining !== null) {
        prompt = `${LAYERED_COPY.remainingPrefix} ${longRemaining.toFixed(1)} ${LAYERED_COPY.beatUnit}`
          + (tail ? ` · ${LAYERED_COPY.tailPrompt}` : '');
      } else if (breathRest) {
        prompt = LAYERED_COPY.breathPrompt;
      }
      if (prompt) {
        countdown.textContent = prompt;
        countdown.style.display = 'inline-flex';
        const textWidth = Array.from(prompt).reduce(
          (sum, char) => sum + (char.charCodeAt(0) > 255 ? 12 : 6.4),
          0,
        );
        const pillWidth = Math.min(eventWidth - 12, textWidth + 26);
        const half = Math.max(28, pillWidth / 2);
        const tileLeft = metrics.playheadX - (beat - event.startBeat) * metrics.pxPerBeat;
        const tileRight = tileLeft + eventWidth;
        const minCenter = Math.max(half + 6, tileLeft + half + 6);
        const maxCenter = Math.min(metrics.viewportWidth - half - 6, tileRight - half - 6);
        const center = minCenter <= maxCenter
          ? clamp(metrics.promptX, minCenter, maxCenter)
          : clamp(metrics.promptX, half + 6, Math.max(half + 6, metrics.viewportWidth - half - 6));
        countdown.style.left = `${center}px`;
      } else {
        countdown.style.display = 'none';
      }

      if (playing) raf = requestAnimationFrame(applyFrame);
    };
    applyFrame();
    return () => cancelAnimationFrame(raf);
  }, [
    clock,
    measureId,
    metrics.playheadX,
    metrics.promptX,
    metrics.pxPerBeat,
    metrics.viewportWidth,
    playing,
    revision,
    score,
    totalBeats,
    view,
  ]);

  const handleScrub = (event: React.MouseEvent<HTMLButtonElement>) => {
    if (event.detail === 0) {
      const position = resolveBeatPosition(score, clock.readBeat());
      onSeek(position?.measure.startBeat ?? 0, measureId);
      return;
    }
    const rect = viewportRef.current?.getBoundingClientRect();
    if (!rect) return;
    const xInTrack = event.clientX - rect.left - offsetRef.current;
    const beat = clamp(xInTrack / metrics.pxPerBeat, 0, totalBeats - 1e-4);
    const position = resolveBeatPosition(score, beat);
    if (position) onSeek(position.event.startBeat, position.measure.id);
  };

  const initialBeat = clamp(clock.readBeat(), 0, totalBeats);
  const initialOffset = zoomTrackOffset(initialBeat, metrics.pxPerBeat, metrics.playheadX);
  const viewportStyle = {
    '--zoom-playhead-x': `${metrics.playheadX}px`,
    '--zoom-prompt-x': `${metrics.promptX}px`,
  } as React.CSSProperties;

  return (
    <div className="layered-zoom-shell" data-view={view}>
      <div className="layered-zoom-viewport" ref={viewportRef} style={viewportStyle}>
        <div className="layered-zoom-lane-frame" aria-hidden="true" />
        <Button
          variant="unstyled"
          size={null}
          type="button"
          className="layered-zoom-scrub"
          aria-label="局部时间轴定位区域，点击音符或刻度跳转到对应拍位"
          onClick={handleScrub}
        />
        <div
          className="layered-zoom-track"
          ref={trackRef}
          style={{
            width: `${totalBeats * metrics.pxPerBeat}px`,
            transform: `translate3d(${initialOffset}px, 0, 0)`,
          }}
        >
          <ZoomTrackContent
            score={score}
            pxPerBeat={metrics.pxPerBeat}
            activeMeasureId={measureId}
            onSeek={onSeek}
          />
          {view !== 'compare' && <span className="layered-zoom-active" ref={activeRef} aria-hidden="true" />}
        </div>
        {view !== 'compare' && (
          <>
            {view === 'practice' && <span className="layered-zoom-played-mask" aria-hidden="true" />}
            <span className="layered-zoom-playhead" aria-hidden="true">
              <span className="layered-playhead-handle" />
            </span>
            <span className="layered-zoom-countdown" ref={countdownRef} aria-hidden="true" />
          </>
        )}
      </div>
      <div className="layered-zoom-legend">
        <span className="layered-zoom-legend-item">
          <i className="layered-swatch layered-swatch--note" aria-hidden="true" />
          {LAYERED_COPY.legendNormal}
        </span>
        <span className="layered-zoom-legend-item">
          <i className="layered-swatch layered-swatch--dense" aria-hidden="true" />
          {LAYERED_COPY.legendDense}
        </span>
        <span className="layered-zoom-legend-item">
          <i className="layered-swatch layered-swatch--tail" aria-hidden="true" />
          {LAYERED_COPY.legendTail}
        </span>
        <span className="layered-zoom-legend-hint">{LAYERED_COPY.legendHint}</span>
      </div>
    </div>
  );
};

/**
 * 用 memo 隔离父级粗粒度高亮更新：轨道只在测量/视图/离散播放状态变化时重渲染，
 * 逐帧位移完全由 effect 直接写 transform 完成。
 */
export const LayeredZoomStrip = React.memo(LayeredZoomStripInner);
