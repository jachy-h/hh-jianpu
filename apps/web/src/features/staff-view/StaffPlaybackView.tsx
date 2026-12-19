import { Button } from '../../components/ui/shadcn';
import React, { useCallback, useMemo, useSyncExternalStore } from 'react';
import type { Score, ScoreLayout } from '@hh-jianpu/core';
import { ScoreView } from '@hh-jianpu/score-view';
import type { ScoreViewProps } from '@hh-jianpu/score-view';
import CombinedStaffLane from './CombinedStaffLane';
import { applyCombinedLayout, applyStaffOnlyLayout } from './combined-layout';
import type { StaffModel } from './model';

interface StaffPlaybackViewProps extends Omit<ScoreViewProps, 'score' | 'layoutMode' | 'layoutTransform' | 'systemOverlay'> {
  readonly score: Score;
  readonly staffModel: StaffModel;
  /** staff：只显示五线谱；both：五线谱+简谱时值对齐。 */
  readonly mode: 'staff' | 'both';
  /** 仅单独五线谱时显示的简谱数字提示。 */
  readonly compare?: boolean;
  readonly onStaffReady: (ready: boolean) => void;
  readonly onStaffError?: () => void;
  readonly onSwitchToJianpu?: () => void;
}

const noopSubscribe = () => () => undefined;
const falseSnapshot = () => false;

/** 正式播放页的五线谱 / 五线谱+简谱视图，由 EditorPage 懒加载。 */
const StaffPlaybackView: React.FC<StaffPlaybackViewProps> = (props) => {
  const {
    score, staffModel, mode, compare = false, onStaffReady, onStaffError, onSwitchToJianpu,
    activeNoteIndices, currentNoteIndex, loopSelection, onMeasureClick, onMeasureLongPress,
    pitchOverlay, ...rest
  } = props;
  const layoutTransform = useMemo(
    () => (base: ScoreLayout) => (
      mode === 'both'
        ? applyCombinedLayout(base, staffModel)
        : applyStaffOnlyLayout(base, staffModel, compare)
    ),
    [mode, staffModel, compare],
  );
  const activeIndices = useMemo(() => {
    if (activeNoteIndices && activeNoteIndices.length > 0) return activeNoteIndices;
    return currentNoteIndex >= 0 ? [currentNoteIndex] : [];
  }, [activeNoteIndices, currentNoteIndex]);
  const systemOverlay = useCallback((context: {
    readonly layout: ScoreLayout;
    readonly width: number;
    readonly height: number;
    readonly scoreOffset: number;
  }) => (
    <CombinedStaffLane
      model={staffModel}
      layout={context.layout}
      scoreOffset={context.scoreOffset}
      activeIndices={activeIndices}
      loopSelection={loopSelection ?? null}
      onMeasureClick={onMeasureClick}
      onMeasureLongPress={onMeasureLongPress}
      compare={mode === 'staff' ? compare : false}
      onReady={onStaffReady}
      onError={onStaffError}
    />
  ), [staffModel, activeIndices, loopSelection, onMeasureClick, onMeasureLongPress, mode, compare, onStaffReady, onStaffError]);
  const subscribe = useCallback(
    (listener: () => void) => pitchOverlay ? pitchOverlay.subscribe(listener) : noopSubscribe(),
    [pitchOverlay],
  );
  const getSnapshot = useCallback(() => pitchOverlay?.getSnapshot().active ?? false, [pitchOverlay]);
  const pitchActive = useSyncExternalStore(subscribe, getSnapshot, falseSnapshot);

  return (
    <div className="staff-formal">
      <ScoreView
        {...rest}
        score={score}
        pitchOverlay={pitchOverlay}
        activeNoteIndices={activeNoteIndices}
        currentNoteIndex={currentNoteIndex}
        loopSelection={loopSelection}
        onMeasureClick={onMeasureClick}
        onMeasureLongPress={onMeasureLongPress}
        layoutMode="time"
        layoutTransform={layoutTransform}
        systemOverlay={systemOverlay}
        hideNotation={mode === 'staff'}
      />
      {mode === 'staff' && pitchActive && onSwitchToJianpu && (
        <div className="staff-notice" role="status">
          <span>录音音高线仅在简谱中显示</span>
          <Button variant="unstyled" size={null} type="button" onClick={onSwitchToJianpu}>切回简谱</Button>
        </div>
      )}
    </div>
  );
};

export default StaffPlaybackView;
