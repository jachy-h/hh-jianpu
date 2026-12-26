import { useNoiseLevel } from './NoiseLevel';
import { createToneGate } from '../../utils/toneGate';
import { Button } from '../ui/shadcn';
import {
  useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore,
  type FC,
} from 'react';
import type { Score } from '@hh-jianpu/core';
import type { PitchDetection } from '../../services/pitch';
import { formatDetectedPitch } from '../../utils/instrumentCalibration';
import {
  formatFollowPitch, followNotation, type FollowPitch,
} from '../../utils/instrumentFollow';
import {
  FOLLOW_GUIDE_RULES, FOLLOW_GUIDE_TEXT, SCORE_FOLLOW_RULES, SCORE_FOLLOW_TEXT, WHISTLE_TEXT,
} from '../../utils/instrumentFollowConfig';
import {
  EMPTY_FOLLOW_PITCH_GUIDE_STATE, IDLE_FOLLOW_PITCH_GUIDE, formatFollowPitchGuide,
  updateFollowPitchGuide, type FollowPitchGuide, type FollowPitchGuideState,
} from '../../utils/instrumentPitchGuide';
import {
  EMPTY_FOLLOW_DETECTOR_STATE, applyScoreFollowAction, consumeFollowPitchFrame,
  createScoreFollowProgress, getCurrentScoreFollowStep, updateScoreFollowProgress,
  type FollowDetectorState, type ScoreFollowAction, type ScoreFollowFeedback,
  type ScoreFollowProgress, type ScoreFollowStep,
} from '../../utils/instrumentScoreFollow';
import { getFollowInstrument, type FollowInstrumentKind, type FollowTuning } from '../../utils/followInstruments';
import ScoreView from '../ScoreView/ScoreView';
import { InstrumentDiagramCard } from './InstrumentDiagramCard';
import { JianpuNote } from './JianpuNote';
import { createLiveStore, type LiveStore } from './liveStore';
import { usePitchMicrophone, type PitchMicrophoneController } from './usePitchMicrophone';

interface FollowLiveState {
  readonly midi: number | null;
  readonly guide: FollowPitchGuide;
}

const EMPTY_FOLLOW_LIVE: FollowLiveState = { midi: null, guide: IDLE_FOLLOW_PITCH_GUIDE };

const FollowLiveReadout: FC<{ readonly store: LiveStore<FollowLiveState>; readonly listening: boolean }> = ({ store, listening }) => {
  const live = useSyncExternalStore(store.subscribe, store.getSnapshot, store.getSnapshot);
  const pitch = formatDetectedPitch(listening ? live.midi : null);
  const guideLabel = listening ? formatFollowPitchGuide(live.guide) : '';
  return (
    <div className="follow-live" aria-live="off">
      <span>{SCORE_FOLLOW_TEXT.detectedLabel}</span>
      <strong>{!listening ? SCORE_FOLLOW_TEXT.notListening : pitch ? pitch.text : SCORE_FOLLOW_TEXT.noneDetected}</strong>
      {guideLabel && <span className="follow-live-guide" data-direction={live.guide.direction}>{guideLabel}</span>}
    </div>
  );
};

import { PitchTrace, usePitchTrace } from './PitchTrace';
import { rangeOverlay } from './OctaveControl';

interface InstrumentScoreFollowProps {
  readonly onSetup?: () => void;
  readonly autoStart?: boolean;
  readonly summary?: string;
  readonly offset?: number;
  readonly skipped?: ReadonlySet<number>;
  readonly score: Score | null;
  readonly steps: readonly ScoreFollowStep[];
  readonly instrument: FollowInstrumentKind;
  readonly tuning: FollowTuning;
  readonly title: string;
  readonly secondaryVoice?: boolean;
}

interface LastVoiced {
  readonly midi: number;
  readonly energy: number;
}

/**
 * 跟练模式：麦克风识别吹奏音序并推进谱面高亮。
 * 不播放伴奏，不评分节奏；错音停住、漏音连续确认后跳转，并支持手动修正。
 */
