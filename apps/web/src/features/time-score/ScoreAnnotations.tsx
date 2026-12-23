import React, { useMemo } from 'react';
import { createNoteMetrics } from '@hh-jianpu/core';
import type { PlaybackPosition, Score, ScoreLayout } from '@hh-jianpu/core';
import { activeRhythmBeat, createRhythmMeasures, rhythmBallPosition, rhythmBeatDrawing, solfegeLabel, SOLFEGE_ROW_STEP } from './annotations';
import type { RhythmBeat } from './annotations';
import { SOLFEGE_ACTIVE_STROKE, SOLFEGE_FONT_SIZE, SOLFEGE_FONT_WEIGHT, SOLFEGE_LIFT } from './config';
import './annotations.css';

const RhythmBeatShape: React.FC<{ readonly beat: RhythmBeat }> = ({ beat }) => {
  const { path, arrows } = rhythmBeatDrawing(beat);
  return (
    <>
      <path d={path} />
      {arrows.map(arrow => (
        <polygon key={arrow.phase} points={arrow.points} className={arrow.rest ? 'solfege-rest' : undefined} />
      ))}
    </>
  );
};

interface RhythmCursorProps {
  readonly score: Score;
  readonly layout: ScoreLayout;
  readonly position: PlaybackPosition;
}

export const RhythmCursor: React.FC<RhythmCursorProps> = ({ score, layout, position }) => {
  const measures = useMemo(() => new Map(createRhythmMeasures(score, layout).map(measure => [measure.number, measure])), [score, layout]);
  const measure = measures.get(position.measureNumber);
  const beat = measure?.beats[activeRhythmBeat(measure, position)];
  if (!measure || !beat) return null;
  const point = rhythmBallPosition(beat, position.writtenBeat);

  return (
    <g className="solfege-rhythm" transform={`translate(0, ${measure.y})`} pointerEvents="none" aria-hidden="true">
      <g data-rhythm-current="" data-beat={beat.start}>
        <RhythmBeatShape beat={beat} />
      </g>
      <circle cx={point.x} cy={point.y} r={5.5} className="solfege-rhythm-ball" />
    </g>
  );
};

interface ScoreAnnotationsProps {
  readonly layout: ScoreLayout;
  readonly noteFontSize: number;
  readonly score: Score;
  readonly showSolfege: boolean;
  readonly showRhythm: boolean;
  readonly activeNotes: readonly number[];
}

export const ScoreAnnotations: React.FC<ScoreAnnotationsProps> = ({
  layout, noteFontSize, score, showSolfege, showRhythm, activeNotes,
}) => {
  const measures = useMemo(() => showRhythm ? createRhythmMeasures(score, layout) : [], [showRhythm, score, layout]);
  const labels = useMemo(() => {
    if (!showSolfege) return [];
    const normal = createNoteMetrics(noteFontSize);
    const grace = createNoteMetrics(Math.max(10, noteFontSize - 6));
    // 同一谱行内跨小节对齐，联谱的上下声部分别计算基线。
    return layout.lines.flatMap(line => [line.measures, line.secondaryMeasures ?? []].flatMap(row => {
      const notes = row.flatMap(measure => measure.notes.flatMap(({ note, index, x, y, compact }) => {
        if (note.type !== 'note') return [];
        const metrics = note.isGrace ? grace : compact ? createNoteMetrics(compact.fontSize) : normal;
        const octave = metrics.octaveDot;
        const top = Math.max(metrics.glyphTop,
          note.octave > 0 ? octave.upOffset + (note.octave - 1) * octave.step + octave.radius : 0,
          note.trillType ? metrics.trill.topOffset : 0,
          note.articulation === 'staccatissimo' ? metrics.articulation.topOffset : 0);
        return [{
          index, label: solfegeLabel(note),
          raised: compact?.raisedLabel,
          x: x + (note.isGrace ? normal.grace.offsetX : 0),
          top: y + (note.isGrace ? normal.grace.offsetY : 0) - top,
        }];
      }));
      if (!notes.length) return [];
      const baseline = Math.min(...notes.map(item => item.top)) - 3 - SOLFEGE_LIFT;
      return notes.map(item => ({ ...item, baseline: baseline - (item.raised ? SOLFEGE_ROW_STEP : 0) }));
    }));
  }, [layout, noteFontSize, showSolfege]);
  return (
    <g className="solfege-annotations" pointerEvents="none">
      {labels.map(({ index, x, baseline, label }) => {
        const active = activeNotes.includes(index);
        return (
          <text key={index} x={x} y={baseline} textAnchor="middle" fontSize={SOLFEGE_FONT_SIZE}
            fontWeight={SOLFEGE_FONT_WEIGHT} strokeWidth={active ? SOLFEGE_ACTIVE_STROKE : 2}
            className="solfege-syllable" data-current={active}>
            {label}
          </text>
        );
      })}
      <g aria-hidden="true">
        {measures.map(measure => (
          <g key={measure.number} transform={`translate(0, ${measure.y})`} className="solfege-rhythm">
            {measure.beats.map(beat => (
              <g key={beat.start} data-beat={beat.start}><RhythmBeatShape beat={beat} /></g>
            ))}
          </g>
        ))}
      </g>
    </g>
  );
};
