import React, { useEffect, useMemo, useRef, useState } from 'react';
import type { PlaybackPosition, PlaybackStatus, Score, ScoreLayout } from '@hh-jianpu/core';
import { activeRhythmBeat, createRhythmMeasures, rhythmBallPosition, rhythmBeatDrawing, solfegeLabel } from './annotations';
import type { RhythmBeat, RhythmMeasure } from './annotations';

interface RhythmLaneProps {
  readonly measures: readonly RhythmMeasure[];
  readonly status: PlaybackStatus;
  readonly readPosition: () => PlaybackPosition | null;
}

const RhythmLane: React.FC<RhythmLaneProps> = ({ measures, status, readPosition }) => {
  const byNumber = useMemo(() => new Map(measures.map(measure => [measure.number, measure])), [measures]);
  const [current, setCurrent] = useState<RhythmBeat>();
  const ballRef = useRef<SVGCircleElement>(null);
  useEffect(() => {
    const ball = ballRef.current;
    let frame = 0;
    let previous: RhythmBeat | undefined;
    const update = () => {
      const position = readPosition();
      const measure = position && byNumber.get(position.measureNumber);
      const beat = measure ? measure.beats[activeRhythmBeat(measure, position)] : undefined;
      if (beat !== previous) {
        previous = beat;
        setCurrent(beat);
      }
      // 逐帧移动小球，节奏线只在当前拍变化时重绘。
      if (ball && position && measure && beat) {
        const point = rhythmBallPosition(beat, position.writtenBeat);
        ball.setAttribute('transform', `translate(${point.x}, ${measure.y + point.y})`);
        ball.setAttribute('visibility', 'visible');
      } else {
        ball?.setAttribute('visibility', 'hidden');
      }
      if (status === 'playing') frame = requestAnimationFrame(update);
    };
    setCurrent(undefined);
    if (status !== 'idle') update();
    return () => cancelAnimationFrame(frame);
  }, [byNumber, readPosition, status]);

  return (
    <g aria-hidden="true">
      {measures.map(measure => (
        <g key={measure.number} transform={`translate(0, ${measure.y})`} className="solfege-rhythm">
          {measure.beats.map(beat => {
            const { path, arrows } = rhythmBeatDrawing(beat);
            return (
              <g key={beat.start} data-beat={beat.start} data-current={status !== 'idle' && current === beat}>
                <path d={path} />
                {arrows.map(arrow => <polygon key={arrow.phase} points={arrow.points}
                  className={arrow.rest ? 'solfege-rest' : undefined} />)}
              </g>
            );
          })}
        </g>
      ))}
      {status !== 'idle' && <circle ref={ballRef} r={5.5} className="solfege-rhythm-ball" visibility="hidden" />}
    </g>
  );
};

interface ScoreAnnotationsProps {
  readonly layout: ScoreLayout;
  readonly width: number;
  readonly height: number;
  readonly scoreOffset: number;
  readonly score: Score;
  readonly showSolfege: boolean;
  readonly showRhythm: boolean;
  readonly activeNotes: readonly number[];
  readonly status: PlaybackStatus;
  readonly readPosition: () => PlaybackPosition | null;
}

export const ScoreAnnotations: React.FC<ScoreAnnotationsProps> = ({
  layout, width, height, scoreOffset, score, showSolfege, showRhythm, activeNotes, status, readPosition,
}) => {
  const measures = useMemo(() => showRhythm ? createRhythmMeasures(score, layout) : [], [showRhythm, score, layout]);
  return (
    <svg width={width} height={height} className="solfege-annotations">
      <g transform={`translate(${scoreOffset}, 0)`}>
        {showSolfege && layout.lines.flatMap(line => [...line.measures, ...(line.secondaryMeasures ?? [])]
          .flatMap(measure => measure.notes.map(position => {
            const label = solfegeLabel(position.note);
            return label && <text key={position.index} x={position.x} y={measure.y - 8} textAnchor="middle"
              className="solfege-syllable" data-current={activeNotes.includes(position.index)}>{label}</text>;
          })))}
        {showRhythm && <RhythmLane measures={measures} status={status} readPosition={readPosition} />}
      </g>
    </svg>
  );
};
