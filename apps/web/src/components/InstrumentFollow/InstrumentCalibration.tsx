import { Button } from '../ui/shadcn';
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore, type FC } from 'react';
import type { PitchDetection } from '../../services/pitch';
import {
  assessCalibrationFrames,
  formatCalibrationOffset,
  formatCalibrationStability,
  formatCalibrationStepDeviation,
  formatDetectedPitch,
  inferInstrumentCalibration,
  type CalibrationObservation,
  type InstrumentCalibrationResult,
} from '../../utils/instrumentCalibration';
import {
  CALIBRATION_INSTRUMENTS,
  CALIBRATION_RULES,
  CALIBRATION_TEXT,
  type CalibrationInstrumentKind,
} from '../../utils/instrumentFollowConfig';
import { getDefaultFollowTuning, getFollowInstrument, getFollowTuning, type FollowTuning } from '../../utils/followInstruments';
import { followNotation, type FollowPitch } from '../../utils/instrumentFollow';
import { InstrumentDiagramCard } from './InstrumentDiagramCard';
import { createLiveStore, type LiveStore } from './liveStore';
import { usePitchMicrophone, type PitchMicrophoneController } from './usePitchMicrophone';

interface CalibrationLiveState {
  readonly midi: number | null;
  readonly frames: number;
  readonly status: 'waiting' | 'holding' | 'unstable';
}

const EMPTY_LIVE_STATE: CalibrationLiveState = { midi: null, frames: 0, status: 'waiting' };

type CalibrationNoticeKind = 'info' | 'warn';

interface CalibrationNotice {
  readonly kind: CalibrationNoticeKind;
  readonly text: string;
}

interface CalibrationLiveReadoutProps {
  readonly store: LiveStore<CalibrationLiveState>;
  readonly listening: boolean;
}

const CalibrationLiveReadout: FC<CalibrationLiveReadoutProps> = ({ store, listening }) => {
  const live = useSyncExternalStore(store.subscribe, store.getSnapshot, store.getSnapshot);
  const pitch = formatDetectedPitch(live.midi);
  const progress = listening && live.status === 'holding' && live.frames > 0
    ? Math.min(100, live.frames * 100 / CALIBRATION_RULES.stableFrameCount)
    : 0;
  const statusText = !listening
    ? CALIBRATION_TEXT.liveWaiting
    : live.midi === null
      ? CALIBRATION_TEXT.liveWaiting
      : live.status === 'unstable'
        ? CALIBRATION_TEXT.liveUnstable
        : live.frames > 0
          ? CALIBRATION_TEXT.holding(live.frames, CALIBRATION_RULES.stableFrameCount)
          : CALIBRATION_TEXT.waiting;
  return (
    <div className="calibration-live" aria-live="off">
      <div className="calibration-live-pitch">
        <span>实时音高</span>
        <strong>{listening && pitch ? pitch.text : '—'}</strong>
      </div>
      <div className="calibration-live-status" data-status={live.status}>
        <span>{statusText}</span>
        <div className="calibration-progress" aria-hidden="true">
          <i style={{ width: `${progress}%` }} />
        </div>
      </div>
    </div>
  );
};

interface InstrumentCalibrationProps {
  readonly instrument: CalibrationInstrumentKind;
}

/**
 * 定调模式：引导吹奏三个参考音，联合推断调、基准音与合并整体偏差。
 * 结果只存在本组件状态中，不写存储，也不影响其他模式；不读取当前选择的调。
 */
