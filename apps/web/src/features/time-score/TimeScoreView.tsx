import React, { useCallback, useMemo } from 'react';
import { RUNNING_CAT_BOTTOM_SPACE } from '@hh-jianpu/score-view';
import type { ScoreViewProps } from '@hh-jianpu/score-view';
import ScoreView from '../../components/ScoreView/ScoreView';
import type { TimeScoreAnnotations } from '../../services/playbackPreferences';
import { RHYTHM_DEPTH, RHYTHM_SPACE, RHYTHM_TOP_GAP, spaceAnnotations } from './annotations';
import { SOLFEGE_LIFT, timeScoreLayout } from './config';
import { RhythmCursor, ScoreAnnotations } from './ScoreAnnotations';
import { useSolfegeWidths } from './useSolfegeWidths';

interface TimeScoreViewProps extends ScoreViewProps {
  readonly annotations?: TimeScoreAnnotations;
}

const RHYTHM_CURSOR_OFFSET = RHYTHM_TOP_GAP + RHYTHM_DEPTH + 5;
const RHYTHM_CURSOR_SPACE = RHYTHM_CURSOR_OFFSET + RUNNING_CAT_BOTTOM_SPACE - RHYTHM_SPACE;

/** Lab 与正式简谱播放区共用同一套时值显示和跟谱游标。 */
export const TimeScoreView: React.FC<TimeScoreViewProps> = ({ annotations, ...props }) => {
  const { layoutMode, score, currentNoteIndex, activeNoteIndices, noteFontSize = 18, showDefaultTimeCursor = true } = props;
  const isTime = layoutMode === 'time';
  const showSolfege = isTime && Boolean(annotations?.solfege);
  const showRhythm = isTime && Boolean(annotations?.rhythm);
  const solfegeWidths = useSolfegeWidths(showSolfege);
  const timeLayout = useMemo(() => timeScoreLayout(showSolfege, solfegeWidths), [showSolfege, solfegeWidths]);
  const catBelowRhythm = showRhythm && showDefaultTimeCursor && Boolean(props.readPlaybackPosition);
  const layoutTransform = useCallback<NonNullable<ScoreViewProps['layoutTransform']>>(
    layout => spaceAnnotations(layout, showSolfege, showRhythm, catBelowRhythm ? RHYTHM_CURSOR_SPACE : 0, score, noteFontSize),
    [showSolfege, showRhythm, catBelowRhythm, score, noteFontSize],
  );
  const renderTimeCursor = useCallback<NonNullable<ScoreViewProps['renderTimeCursor']>>(
    (position, layout) => <RhythmCursor score={score} layout={layout} position={position} />,
    [score],
  );
  const renderOverlay = useCallback<NonNullable<ScoreViewProps['notationOverlay']>>(
    layout => <ScoreAnnotations layout={layout} noteFontSize={noteFontSize} score={score} showSolfege={showSolfege} showRhythm={showRhythm}
      widths={solfegeWidths} activeNotes={activeNoteIndices ?? [currentNoteIndex]} />,
    [score, showSolfege, solfegeWidths, showRhythm, activeNoteIndices, currentNoteIndex, noteFontSize],
  );

  return (
    <ScoreView {...props}
      noteLabelLift={showSolfege ? SOLFEGE_LIFT : props.noteLabelLift}
      layoutConfig={isTime ? timeLayout : props.layoutConfig}
      layoutTransform={showSolfege || showRhythm ? layoutTransform : props.layoutTransform}
      notationOverlay={showSolfege || showRhythm ? renderOverlay : props.notationOverlay}
      renderTimeCursor={showRhythm ? renderTimeCursor : props.renderTimeCursor}
      timeCursorBottomOffset={catBelowRhythm ? RHYTHM_CURSOR_OFFSET : props.timeCursorBottomOffset}
    />
  );
};