export const InstrumentScoreFollow: FC<InstrumentScoreFollowProps> = ({
  score, steps, instrument, tuning, title, secondaryVoice = false, offset = 0, skipped, onSetup, autoStart, summary,
}) => {
  const instrumentConfig = getFollowInstrument(instrument);
  const hits = useRef(new Set<number>());
  const [progress, setProgressState] = useState<ScoreFollowProgress>(createScoreFollowProgress);
  const [feedback, setFeedback] = useState<ScoreFollowFeedback | null>(null);
  const [hasStarted, setHasStarted] = useState(false);
  const [pausedByHidden, setPausedByHidden] = useState(false);
  const progressRef = useRef(progress);
  const stepsRef = useRef(steps);
  const detectorRef = useRef<FollowDetectorState>(EMPTY_FOLLOW_DETECTOR_STATE);
  const guideStateRef = useRef<FollowPitchGuideState>(EMPTY_FOLLOW_PITCH_GUIDE_STATE);
  const lastVoicedRef = useRef<LastVoiced | null>(null);
  const microphoneRef = useRef<PitchMicrophoneController | null>(null);
  const storeRef = useRef<LiveStore<FollowLiveState>>();
  if (!storeRef.current) storeRef.current = createLiveStore(EMPTY_FOLLOW_LIVE);
  const store = storeRef.current;

  const setProgress = useCallback((next: ScoreFollowProgress) => {
    progressRef.current = next;
    setProgressState(next);
  }, []);

  useEffect(() => {
    stepsRef.current = steps;
  }, [steps]);

  const noise = useNoiseLevel('follow');
  const [gate] = useState(createToneGate);
  const { samples, add, clear } = usePitchTrace(4);
  const handleFrame = useCallback((frame: PitchDetection) => {
    const midi = gate.accept(frame, noise.level);
    const detection = { midi, rms: midi === null ? 0 : frame.rms };
    lastVoicedRef.current = detection.midi === null ? null : { midi: detection.midi, energy: detection.rms };
    const consumed = consumeFollowPitchFrame(
      detectorRef.current,
      { midi: detection.midi, energy: detection.rms },
      SCORE_FOLLOW_RULES,
    );
    detectorRef.current = consumed.state;

    const currentSteps = stepsRef.current;
    const cursorBefore = progressRef.current.cursor;
    const targetBefore = cursorBefore < currentSteps.length ? currentSteps[cursorBefore]?.midi ?? null : null;
    add(detection.midi === null || targetBefore === null ? null : detection.midi - targetBefore);
    const listeningNow = microphoneRef.current?.state === 'listening';
    const guideState = updateFollowPitchGuide(
      guideStateRef.current,
      { midi: detection.midi },
      targetBefore,
      listeningNow && targetBefore !== null,
      FOLLOW_GUIDE_RULES,
    );
    guideStateRef.current = guideState;

    if (consumed.event && cursorBefore < currentSteps.length) {
      const next = updateScoreFollowProgress(progressRef.current, currentSteps, consumed.event, SCORE_FOLLOW_RULES);
      if (next.progress.cursor > cursorBefore) {
        hits.current.add(next.progress.cursor - 1);
        if (next.progress.cursor > cursorBefore + 1 && progressRef.current.pending) hits.current.add(next.progress.cursor - 2);
      }
      progressRef.current = next.progress;
      setProgressState(next.progress);
      setFeedback(next.feedback);
      if (next.feedback.kind === 'complete') {
        microphoneRef.current?.stop();
        guideStateRef.current = EMPTY_FOLLOW_PITCH_GUIDE_STATE;
        store.set(EMPTY_FOLLOW_LIVE);
        return;
      }
    }
    store.set({ midi: detection.midi, guide: guideState.guide });
  }, [store, add, gate, noise.level]);

  const microphone = usePitchMicrophone({
    onFrame: handleFrame, fastMonitor: true, settleFrames: 0,
    minCorrelation: noise.minCorrelation, maxFrequency: 2500,
  });
  useEffect(() => {
    microphoneRef.current = microphone;
  }, [microphone]);

  // 换曲或步骤变化：停止采集、清空进度和读数。
  useEffect(() => {
    const currentMicrophone = microphoneRef.current;
    if (currentMicrophone?.state === 'listening' || currentMicrophone?.state === 'opening') currentMicrophone.stop();
    detectorRef.current = EMPTY_FOLLOW_DETECTOR_STATE;
    guideStateRef.current = EMPTY_FOLLOW_PITCH_GUIDE_STATE;
    lastVoicedRef.current = null;
    store.set(EMPTY_FOLLOW_LIVE);
    clear();
    hits.current.clear();
    setProgress(createScoreFollowProgress());
    setFeedback(null);
    setHasStarted(false);
    setPausedByHidden(false);
  }, [setProgress, steps, store, clear]);

  useEffect(() => {
    if (microphone.state === 'listening') return;
    detectorRef.current = EMPTY_FOLLOW_DETECTOR_STATE;
    guideStateRef.current = EMPTY_FOLLOW_PITCH_GUIDE_STATE;
    lastVoicedRef.current = null;
    store.set(EMPTY_FOLLOW_LIVE);
    if (microphone.state === 'idle'
      && progressRef.current.cursor < stepsRef.current.length
      && typeof document !== 'undefined'
      && document.visibilityState === 'hidden') {
      setPausedByHidden(true);
    }
  }, [microphone.state, store]);

  useEffect(() => {
    if (!autoStart || !steps.length) return;
    let cancelled = false;
    queueMicrotask(() => {
      if (cancelled) return;
      setHasStarted(true);
      void microphoneRef.current?.start();
    });
    return () => { cancelled = true; };
  }, [autoStart, steps]);

  const handleToggleMicrophone = () => {
    if (microphone.state === 'opening' || microphone.state === 'listening') {
      microphone.stop();
      return;
    }
    if (onSetup && !hasStarted) { onSetup(); return; }
    if (steps.length === 0) return;
    setHasStarted(true);
    setPausedByHidden(false);
    setFeedback(null);
    void microphone.start();
  };

  const handleAction = (action: ScoreFollowAction) => {
    clear();
    const next = applyScoreFollowAction(progressRef.current, action, stepsRef.current.length);
    for (const index of hits.current) if (index >= next.cursor) hits.current.delete(index);
    setProgress(next);
    setFeedback(null);
    const listening = microphoneRef.current?.state === 'listening';
    const lastVoiced = lastVoicedRef.current;
    guideStateRef.current = EMPTY_FOLLOW_PITCH_GUIDE_STATE;
    store.set({ midi: listening ? lastVoiced?.midi ?? null : null, guide: IDLE_FOLLOW_PITCH_GUIDE });
    // 保持采集时，把当前正吹的音当作已起音，避免同音或手动跳过被立刻再次命中。
    detectorRef.current = listening && lastVoiced
      ? {
        ...EMPTY_FOLLOW_DETECTOR_STATE,
        activeMidi: Math.round(lastVoiced.midi),
        activePeakEnergy: lastVoiced.energy,
      }
      : EMPTY_FOLLOW_DETECTOR_STATE;
    if (action === 'restart' && !listening) {
      setHasStarted(false);
      setPausedByHidden(false);
    }
    if (next.cursor >= stepsRef.current.length && (listening || microphoneRef.current?.state === 'opening')) {
      microphoneRef.current?.stop();
    }
  };

  const completed = steps.length > 0 && progress.cursor >= steps.length;
  const targetStep = getCurrentScoreFollowStep(steps, progress);
  const listening = microphone.state === 'listening';
  const opening = microphone.state === 'opening';
  const scoreKey = score?.metadata.key ?? 'C';
  const unavailableMessage = score === null
    ? SCORE_FOLLOW_TEXT.parseFallback
    : steps.length === 0 ? (summary ? '没有可跟练的音符，请重新设置调号或音符范围。' : skipped?.size ? '没有可评分的音符，请调整八度或调号。' : SCORE_FOLLOW_TEXT.noSteps) : null;

  const targetPitch = useMemo<FollowPitch | null>(() => targetStep ? {
    midi: targetStep.midi,
    notation: targetStep.notation,
  } : null, [targetStep]);
  const currentNoteIndex = completed || targetStep === null ? -1 : targetStep.index;

  let statusKind: 'idle' | 'listening' | 'advance' | 'pending' | 'mismatch' | 'complete' | 'paused' = 'idle';
  let statusText: string | null = SCORE_FOLLOW_TEXT.waitingStart;
  if (completed) {
    statusKind = 'complete';
    statusText = SCORE_FOLLOW_TEXT.complete;
  } else if (listening) {
    if (feedback?.kind === 'mismatch') {
      statusKind = 'mismatch';
      statusText = null;
    } else if (feedback?.kind === 'pending') {
      statusKind = 'pending';
      statusText = SCORE_FOLLOW_TEXT.pending(feedback.candidateStepIndex + 1);
    } else if (feedback?.kind === 'advance') {
      statusKind = 'advance';
      statusText = SCORE_FOLLOW_TEXT.advance(feedback.stepIndex + 1);
    } else {
      statusKind = 'listening';
      statusText = SCORE_FOLLOW_TEXT.listening;
    }
  } else if (opening) {
    statusKind = 'listening';
    statusText = SCORE_FOLLOW_TEXT.opening;
  } else if (hasStarted) {
    statusKind = 'paused';
    statusText = pausedByHidden ? SCORE_FOLLOW_TEXT.stoppedByHidden : SCORE_FOLLOW_TEXT.paused;
  }

  const primaryLabel = opening ? '取消' : listening ? SCORE_FOLLOW_TEXT.stopMic : hasStarted ? '继续跟练' : SCORE_FOLLOW_TEXT.startMic;

  return (
    <>
      <section className="instrument-stage instrument-follow-sheet follow-score-sheet" aria-labelledby="follow-score-title">

        <div className="follow-score-header">
          <h2 id="follow-score-title">{title}</h2>
          {summary && <div>{summary} <Button variant="ghost" onClick={()=>{ microphone.stop(); onSetup?.(); }}>重新设置</Button></div>}
          {completed && <p role="status">命中率 {Math.round(100 * hits.current.size / steps.length)}% · {hits.current.size} / {steps.length}（跳过的可演奏音计为未命中）</p>}
          {secondaryVoice && <p className="instrument-follow-note">{SCORE_FOLLOW_TEXT.secondaryVoice}</p>}
          <p className="follow-intro">{SCORE_FOLLOW_TEXT.intro}</p>
        </div>

        {unavailableMessage ? (
          <>
            {onSetup && !summary && <Button variant="default" onClick={onSetup}>开始跟练</Button>}
            <p className="follow-feedback" data-kind="error" role="alert">{unavailableMessage}</p>
            {score && (
              <div className="instrument-follow-score">
                <ScoreView
                  notationOverlay={skipped && rangeOverlay(skipped)}
                  score={score}
                  currentNoteIndex={currentNoteIndex}
                  measuresPerLine={2}
                  compactHeader
                  isPlaying={false}
                  followResumeDelayMs={1800}
                />
              </div>
            )}
          </>
        ) : (
          <>
            <div className="follow-hud">
              <div className="follow-status-panel">
                {microphone.state === 'error' && <p className="follow-tuner-error" role="alert">{microphone.error}</p>}
                <div className="follow-feedback" data-kind={statusKind} role="status" aria-live="polite">
                  {statusKind === 'mismatch' && feedback?.kind === 'mismatch' && targetStep ? (
                    <>
                      <strong>{SCORE_FOLLOW_TEXT.mismatch}</strong>
                      <p className="follow-mismatch-detail">
                        <span>听到</span>
                        <JianpuNote note={followNotation(feedback.detectedMidi - 12 * offset, scoreKey)} />
                        <strong>{formatFollowPitch(feedback.detectedMidi)}</strong>
                        <span>· 目标</span>
                        <JianpuNote note={targetStep.notation} />
                        <strong>{targetStep.pitch}</strong>
                      </p>
                      {feedback.octaveShift !== 0 && (
                        <p className="follow-octave-hint">
                          {feedback.octaveShift > 0 ? SCORE_FOLLOW_TEXT.octaveHigh : SCORE_FOLLOW_TEXT.octaveLow}
                          {`（${feedback.octaveShift > 0 ? '高' : '低'} ${Math.abs(feedback.octaveShift)} 个八度）`}
                        </p>
                      )}
                    </>
                  ) : <strong>{statusText}</strong>}
                </div>
                <div className="follow-target-row">
                  <div className="follow-target">
                    {targetStep ? (
                      <>
                        <span>{SCORE_FOLLOW_TEXT.targetLabel}</span>
                        <JianpuNote note={targetStep.notation} />
                        <strong>{targetStep.pitch}</strong>
                      </>
                    ) : <strong>{SCORE_FOLLOW_TEXT.complete}</strong>}
                  </div>
                  <span className="follow-progress-text">
                    {SCORE_FOLLOW_TEXT.progress(Math.min(progress.cursor + 1, steps.length), steps.length)}
                  </span>
                  <FollowLiveReadout store={store} listening={listening} />
                </div>
              </div>

              <div className="follow-controls" role="group" aria-label="跟练控制">
                {!completed && (
                  <Button variant="default" type="button" onClick={handleToggleMicrophone}>{primaryLabel}</Button>
                )}
                <Button variant={completed ? 'default' : 'outline'} type="button" onClick={() => handleAction('restart')}>
                  {SCORE_FOLLOW_TEXT.restart}
                </Button>
                <Button variant="outline" type="button" disabled={progress.cursor === 0} onClick={() => handleAction('previous')}>
                  {SCORE_FOLLOW_TEXT.previous}
                </Button>
                <Button variant="outline" type="button" disabled={completed} onClick={() => handleAction('next')}>
                  {SCORE_FOLLOW_TEXT.skip}
                </Button>
              </div>
            </div>

            {score && (
              <div className="instrument-follow-score">
                <ScoreView
                  notationOverlay={skipped && rangeOverlay(skipped)}
                  score={score}
                  currentNoteIndex={currentNoteIndex}
                  measuresPerLine={2}
                  compactHeader
                  isPlaying={listening && !completed}
                  followResumeDelayMs={1800}
                />
              </div>
            )}
            <p className="follow-hint">{SCORE_FOLLOW_TEXT.offsetHint} {SCORE_FOLLOW_TEXT.sameNoteRetrigger} {FOLLOW_GUIDE_TEXT.hint}</p>
          </>
        )}
      </section>

      <aside className="follow-side">
        {noise.control}
        <LiveTrace store={store} samples={samples} target={targetStep?.midi ?? steps[steps.length-1]?.midi ?? 60}/>
      <InstrumentDiagramCard offset={offset}
        titleId="follow-diagram-title"
        instrument={instrument}
        tuning={tuning}
        title={instrument === 'harmonica' ? '口琴指法' : instrument === 'whistle' ? `${instrumentConfig.cardTitle} · 跟练` : `${instrumentConfig.cardTitle} · 跟练指法`}
        note={targetPitch}
        busy
        practicing
        whistleTargetPitch={targetStep?.pitch ?? null}
        emptyText={completed ? SCORE_FOLLOW_TEXT.complete : '当前没有可显示的指法。'}
        cardNote={instrument === 'whistle' ? WHISTLE_TEXT.noApplyHint : SCORE_FOLLOW_TEXT.calibrationHint}
      />
      </aside>
    </>
  );
};

function LiveTrace({store, samples, target}: { store: LiveStore<FollowLiveState>; samples: ReturnType<typeof usePitchTrace>['samples']; target: number }) {
  useSyncExternalStore(store.subscribe,store.getSnapshot,store.getSnapshot);
  return <PitchTrace seconds={4} points={samples.current} target={target}/>;
}
