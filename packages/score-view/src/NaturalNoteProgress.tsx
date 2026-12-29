import React, { useEffect, useId, useMemo, useRef } from 'react';
import type { PlaybackPosition, PlaybackStatus, Score, ScoreLayout } from '@hh-jianpu/core';
import { startCursorAnimation } from './cursor-animation.js';
import {
  createNaturalProgressItems,
  resolveNaturalProgressFrame,
} from './natural-note-progress.js';

interface NaturalNoteProgressProps {
  readonly layout: ScoreLayout;
  readonly score: Score;
  readonly status: PlaybackStatus;
  readonly readPosition: () => PlaybackPosition | null;
  readonly noteFontSize: number;
}

/**
 * 自然排版当前音符与下一音符的合并高亮进度框层。
 * 每个进度框同时承担原蓝色高亮框与进度条的职责：当前元素从左向右填充唱拍黄，
 * 下一元素显示同高度空框；rAF 中只更新可见性与填充宽度，不触发整张谱面重渲染。
 */
const NaturalNoteProgressInner: React.FC<NaturalNoteProgressProps> = ({
  layout,
  score,
  status,
  readPosition,
  noteFontSize,
}) => {
  const items = useMemo(
    () => createNaturalProgressItems(layout, score, noteFontSize),
    [layout, score, noteFontSize],
  );
  const barRefs = useRef(new Map<string, SVGGElement>());
  const fillRefs = useRef(new Map<string, SVGRectElement>());
  const clipPrefix = `score-note-progress-clip-${useId().replace(/[^a-zA-Z0-9_-]/g, '')}`;

  useEffect(() => {
    const bars = barRefs.current;
    const fills = fillRefs.current;
    const lastProgress = new Map<string, number>();
    const lastOpacity = new Map<string, number | null>();
    const lastState = new Map<string, string>();

    const apply = () => {
      const position = readPosition();
      const writtenBeat = position?.writtenBeat ?? null;
      const frame = resolveNaturalProgressFrame(items, writtenBeat);
      const activeProgress = new Map(frame.active.map(entry => [entry.id, entry.progress]));
      const waitingOpacity = new Map(frame.waiting.map(entry => [entry.id, entry.opacity]));

      items.forEach(item => {
        const bar = bars.get(item.id);
        const fill = fills.get(item.id);
        const progress = activeProgress.get(item.id);
        const barOpacity = progress !== undefined ? 1 : waitingOpacity.get(item.id) ?? null;
        if (bar && lastOpacity.get(item.id) !== barOpacity) {
          lastOpacity.set(item.id, barOpacity);
          if (barOpacity === null) {
            delete bar.dataset.visible;
            bar.style.removeProperty('--score-note-progress-opacity');
          } else {
            bar.dataset.visible = 'true';
            bar.style.setProperty('--score-note-progress-opacity', String(barOpacity));
          }
        }
        if (!fill) return;
        const nextProgress = progress ?? 0;
        if (Math.abs((lastProgress.get(item.id) ?? -1) - nextProgress) > 1e-3) {
          lastProgress.set(item.id, nextProgress);
          fill.setAttribute('width', String(item.width * nextProgress));
        }
        const state = progress !== undefined ? 'active' : 'next';
        if (lastState.get(item.id) !== state) {
          lastState.set(item.id, state);
          fill.dataset.state = state;
          if (bar) bar.dataset.state = state;
        }
      });
    };

    if (status === 'idle' || status === 'paused') {
      apply();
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
    }, apply);
  }, [items, readPosition, status]);

  if (items.length === 0) return null;

  return (
    <g className="score-note-progress" pointerEvents="none" aria-hidden="true">
      <defs>
        {items.map(item => (
          <clipPath key={`clip-${item.id}`} id={`${clipPrefix}-${item.index}`}>
            <rect
              x={-item.width / 2}
              y={0}
              width={item.width}
              height={item.height}
              rx={item.rx}
            />
          </clipPath>
        ))}
      </defs>
      {items.map(item => (
        <g
          key={item.id}
          className="score-note-progress__bar"
          transform={`translate(${item.x} ${item.top})`}
          data-note-progress-index={item.index}
          data-tone={item.tone}
          ref={node => {
            if (node) barRefs.current.set(item.id, node);
            else barRefs.current.delete(item.id);
          }}
        >
          <rect
            className="score-note-progress__track"
            x={-item.width / 2}
            y={0}
            width={item.width}
            height={item.height}
            rx={item.rx}
          />
          <g clipPath={`url(#${clipPrefix}-${item.index})`}>
            <rect
              ref={node => {
                if (node) {
                  if (!node.hasAttribute('width')) node.setAttribute('width', '0');
                  fillRefs.current.set(item.id, node);
                } else {
                  fillRefs.current.delete(item.id);
                }
              }}
              className="score-note-progress__fill"
              x={-item.width / 2}
              y={0}
              width={0}
              height={item.height}
            />
          </g>
          <rect
            className="score-note-progress__border"
            x={-item.width / 2}
            y={0}
            width={item.width}
            height={item.height}
            rx={item.rx}
          />
        </g>
      ))}
    </g>
  );
};

export const NaturalNoteProgress = React.memo(NaturalNoteProgressInner);
