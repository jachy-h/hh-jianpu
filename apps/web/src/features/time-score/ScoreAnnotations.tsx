import React, { useMemo } from 'react';
import { createNoteMetrics } from '@hh-jianpu/core';
import type { PlaybackPosition, Score, ScoreLayout } from '@hh-jianpu/core';
import { activeRhythmBeat, createRhythmMeasures, rhythmBallPosition, rhythmBeatDrawing, solfegeLabel } from './annotations';
import type { RhythmBeat } from './annotations';
import { SOLFEGE_LIFT } from './config';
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
  const noteMetrics = useMemo(() => createNoteMetrics(noteFontSize), [noteFontSize]);
  const graceMetrics = useMemo(() => createNoteMetrics(Math.max(10, noteFontSize - 6)), [noteFontSize]);
  return (
    <g className="solfege-annotations" pointerEvents="none">
      {showSolfege && layout.lines.flatMap(line => [...line.measures, ...(line.secondaryMeasures ?? [])]
        .flatMap(measure => measure.notes.map(position => {
          const { note, x, y } = position;
          if (note.type !== 'note') return null;
          const metrics = note.isGrace ? graceMetrics : noteMetrics;
          const octave = metrics.octaveDot;
          // 唱名贴近数字，避开八度点与奏法，圆滑线可穿过唱名所在区域。
          const top = Math.max(metrics.glyphTop,
            note.octave > 0 ? octave.upOffset + (note.octave - 1) * octave.step + octave.radius : 0,
            note.trillType ? metrics.trill.topOffset : 0,
            note.articulation === 'staccatissimo' ? metrics.articulation.topOffset : 0);
          return <text key={position.index}
            x={x + (note.isGrace ? noteMetrics.grace.offsetX : 0)}
            y={y + (note.isGrace ? noteMetrics.grace.offsetY : 0) - top - 3 - SOLFEGE_LIFT}
            textAnchor="middle" className="solfege-syllable" data-current={activeNotes.includes(position.index)}>
            {solfegeLabel(note)}
          </text>;
        })))}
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
