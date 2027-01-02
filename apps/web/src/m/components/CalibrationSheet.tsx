import React, { useCallback, useEffect, useRef, useState } from 'react';
import type { PitchDetection } from '../../services/pitch';
import { usePitchMicrophone } from '../../components/InstrumentFollow/usePitchMicrophone';
import {
  assessCalibrationFrames,
  formatCalibrationOffset,
  formatCalibrationStability,
  formatCalibrationStepDeviation,
  formatDetectedPitch,
} from '../../utils/instrumentCalibration';
import { CALIBRATION_RULES } from '../../utils/instrumentFollowConfig';
import { Select } from '../../components/ui/Select';
import {
  getMDefaultInstrumentKey,
  getMInstrument,
  M_CALIBRATION_STEPS,
  M_CALIBRATION_TEXT,
  M_INSTRUMENTS,
  M_INSTRUMENT_KEYS,
} from '../config';
import { inferMCalibration, matchMCalibrationPitch, type MCalibrationObservation, type MCalibrationResult } from '../calibration';
import type { MInstrumentCalibration, MInstrumentId, MInstrumentKey } from '../types';
import { Button, Icon, Sheet } from '../ui';

interface CalibrationLiveState {
  readonly midi: number | null;
  readonly frames: number;
  readonly status: 'waiting' | 'holding' | 'unstable';
}

const EMPTY_LIVE_STATE: CalibrationLiveState = { midi: null, frames: 0, status: 'waiting' };

interface CalibrationNotice {
  readonly kind: 'info' | 'warn';
  readonly text: string;
}

export interface CalibrationPanelProps {
  readonly tone: 'light' | 'dark';
  readonly initialInstrumentId: MInstrumentId;
  readonly initialKey: MInstrumentKey;
  readonly onClose: () => void;
  readonly onSaved: (calibration: MInstrumentCalibration) => void;
}

export interface CalibrationSheetProps extends CalibrationPanelProps {
  readonly open: boolean;
}

/**
 * M 站音准测评：先选择乐器和调，再演奏 1、3、5 三个参考音校准音准偏差。
 * 校准完成后立即通过 onSaved 保存为默认乐器及其属性。
 * 同一面板同时用于曲谱播放页的测评弹层与小工具页。
 */
