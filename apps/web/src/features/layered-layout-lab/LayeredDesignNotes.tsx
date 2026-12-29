import React, { useMemo } from 'react';
import { LAYERED_COPY, LAYERED_LAYOUT_CONFIG } from './config';
import { getWidthComparison } from './layout';
import { formatCompactBeats, formatKValue, measureEndBeat } from './model';
import type { LayeredMeasure, LayeredScore } from './types';

export interface LayeredDesignNotesProps {
  readonly score: LayeredScore;
  readonly k: number;
  readonly measure: LayeredMeasure;
}

export const LayeredDesignNotes: React.FC<LayeredDesignNotesProps> = ({ score, k, measure }) => {
  const comparison = useMemo(() => getWidthComparison(score, k), [k, score]);
  const endBeat = measureEndBeat(measure);
  const measureEnd = measure.startBeat + measure.durationBeats;

  return (
    <section className="layered-notes" aria-label={LAYERED_COPY.notesAria}>
      <div className="layered-notes-head">
        <h2>设计说明</h2>
        <span className="layered-notes-badge">currentBeat 单一时钟</span>
      </div>
      <div className="layered-notes-grid">
        <article className="layered-note-card">
          <h3>{LAYERED_COPY.formulaTitle}</h3>
          <code className="layered-formula">width = max(minWidth, baseWidth × durationBeats<sup>k</sup>)</code>
          <p>
            当前 baseWidth = {LAYERED_LAYOUT_CONFIG.baseWidth}px，普通下限 = {LAYERED_LAYOUT_CONFIG.minWidth}px，
            半拍密集组下限 = {LAYERED_LAYOUT_CONFIG.denseGroupMinWidth}px；k = {formatKValue(k)}。
          </p>
        </article>
        <article className="layered-note-card">
          <h3>{LAYERED_COPY.ratioTitle}</h3>
          <p className="layered-note-metric">
            长音 {formatCompactBeats(comparison.longBeats)} 拍 {comparison.longWidth.toFixed(1)}px
            <span aria-hidden="true"> ÷ </span>
            密集组 {formatCompactBeats(comparison.denseBeats)} 拍 {comparison.denseWidth.toFixed(1)}px
            <span aria-hidden="true"> = </span>
            <strong>{comparison.ratio.toFixed(2)}×</strong>
          </p>
          <p>
            k = 1.00 时宽度比为 {comparison.linearRatio.toFixed(2)}×；全局总宽 {comparison.totalWidth.toFixed(0)}px
            （k = 1.00 为 {comparison.linearTotalWidth.toFixed(0)}px）。
          </p>
        </article>
        <article className="layered-note-card">
          <h3>{LAYERED_COPY.currentTitle}</h3>
          <p className="layered-note-metric">
            第 {measure.number} 小节 · 第 {formatCompactBeats(measure.startBeat)}–{formatCompactBeats(endBeat)} 拍
          </p>
          <p>
            {measure.title}，{measure.beatsPerBar}/{measure.beatUnit} 拍；小节内 0–{formatCompactBeats(measure.durationBeats)} 拍，
            末拍边界 {formatCompactBeats(measureEnd)} 拍。{LAYERED_COPY.currentDescription}
          </p>
        </article>
      </div>
      <p className="layered-notes-footer">{LAYERED_COPY.footerClockNote}</p>
    </section>
  );
};
