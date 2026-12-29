import React, { useEffect, useMemo, useRef } from 'react';
import { Button } from '../../components/ui/shadcn';
import Tooltip from '../../components/ui/Tooltip';
import type { LayeredClock } from './clock';
import { LAYERED_COPY } from './config';
import { buildGlobalScoreLayout } from './layout';
import {
  BEAT_EPSILON,
  clamp,
  describeDenseGroup,
  describeEvent,
  formatCompactBeats,
  getMeasureEvents,
  getSecondaryAnchorBeat,
} from './model';
import type { GlobalScoreLayout, GlobalUnit, LayeredEvent, LayeredScore, LayeredViewMode } from './types';

export interface LayeredGlobalScoreProps {
  readonly score: LayeredScore;
  readonly k: number;
  readonly activeMeasureId: string;
  readonly activeEventId: string | null;
  readonly clock: LayeredClock;
  readonly playing: boolean;
  readonly revision: number;
  readonly view: LayeredViewMode;
  readonly onSeek: (beat: number, measureId: string) => void;
}

const shortDuration = (value: number): string => value === 0.5 ? '½' : formatCompactBeats(value);

const NoteGlyph: React.FC<{ readonly event: LayeredEvent }> = ({ event }) => {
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

function unitCaption(unit: GlobalUnit): string {
  if (unit.kind === 'dense-group') {
    return `${shortDuration(unit.durationBeats)}拍·${unit.events.length}音`;
  }
  const event = unit.event;
  if (event.kind === 'rest') return `${shortDuration(event.durationBeats)}拍${event.breathAfter ? '·换气' : ''}`;
  if (event.dotted) return `${shortDuration(event.durationBeats)}拍·附点`;
  if ((event.extensionDashes ?? 0) > 0) return `${shortDuration(event.durationBeats)}拍·延时${event.extensionDashes}`;
  return `${shortDuration(event.durationBeats)}拍`;
}

function unitTooltip(unit: GlobalUnit): string {
  const start = `起点 ${formatCompactBeats(unit.startBeat)} 拍`;
  if (unit.kind === 'dense-group') {
    return `${describeDenseGroup(unit.events)} · ${start} · 点击组内位置定位到对应音符`;
  }
  return `${describeEvent(unit.event)} · ${start} · 点击跳转`;
}

function unitAriaLabel(measureNumber: number, unit: GlobalUnit): string {
  const description = unit.kind === 'dense-group'
    ? describeDenseGroup(unit.events)
    : describeEvent(unit.event);
  return `第 ${measureNumber} 小节，${description}，起点 ${formatCompactBeats(unit.startBeat)} 拍，点击跳转`;
}

export const LayeredGlobalScore: React.FC<LayeredGlobalScoreProps> = ({
  score,
  k,
  activeMeasureId,
  activeEventId,
  clock,
  playing,
  revision,
  view,
  onSeek,
}) => {
  const layout: GlobalScoreLayout = useMemo(() => buildGlobalScoreLayout(score, k), [k, score]);
  const scrollRef = useRef<HTMLDivElement>(null);
  const measureRefs = useRef(new Map<string, HTMLElement>());
  const beatFillRefs = useRef(new Map<string, HTMLSpanElement>());

  useEffect(() => {
    const box = scrollRef.current;
    const target = measureRefs.current.get(activeMeasureId);
    if (!box || !target) return;
    const boxRect = box.getBoundingClientRect();
    const targetRect = target.getBoundingClientRect();
    const margin = 12;
    const leftDelta = targetRect.left - boxRect.left;
    if (leftDelta < margin) {
      box.scrollLeft += leftDelta - margin;
    } else if (leftDelta + targetRect.width > box.clientWidth - margin) {
      box.scrollLeft += leftDelta + targetRect.width - box.clientWidth + margin;
    }
  }, [activeMeasureId, k]);

  // 拍进度条动态层：直接写 DOM transform，不随帧触发整张全局谱面 React 重渲染。
  useEffect(() => {
    if (view === 'compare') return;
    let raf = 0;
    const applyProgress = () => {
      const beat = clock.readBeat();
      layout.measures.forEach(measureLayout => {
        measureLayout.beatSegments.forEach(segment => {
          const fill = beatFillRefs.current.get(`${measureLayout.measure.id}:${segment.index}`);
          const track = fill?.parentElement;
          if (!fill || !track) return;
          const span = segment.endBeat - segment.startBeat;
          const progress = span > 0 ? clamp((beat - segment.startBeat) / span, 0, 1) : 0;
          fill.style.transform = `scaleX(${progress})`;
          const state = beat >= segment.endBeat - BEAT_EPSILON
            ? 'past'
            : beat >= segment.startBeat - BEAT_EPSILON
              ? 'active'
              : 'future';
          if (track.dataset.state !== state) track.dataset.state = state;
        });
      });
      if (playing) raf = requestAnimationFrame(applyProgress);
    };
    applyProgress();
    return () => cancelAnimationFrame(raf);
  }, [clock, layout, playing, revision, view]);

  const handleUnitClick = (unit: GlobalUnit, event: React.MouseEvent<HTMLButtonElement>) => {
    let target: LayeredEvent | undefined;
    if (unit.kind === 'dense-group') {
      if (event.detail === 0) {
        target = unit.events[0];
      } else {
        const rect = event.currentTarget.getBoundingClientRect();
        const ratio = clamp((event.clientX - rect.left) / rect.width, 0, 0.999999);
        target = unit.events[Math.floor(ratio * unit.events.length)];
      }
    } else {
      target = unit.event;
    }
    if (target) onSeek(target.startBeat, unit.measureId);
  };

  return (
    <div className="layered-global-scroll" ref={scrollRef}>
      <div className="layered-global-track">
        {layout.measures.map(measureLayout => {
          const measure = measureLayout.measure;
          const measureEvents = getMeasureEvents(score, measure.id);
          const eventIndexById = new Map(measureEvents.map((event, index) => [event.id, index]));
          const activeInMeasure = activeMeasureId === measure.id;
          const activeIndex = activeInMeasure && activeEventId
            ? measureEvents.findIndex(event => event.id === activeEventId)
            : -1;
          const measureActive = activeInMeasure && activeIndex >= 0;
          const measurePlayed = activeInMeasure && activeIndex < 0 && measure.number < (score.measures.find(item => item.id === activeMeasureId)?.number ?? 0);

          return (
            <section
              key={measure.id}
              className={`layered-global-measure${measureActive ? ' is-active' : ''}${measurePlayed ? ' is-played' : ''}`}
              style={{ width: measureLayout.width }}
              ref={node => {
                if (node) measureRefs.current.set(measure.id, node);
                else measureRefs.current.delete(measure.id);
              }}
              aria-label={`第 ${measure.number} 小节 ${measure.title}`}
            >
              <Button
                variant="unstyled"
                size={null}
                type="button"
                className="layered-global-measure-head"
                onClick={() => onSeek(measure.startBeat, measure.id)}
              >
                <span className="layered-measure-top">
                  <span className="layered-measure-index">{String(measure.number).padStart(2, '0')}</span>
                  <span className="layered-measure-range">
                    {formatCompactBeats(measure.startBeat)}–{formatCompactBeats(measure.startBeat + measure.durationBeats)} 拍
                  </span>
                </span>
                <span className="layered-measure-title">{measure.title}</span>
              </Button>

              <div className="layered-global-units">
                {measureLayout.units.map(unit => {
                  const eventIndexes = unit.events.map(event => eventIndexById.get(event.id) ?? -1);
                  const isActive = activeInMeasure && unit.events.some(event => event.id === activeEventId);
                  const isPlayed = activeInMeasure && activeIndex >= 0
                    && eventIndexes.every(index => index < activeIndex);
                  const isLong = unit.kind === 'event' && (unit.event.extensionDashes ?? 0) > 0;
                  const anchorBeat = unit.kind === 'event' ? getSecondaryAnchorBeat(unit.event) : null;
                  const anchorPercent = anchorBeat !== null && unit.kind === 'event'
                    ? ((anchorBeat - unit.event.startBeat) / unit.event.durationBeats) * 100
                    : null;
                  const button = (
                    <Button
                      variant="unstyled"
                      size={null}
                      type="button"
                      className={`layered-global-unit layered-global-unit--${unit.kind}${isActive ? ' is-active' : ''}${isPlayed ? ' is-played' : ''}`}
                      style={{ width: unit.width }}
                      aria-label={unitAriaLabel(measure.number, unit)}
                      onClick={event => handleUnitClick(unit, event)}
                    >
                      <span className="layered-unit-state" aria-hidden="true" />
                      {unit.kind === 'dense-group' ? (
                        <>
                          <span className="layered-group-notation">
                            <span
                              className="layered-group-digits"
                              style={{ gridTemplateColumns: `repeat(${unit.events.length}, minmax(0, 1fr))` }}
                            >
                              {unit.events.map(event => {
                                const eventIndex = eventIndexById.get(event.id) ?? -1;
                                const digitActive = isActive && event.id === activeEventId;
                                const digitPlayed = isPlayed || (activeInMeasure && activeIndex >= 0 && eventIndex < activeIndex);
                                return (
                                  <span
                                    key={event.id}
                                    className={`layered-group-digit${digitActive ? ' is-active' : ''}${digitPlayed ? ' is-played' : ''}`}
                                  >
                                    {event.degree}
                                  </span>
                                );
                              })}
                            </span>
                            <span className="layered-underlines layered-underlines--group" aria-hidden="true">
                              <span /><span /><span />
                            </span>
                          </span>
                          <span className="layered-unit-caption">{unitCaption(unit)}</span>
                        </>
                      ) : isLong ? (
                        <>
                          <span className="layered-long-segments">
                            {Array.from({ length: (unit.event.extensionDashes ?? 0) + 1 }, (_, index) => (
                              index === 0
                                ? <NoteGlyph key={index} event={unit.event} />
                                : <span className="layered-long-dash" key={index} aria-hidden="true">-</span>
                            ))}
                          </span>
                          <span className="layered-unit-caption">{unitCaption(unit)}</span>
                        </>
                      ) : (
                        <>
                          <NoteGlyph event={unit.event} />
                          <span className="layered-unit-caption">{unitCaption(unit)}</span>
                        </>
                      )}
                      {anchorPercent !== null && (
                        <>
                          <span className="layered-cell-anchor" style={{ left: `${anchorPercent}%` }} aria-hidden="true">
                            <span className="layered-cell-anchor-tick" />
                          </span>
                          <span className="layered-cell-anchor-label" aria-hidden="true">{LAYERED_COPY.anchorLabel}</span>
                        </>
                      )}
                    </Button>
                  );
                  return (
                    <Tooltip key={unit.id} content={unitTooltip(unit)} placement="top">
                      {button}
                    </Tooltip>
                  );
                })}
              </div>

              <div
                className="layered-beat-rail"
                style={{ width: measureLayout.contentWidth }}
                aria-hidden="true"
              >
                {measureLayout.beatSegments.map(segment => {
                  const key = `${measure.id}:${segment.index}`;
                  return (
                    <span
                      key={segment.index}
                      className="layered-beat-segment"
                      data-beat={segment.index + 1}
                      style={{ left: segment.left, width: segment.width }}
                    >
                      {view !== 'compare' && (
                        <span
                          className="layered-beat-fill"
                          ref={node => {
                            if (node) beatFillRefs.current.set(key, node);
                            else beatFillRefs.current.delete(key);
                          }}
                        />
                      )}
                    </span>
                  );
                })}
              </div>
            </section>
          );
        })}
      </div>
    </div>
  );
};