export const CalibrationPanel: React.FC<CalibrationPanelProps> = ({
  tone, initialInstrumentId, initialKey, onClose, onSaved,
}) => {
  const [instrumentId, setInstrumentId] = useState<MInstrumentId>(initialInstrumentId);
  const [key, setKey] = useState<MInstrumentKey>(initialKey);
  const [observations, setObservationsState] = useState<readonly MCalibrationObservation[]>([]);
  const [currentStep, setCurrentStepState] = useState(0);
  const [result, setResultState] = useState<MCalibrationResult | null>(null);
  const [showGuide, setShowGuide] = useState(false);
  const [notice, setNotice] = useState<CalibrationNotice | null>(null);
  const [live, setLive] = useState<CalibrationLiveState>(EMPTY_LIVE_STATE);
  const observationsRef = useRef<readonly MCalibrationObservation[]>([]);
  const currentStepRef = useRef(0);
  const resultRef = useRef<MCalibrationResult | null>(null);
  const savedResultRef = useRef(false);
  const bufferRef = useRef<number[]>([]);
  const captureGateRef = useRef<{ readonly midi: number } | null>(null);
  const gateGapRef = useRef(0);
  const microphoneRef = useRef<ReturnType<typeof usePitchMicrophone> | null>(null);

  const setObservations = useCallback((next: readonly MCalibrationObservation[]) => {
    observationsRef.current = next;
    setObservationsState(next);
  }, []);
  const setCurrentStep = useCallback((next: number) => {
    currentStepRef.current = next;
    setCurrentStepState(next);
  }, []);
  const setResult = useCallback((next: MCalibrationResult | null) => {
    resultRef.current = next;
    setResultState(next);
  }, []);

  const resetCapture = useCallback(() => {
    bufferRef.current = [];
    captureGateRef.current = null;
    gateGapRef.current = 0;
    savedResultRef.current = false;
    setObservations([]);
    setCurrentStep(0);
    setResult(null);
    setNotice(null);
    setLive(EMPTY_LIVE_STATE);
  }, [setCurrentStep, setObservations, setResult]);

  const finishCapture = useCallback((stepIndex: number, midi: number, spreadCents: number) => {
    captureGateRef.current = { midi };
    gateGapRef.current = 0;
    bufferRef.current = [];
    const step = M_CALIBRATION_STEPS[stepIndex];
    if (!step) return;
    const match = matchMCalibrationPitch(key, stepIndex, midi);
    if (!match.ok) {
      setNotice({
        kind: 'warn',
        text: M_CALIBRATION_TEXT.wrongNote(stepIndex + 1, key, step.degree, match.detectedPitch),
      });
      return;
    }

    const nextObservation: MCalibrationObservation = { stepIndex, midi, spreadCents };
    const nextObservations = [
      ...observationsRef.current.filter(item => item.stepIndex !== stepIndex),
      nextObservation,
    ];
    const inference = inferMCalibration(key, nextObservations);

    if (inference.status === 'complete') {
      setObservations(nextObservations);
      setResult(inference.result);
      setNotice(null);
      microphoneRef.current?.stop();
      return;
    }

    if (inference.status === 'retry') {
      const base = nextObservations.filter(item => item.stepIndex !== inference.stepIndex);
      setObservations(base);
      setCurrentStep(inference.stepIndex);
      if (inference.reason === 'unstable') {
        setNotice({ kind: 'warn', text: M_CALIBRATION_TEXT.retryUnstable(inference.stepIndex + 1, inference.spreadCents ?? 0) });
      } else if (inference.reason === 'interval') {
        setNotice({ kind: 'warn', text: M_CALIBRATION_TEXT.retryInterval(inference.stepIndex + 1, Math.abs(inference.residualCents ?? 0)) });
      } else {
        const retryStep = M_CALIBRATION_STEPS[inference.stepIndex];
        setNotice({
          kind: 'warn',
          text: M_CALIBRATION_TEXT.wrongNote(inference.stepIndex + 1, key, retryStep?.degree ?? step.degree, formatDetectedPitch(midi)?.pitch ?? '—'),
        });
      }
      return;
    }

    setObservations(nextObservations);
    const nextStep = M_CALIBRATION_STEPS.findIndex((_, index) => !nextObservations.some(item => item.stepIndex === index));
    if (nextStep >= 0) {
      setCurrentStep(nextStep);
      setNotice({ kind: 'info', text: M_CALIBRATION_TEXT.captured(stepIndex + 1, nextStep + 1) });
    }
  }, [key, setCurrentStep, setObservations, setResult]);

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
      setLive(previous => previous.midi === null && previous.status === 'waiting' ? previous : EMPTY_LIVE_STATE);
      return;
    }
    const gate = captureGateRef.current;
    if (gate) {
      if (Math.abs(midi - gate.midi) <= 0.5) {
        gateGapRef.current = 0;
        bufferRef.current = [];
        setLive(previous => previous.midi === midi && previous.frames === 0 && previous.status === 'waiting' ? previous : { midi, frames: 0, status: 'waiting' });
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
      setLive({ midi, frames: 0, status: 'unstable' });
      return;
    }
    if (assessment.status === 'waiting') {
      setLive({ midi, frames: assessment.frames, status: 'holding' });
      return;
    }
    bufferRef.current = [];
    const center = assessment.centerMidi ?? midi;
    setLive({ midi: center, frames: CALIBRATION_RULES.stableFrameCount, status: 'holding' });
    finishCapture(currentStepRef.current, center, assessment.spreadCents ?? 0);
  }, [finishCapture]);

  const microphone = usePitchMicrophone({ onFrame: handleFrame, settleFrames: CALIBRATION_RULES.settleFrames });
  useEffect(() => {
    microphoneRef.current = microphone;
  }, [microphone]);

  useEffect(() => {
    if (microphone.state !== 'listening') {
      bufferRef.current = [];
      setLive(EMPTY_LIVE_STATE);
    }
  }, [microphone.state]);

  useEffect(() => {
    if (!result || savedResultRef.current) return;
    savedResultRef.current = true;
    onSaved({
      instrumentId,
      key,
      offsetCents: result.offsetCents,
      stabilityCents: result.stabilityCents,
      consistencyCents: result.consistencyCents,
      calibratedAt: Date.now(),
      steps: result.steps,
    });
  }, [instrumentId, key, onSaved, result]);

  const handleInstrumentChange = (next: MInstrumentId) => {
    if (next === instrumentId) return;
    microphone.stop();
    setInstrumentId(next);
    setKey(getMDefaultInstrumentKey(next));
    resetCapture();
    setShowGuide(false);
  };

  const handleKeyChange = (next: MInstrumentKey) => {
    if (next === key) return;
    microphone.stop();
    setKey(next);
    resetCapture();
    setShowGuide(false);
  };

  const handleToggleMicrophone = () => {
    if (microphone.state === 'opening' || microphone.state === 'listening') {
      microphone.stop();
      return;
    }
    if (resultRef.current) resetCapture();
    setShowGuide(true);
    void microphone.start();
  };

  const capturedCount = new Set(observations.map(item => item.stepIndex)).size;
  const activeStep = M_CALIBRATION_STEPS[result ? M_CALIBRATION_STEPS.length - 1 : currentStep];
  const livePitch = formatDetectedPitch(live.midi);
  const listening = microphone.state === 'listening';
  const progress = listening && live.status === 'holding' && live.frames > 0
    ? Math.min(100, live.frames * 100 / CALIBRATION_RULES.stableFrameCount)
    : 0;
  const liveStatus = !listening
    ? M_CALIBRATION_TEXT.waiting
    : live.midi === null
      ? M_CALIBRATION_TEXT.waiting
      : live.status === 'unstable'
        ? M_CALIBRATION_TEXT.liveUnstable
        : live.frames > 0
          ? M_CALIBRATION_TEXT.holding(live.frames, CALIBRATION_RULES.stableFrameCount)
          : M_CALIBRATION_TEXT.liveWaiting;
  const micActive = microphone.state === 'opening' || listening;
  const primaryLabel = microphone.state === 'opening'
    ? M_CALIBRATION_TEXT.openingMic
    : listening
      ? M_CALIBRATION_TEXT.stopMic
      : result
        ? M_CALIBRATION_TEXT.restart
        : observations.length > 0
          ? M_CALIBRATION_TEXT.continueMic
          : M_CALIBRATION_TEXT.startMic;
  const instrument = getMInstrument(instrumentId, key);

  return (
    <div className="m-calibration">
      <p className="m-sheet-paragraph">{M_CALIBRATION_TEXT.intro}</p>
      <div className="m-playback-fields">
        <div>
          <label className="m-ctrl-label" htmlFor="m-calibration-instrument">乐器</label>
          <Select
            id="m-calibration-instrument"
            value={instrumentId}
            options={M_INSTRUMENTS.map(item => ({ value: item.id, label: item.name }))}
            onChange={handleInstrumentChange}
            tone={tone}
          />
        </div>
        <div>
          <label className="m-ctrl-label" htmlFor="m-calibration-key">乐器的调</label>
          <Select
            id="m-calibration-key"
            value={key}
            options={M_INSTRUMENT_KEYS.map(value => ({ value, label: `${value} 调` }))}
            onChange={handleKeyChange}
            tone={tone}
          />
        </div>
      </div>

      {!showGuide && !result ? (
        <div className="m-calibration-start">
          <Button variant="primary" size="lg" block onClick={handleToggleMicrophone}>
            <Icon name="mic" />{M_CALIBRATION_TEXT.startMic}
          </Button>
        </div>
      ) : (
      <section className={`m-calibration-panel ${result ? 'is-success' : ''}`} aria-label="音准校准">
        {result ? (
          <div className="m-calibration-result" role="status">
            <span className="m-calibration-kicker">
              <Icon name="check_circle" filled />{M_CALIBRATION_TEXT.complete}
            </span>
            <strong>{instrument.short}</strong>
            <p>{formatCalibrationOffset(result.offsetCents)}</p>
            <p>{formatCalibrationStability(result)}</p>
            <ol className="m-calibration-result-steps" aria-label="参考音记录">
              {result.steps.map(step => (
                <li key={step.degree}>
                  <span>{step.degree}（{step.degree === '1' ? 'do' : step.degree === '3' ? 'mi' : 'sol'}）</span>
                  <strong>{step.pitchLabel} · {formatCalibrationStepDeviation(step.deviationCents)}</strong>
                </li>
              ))}
            </ol>
            <p className="m-calibration-note">{M_CALIBRATION_TEXT.offsetNote}</p>
            <div className="m-calibration-actions">
              <Button variant="secondary" block onClick={handleToggleMicrophone}><Icon name="refresh" />{M_CALIBRATION_TEXT.restart}</Button>
              <Button variant="primary" block onClick={onClose}>完成</Button>
            </div>
          </div>
        ) : (
          <>
            <ol className="m-calibration-steps" aria-label={M_CALIBRATION_TEXT.stepCount(capturedCount, M_CALIBRATION_STEPS.length)}>
              {M_CALIBRATION_STEPS.map((step, index) => {
                const done = observations.some(item => item.stepIndex === index);
                const current = index === currentStep;
                return (
                  <li key={step.degree} className={`${done ? 'is-done' : ''} ${current ? 'is-current' : ''}`} aria-current={current ? 'step' : undefined}>
                    <span>{done ? <Icon name="check" /> : index + 1}</span>
                    <strong>{step.degree}</strong>
                    <small>{step.degree === '1' ? 'do' : step.degree === '3' ? 'mi' : 'sol'}</small>
                  </li>
                );
              })}
            </ol>
            {activeStep && (
              <div className="m-calibration-guide">
                <span>{M_CALIBRATION_TEXT.stepTag(currentStep + 1)} · {key} 调</span>
                <strong>{activeStep.title.replace(/^第 \d+ 音 · /, '')}</strong>
                <p>{activeStep.instruction}</p>
              </div>
            )}
            {notice && <p className={`m-calibration-notice is-${notice.kind}`} role="status">{notice.text}</p>}
            <div className="m-calibration-live">
              <div className="m-calibration-live-pitch">
                <span>实时音高</span>
                <strong>{listening && livePitch ? livePitch.text : '—'}</strong>
              </div>
              <div className="m-calibration-live-status" data-status={live.status}>
                <span>{liveStatus}</span>
                <div className="m-calibration-progress" aria-hidden="true"><i style={{ width: `${progress}%` }} /></div>
              </div>
            </div>
            {microphone.state === 'error' && <p className="m-form-error" role="alert">{microphone.error}</p>}
            <div className="m-calibration-actions">
              <Button
                variant={micActive ? 'secondary' : 'primary'}
                block
                onClick={handleToggleMicrophone}
                disabled={microphone.state === 'opening'}
              >
                <Icon name={listening ? 'mic_off' : 'mic'} />
                {primaryLabel}
              </Button>
              {!micActive && observations.length > 0 && (
                <Button variant="secondary" block onClick={resetCapture}>{M_CALIBRATION_TEXT.restart}</Button>
              )}
            </div>
          </>
        )}
      </section>
      )}
    </div>
  );
};

/** 曲谱播放页的音准测评弹层，内容复用 CalibrationPanel。 */
export const CalibrationSheet: React.FC<CalibrationSheetProps> = ({ open, onClose, ...panelProps }) => (
  <Sheet placement="center" open={open} onOpenChange={next => { if (!next) onClose(); }} title="音准测评">
    <CalibrationPanel {...panelProps} onClose={onClose} />
  </Sheet>
);
