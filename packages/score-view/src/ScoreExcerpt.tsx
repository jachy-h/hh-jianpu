import React from 'react';
import { createNoteMetrics, getMeasureTimeSignatures, type Score, type ScoreLayout } from '@hh-jianpu/core';
import MeasureView from './MeasureView.js';
import { createSlurSegments, createTieSegments } from './slur-segments.js';
import { createIntroSegments } from './intro-segments.js';
import { SCORE_COLORS } from './score-colors.js';

interface ScoreExcerptProps {
  readonly score: Score;
  readonly layout: ScoreLayout;
  readonly noteFontSize: number;
  readonly lineLimit?: number;
  readonly currentNoteIndex?: number;
}

export function ScoreExcerpt({ score, layout: visibleLayout, noteFontSize, lineLimit = visibleLayout.lines.length, currentNoteIndex = -1 }: ScoreExcerptProps) {
  const lines = visibleLayout.lines.slice(0, lineLimit);
  const strokeWidth = createNoteMetrics(noteFontSize).slur.strokeWidth;
  const signatures = getMeasureTimeSignatures(score.measures, score.metadata.timeSignature);
  const timeSignatures = new Map(score.measures.map((measure, index) => [measure.number, signatures[index]]));
  return (
    <>
      {lines.flatMap(line => [...line.measures, ...(line.secondaryMeasures ?? [])].map(measure => {
        const signature = timeSignatures.get(measure.measure.number);
        const differsFromInitial = signature !== undefined
          && (signature.beats !== score.metadata.timeSignature.beats || signature.beatValue !== score.metadata.timeSignature.beatValue);
        return React.createElement(MeasureView, {
          key: `${measure.voiceId}-${measure.measure.number}`, layout: measure, currentNoteIndex: currentNoteIndex, noteFontSize,
          timeSignature: signature,
          showTimeSignature: measure.voiceId !== 'lower' && (Boolean(measure.measure.timeSignatureChange)
            || (line.measures[0] === measure && differsFromInitial)),
          joinedRepeatStart: [...line.measures, ...(line.secondaryMeasures ?? [])].some(previous => previous.voiceId === measure.voiceId && previous.measure.number === measure.measure.number - 1 && previous.measure.combinedRepeat),
          joinedRepeatEnd: Boolean(measure.measure.combinedRepeat && [...line.measures, ...(line.secondaryMeasures ?? [])].some(next => next.voiceId === measure.voiceId && next.measure.number === measure.measure.number + 1 && next.measure.repeatStart)),
        });
      }))}
      {createSlurSegments(visibleLayout, noteFontSize).filter(segment => segment.line < lineLimit).map(segment => React.createElement('path', { key: `slur-${segment.voiceId}-${segment.group}-${segment.line}`, d: segment.path, fill: 'none', stroke: SCORE_COLORS.ink, strokeWidth }))}
      {createTieSegments(visibleLayout, noteFontSize).filter(segment => segment.line < lineLimit).map(segment => React.createElement('path', { key: `tie-${segment.voiceId}-${segment.group}-${segment.line}`, d: segment.path, fill: 'none', stroke: SCORE_COLORS.ink, strokeWidth }))}
      {createIntroSegments(visibleLayout, noteFontSize).filter(segment => segment.line < lineLimit).flatMap(segment => [
        React.createElement('path', { key: `${segment.voiceId}-intro-${segment.group}-${segment.line}-open`, d: segment.openPath, fill: 'none', stroke: SCORE_COLORS.ink, strokeWidth, strokeLinecap: 'round' }),
        React.createElement('path', { key: `${segment.voiceId}-intro-${segment.group}-${segment.line}-close`, d: segment.closePath, fill: 'none', stroke: SCORE_COLORS.ink, strokeWidth, strokeLinecap: 'round' }),
      ])}
    </>
  );
}