export const InstrumentCalibration: FC<InstrumentCalibrationProps> = ({ instrument }) => {
  const spec = CALIBRATION_INSTRUMENTS[instrument];
  const instrumentConfig = getFollowInstrument(instrument);
  const [observations, setObservationsState] = useState<readonly CalibrationObservation[]>([]);
  const [currentStep, setCurrentStepState] = useState(0);
  const [confirming, setConfirmingState] = useState(false);
  const [result, setResultState] = useState<InstrumentCalibrationResult | null>(null);
  const [notice, setNotice] = useState<CalibrationNotice | null>(null);
  const observationsRef = useRef<readonly CalibrationObservation[]>([]);
  const currentStepRef = useRef(0);
  const confirmingRef = useRef(false);
  const resultRef = useRef<InstrumentCalibrationResult | null>(null);
  const bufferRef = useRef<number[]>([]);
  // 采集后仍可能保持着上一个音；需松开或换音才允许为下一步累计稳定窗口。
  const captureGateRef = useRef<{ readonly midi: number } | null>(null);
  const gateGapRef = useRef(0);
  const storeRef = useRef<LiveStore<CalibrationLiveState>>();
  if (!storeRef.current) storeRef.current = createLiveStore(EMPTY_LIVE_STATE);
  const store = storeRef.current;
  const microphoneRef = useRef<PitchMicrophoneController | null>(null);

  const setObservations = useCallback((next: readonly CalibrationObservation[]) => {
    observationsRef.current = next;
    setObservationsState(next);
  }, []);
  const setCurrentStep = useCallback((next: number) => {
    currentStepRef.current = next;
    setCurrentStepState(next);
  }, []);
  const setConfirming = useCallback((next: boolean) => {
    confirmingRef.current = next;
    setConfirmingState(next);
  }, []);
  const setResult = useCallback((next: InstrumentCalibrationResult | null) => {
    resultRef.current = next;
    setResultState(next);
  }, []);

  const finishCapture = useCallback((stepIndex: number, midi: number, spreadCents: number) => {
    captureGateRef.current = { midi };
    gateGapRef.current = 0;
    const wasConfirming = confirmingRef.current;
    const nextObservation: CalibrationObservation = { stepIndex, midi, spreadCents };
    const nextObservations = wasConfirming
      ? [...observationsRef.current, nextObservation]
      : [...observationsRef.current.filter(item => item.stepIndex !== stepIndex), nextObservation];
    const inference = inferInstrumentCalibration(instrument, nextObservations, wasConfirming);

    if (inference.status === 'complete') {
      setObservations(nextObservations);
      setConfirming(false);
      setResult(inference.result);
      setNotice(null);
      microphoneRef.current?.stop();
      return;
    }

    if (inference.status === 'confirm') {
      setObservations(nextObservations);
      setConfirming(true);
      setCurrentStep(0);
      setNotice({ kind: 'warn', text: CALIBRATION_TEXT.confirm });
      return;
    }

    if (inference.status === 'retry') {
      // 复测时只保留原三步观测，丢弃本次复测样本，再让用户只重吹问题步骤。
      const base = wasConfirming ? observationsRef.current : nextObservations;
      setObservations(base.filter(item => item.stepIndex !== inference.stepIndex));
      setConfirming(false);
      setCurrentStep(inference.stepIndex);
      setNotice({
        kind: 'warn',
        text: inference.reason === 'unstable'
          ? CALIBRATION_TEXT.retryUnstable(inference.stepIndex + 1, inference.spreadCents ?? 0)
          : CALIBRATION_TEXT.retryInterval(inference.stepIndex + 1, Math.abs(inference.residualCents ?? 0)),
      });
      return;
    }

    setObservations(nextObservations);
    setConfirming(false);
    const nextStep = spec.steps.findIndex((_, index) => !nextObservations.some(item => item.stepIndex === index));
    if (nextStep >= 0) {
      setCurrentStep(nextStep);
      setNotice({ kind: 'info', text: CALIBRATION_TEXT.captured(stepIndex + 1, nextStep + 1) });
    }
  }, [instrument, setConfirming, setCurrentStep, setObservations, setResult, spec.steps]);

  const handleFrame = useCallback(({ midi }: PitchDetection) => {
    if (resultRef.current) return;
    if (midi === null) {
      if (captureGateRef.current) {
        gateGapRef.current += 1;
        if (gateGapRef.current >= CALIBRATION_RULES.releaseFrames) {
          captureGateRef.current = null;
          gateGapRef.current = 0;
        }
      }
      bufferRef.current = [];
      store.set({ midi: null, frames: 0, status: 'waiting' });
      return;
    }
    const gate = captureGateRef.current;
    if (gate) {
      if (Math.abs(midi - gate.midi) <= 0.5) {
        gateGapRef.current = 0;
        bufferRef.current = [];
        store.set({ midi, frames: 0, status: 'waiting' });
        return;
      }
      captureGateRef.current = null;
      gateGapRef.current = 0;
    }
    const previous = bufferRef.current;
    const last = previous[previous.length - 1];
    const base = last !== undefined && Math.abs(midi - last) > 0.5 ? [] : previous;
    const next = [...base, midi].slice(-CALIBRATION_RULES.stableFrameCount);
    bufferRef.current = next;
    const assessment = assessCalibrationFrames(next);
    if (assessment.status === 'unstable') {
      bufferRef.current = [midi];
      store.set({ midi, frames: 0, status: 'unstable' });
      return;
    }
    if (assessment.status === 'waiting') {
      store.set({ midi, frames: assessment.frames, status: 'holding' });
      return;
    }
    bufferRef.current = [];
    store.set({ midi: assessment.centerMidi ?? midi, frames: CALIBRATION_RULES.stableFrameCount, status: 'holding' });
    finishCapture(currentStepRef.current, assessment.centerMidi ?? midi, assessment.spreadCents ?? 0);
  }, [finishCapture, store]);

  const microphone = usePitchMicrophone({ onFrame: handleFrame, settleFrames: CALIBRATION_RULES.settleFrames });
  useEffect(() => {
    microphoneRef.current = microphone;
  }, [microphone]);

  useEffect(() => {
    if (microphone.state !== 'listening') {
      bufferRef.current = [];
      store.set(EMPTY_LIVE_STATE);
    }
  }, [microphone.state, store]);

  const resetCalibration = useCallback(() => {
    bufferRef.current = [];
    captureGateRef.current = null;
    gateGapRef.current = 0;
    setObservations([]);
    setConfirming(false);
    setCurrentStep(0);
    setResult(null);
    setNotice(null);
    store.set(EMPTY_LIVE_STATE);
  }, [setConfirming, setCurrentStep, setObservations, setResult, store]);

  const handleToggleMicrophone = () => {
    if (microphone.state === 'opening' || microphone.state === 'listening') {
      microphone.stop();
      return;
    }
    if (resultRef.current) resetCalibration();
    void microphone.start();
  };

  const capturedCount = new Set(observations.map(item => item.stepIndex)).size;
  const activeStepIndex = result ? spec.steps.length - 1 : currentStep;
  const activeStep = spec.steps[activeStepIndex];
  const referenceNote = useMemo<FollowPitch>(() => ({
    midi: activeStep.referenceMidi,
    notation: followNotation(activeStep.referenceMidi, spec.referenceKey),
  }), [activeStep.referenceMidi, spec.referenceKey]);
  // 指法图只用固定的相对参考指法，不显示也不读取页面当前选择的调。
  const referenceTuning = useMemo<FollowTuning>(() => ({
    ...getFollowTuning(getDefaultFollowTuning(instrument).id),
    key: spec.referenceKey,
    label: '参考指法',
    diagramName: `${instrumentConfig.label}参考指法`,
    detail: '按相对指法吹奏，实际调以检测结果为准',
    note: undefined,
  }), [instrument, instrumentConfig.label, spec.referenceKey]);

  const micActive = microphone.state === 'opening' || microphone.state === 'listening';
  const primaryLabel = microphone.state === 'opening'
    ? '取消'
    : microphone.state === 'listening'
      ? CALIBRATION_TEXT.stopMic
      : result
        ? CALIBRATION_TEXT.restart
        : observations.length > 0
          ? CALIBRATION_TEXT.continueMic
          : CALIBRATION_TEXT.startMic;

  return (
    <>
      <section className="instrument-stage follow-calibration" aria-labelledby="calibration-title">
        <header className="calibration-header">
          <div>
            <h2 id="calibration-title">定调</h2>
            <p>{CALIBRATION_TEXT.intro}</p>
          </div>
        </header>

        {result ? (
          <div className="calibration-result" role="status">
            <span className="calibration-result-kicker">{CALIBRATION_TEXT.complete}</span>
            <strong className="calibration-result-key">{result.keyLabel}</strong>
            <p className="calibration-result-base">{result.baseName} {result.basePitch}</p>
            <dl className="calibration-result-facts">
              <div>
                <dt>整体偏差（乐器 + 吹奏合并）</dt>
                <dd>{formatCalibrationOffset(result.offsetCents)}</dd>
              </div>
              <div>
                <dt>稳定度</dt>
                <dd>{formatCalibrationStability(result)}</dd>
              </div>
            </dl>
            <ol className="calibration-result-steps" aria-label="参考音记录">
              {result.steps.map(step => (
                <li key={step.stepIndex}>
                  <span>{step.title}</span>
                  <strong>{step.pitchLabel} · {formatCalibrationStepDeviation(step.deviationCents)}</strong>
                </li>
              ))}
            </ol>
            <p className="calibration-note">{CALIBRATION_TEXT.offsetNote}</p>
            <p className="calibration-note">{CALIBRATION_TEXT.noStoreNote}</p>
            <div className="calibration-actions">
              <Button variant="default" type="button" onClick={handleToggleMicrophone}>{CALIBRATION_TEXT.restart}</Button>
            </div>
          </div>
        ) : (
          <>
            <ol className="calibration-step-list" aria-label={CALIBRATION_TEXT.stepCount(capturedCount, spec.steps.length)}>
              {spec.steps.map((step, index) => {
                const done = observations.some(item => item.stepIndex === index);
                const current = index === currentStep;
                return (
                  <li key={step.title} data-done={done} data-current={current} aria-current={current ? 'step' : undefined}>
                    <span>{index + 1}</span>
                    <strong>{step.title.replace(/^第 \d+ 音 · /, '')}</strong>
                  </li>
                );
              })}
            </ol>
            <div className="calibration-guide">
              <span>{CALIBRATION_TEXT.stepTag(currentStep + 1)}{confirming ? ` · ${CALIBRATION_TEXT.confirm}` : ''}</span>
              <strong>{spec.steps[currentStep].title}</strong>
              <p>{spec.steps[currentStep].instruction}</p>
            </div>
            {notice && <p className="calibration-notice" data-kind={notice.kind} role="status">{notice.text}</p>}
            <CalibrationLiveReadout store={store} listening={microphone.state === 'listening'} />
            {microphone.state === 'error' && <p className="follow-tuner-error" role="alert">{microphone.error}</p>}
            <div className="calibration-actions">
              <Button variant="default" type="button" onClick={handleToggleMicrophone}>
                {primaryLabel}
              </Button>
              {!micActive && observations.length > 0 && (
                <Button variant="outline" type="button" onClick={resetCalibration}>{CALIBRATION_TEXT.restart}</Button>
              )}
            </div>
          </>
        )}
      </section>

      <InstrumentDiagramCard
        titleId="calibration-diagram-title"
        instrument={instrument}
        tuning={referenceTuning}
        title={`${instrumentConfig.cardTitle} · 定调参考`}
        note={referenceNote}
        busy
        practicing
        harmonicaCaption={`${instrumentConfig.label} · 参考吹吸孔位`}
        cardNote="这里不选择也不显示预设调，只按相对指法和实际吹奏判断；结果不会改动其他模式。"
      />
    </>
  );
};
