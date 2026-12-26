import { Button } from '../ui/shadcn';
import { useCallback, useEffect, useRef, useState, useSyncExternalStore, type FC } from 'react';
import type { PitchDetection } from '../../services/pitch';
import { formatDetectedPitch } from '../../utils/instrumentCalibration';
import { formatFollowPitch } from '../../utils/instrumentFollow';
import { SCORE_FOLLOW_RULES, WHISTLE_TEXT } from '../../utils/instrumentFollowConfig';
import { getFollowTuning } from '../../utils/followInstruments';
import {
  EMPTY_FOLLOW_DETECTOR_STATE, consumeFollowPitchFrame, type FollowDetectorState,
} from '../../utils/instrumentScoreFollow';
import {
  createWhistleRangeResult, formatWhistleMissingNotes, formatWhistleRange, type WhistleRangeResult,
} from '../../utils/whistleRange';
import { InstrumentDiagramCard } from './InstrumentDiagramCard';
import { createLiveStore, type LiveStore } from './liveStore';
import { usePitchMicrophone } from './usePitchMicrophone';

interface WhistleLiveState {
  readonly midi: number | null;
}

const EMPTY_WHISTLE_LIVE: WhistleLiveState = { midi: null };

const WhistleLiveReadout: FC<{ readonly store: LiveStore<WhistleLiveState>; readonly listening: boolean }> = ({ store, listening }) => {
  const live = useSyncExternalStore(store.subscribe, store.getSnapshot, store.getSnapshot);
  const pitch = formatDetectedPitch(listening ? live.midi : null);
  return (
    <div className="follow-live" aria-live="off">
      <span>{WHISTLE_TEXT.liveLabel}</span>
      <strong>{!listening ? WHISTLE_TEXT.notListening : pitch ? pitch.text : WHISTLE_TEXT.liveWaiting}</strong>
    </div>
  );
};

/**
 * 口哨的定调模式：口哨没有固定调与指法，这里只记录本次能稳定覆盖的音高。
 * 不保存结果、不推断调，也不影响其他模式。
 */
export const WhistleRangeTest: FC = () => {
  const [covered, setCoveredState] = useState<readonly number[]>([]);
  const [result, setResultState] = useState<WhistleRangeResult | null>(null);
  const coveredRef = useRef<ReadonlySet<number>>(new Set());
  const detectorRef = useRef<FollowDetectorState>(EMPTY_FOLLOW_DETECTOR_STATE);
  const storeRef = useRef<LiveStore<WhistleLiveState>>();
  if (!storeRef.current) storeRef.current = createLiveStore(EMPTY_WHISTLE_LIVE);
  const store = storeRef.current;

  const handleFrame = useCallback((detection: PitchDetection) => {
    store.set({ midi: detection.midi });
    const consumed = consumeFollowPitchFrame(
      detectorRef.current,
      { midi: detection.midi, energy: detection.rms },
      SCORE_FOLLOW_RULES,
    );
    detectorRef.current = consumed.state;
    if (!consumed.event || coveredRef.current.has(consumed.event.midi)) return;
    const next = new Set(coveredRef.current);
    next.add(consumed.event.midi);
    coveredRef.current = next;
    setCoveredState([...next].sort((a, b) => a - b));
  }, [store]);

  const microphone = usePitchMicrophone({ onFrame: handleFrame });

  useEffect(() => {
    if (microphone.state !== 'listening') {
      detectorRef.current = EMPTY_FOLLOW_DETECTOR_STATE;
      store.set(EMPTY_WHISTLE_LIVE);
    }
  }, [microphone.state, store]);

  const resetTest = useCallback(() => {
    coveredRef.current = new Set();
    detectorRef.current = EMPTY_FOLLOW_DETECTOR_STATE;
    store.set(EMPTY_WHISTLE_LIVE);
    setCoveredState([]);
    setResultState(null);
  }, [store]);

  const handleToggleMicrophone = () => {
    if (microphone.state === 'opening' || microphone.state === 'listening') {
      microphone.stop();
      return;
    }
    void microphone.start();
  };

  const handleFinish = () => {
    const next = createWhistleRangeResult(coveredRef.current);
    if (!next) return;
    microphone.stop();
    setResultState(next);
  };

  const handleRestart = () => {
    resetTest();
    void microphone.start();
  };

  const resultTone = result ? formatFollowPitch(result.lowestMidi) : '';
  const primaryLabel = microphone.state === 'opening'
    ? '取消'
    : microphone.state === 'listening'
      ? WHISTLE_TEXT.stopMic
      : covered.length > 0
        ? WHISTLE_TEXT.continueMic
        : WHISTLE_TEXT.startMic;
  const canClear = covered.length > 0 && microphone.state !== 'listening' && microphone.state !== 'opening';

  return (
    <>
      <section className="instrument-stage follow-calibration whistle-range" aria-labelledby="whistle-range-title">
        <header className="calibration-header">
          <div>
            <h2 id="whistle-range-title">{WHISTLE_TEXT.modeTitle}</h2>
            <p>{WHISTLE_TEXT.intro}</p>
          </div>
        </header>

        {result ? (
          <div className="calibration-result" role="status">
            <span className="calibration-result-kicker">{WHISTLE_TEXT.resultKicker}</span>
            <strong className="calibration-result-key">{formatWhistleRange(result)}</strong>
            <p className="calibration-result-base">{WHISTLE_TEXT.countLabel(result.coveredMidis.length)}</p>
            <div className="whistle-notes" role="list" aria-label="本次覆盖的音高">
              {result.coveredMidis.map(midi => <span key={midi} role="listitem">{formatFollowPitch(midi)}</span>)}
            </div>
            {result.coveredMidis.length === 1 && <p className="calibration-note">{WHISTLE_TEXT.singleNote}</p>}
            <p className="calibration-note">
              {result.missingMidis.length > 0
                ? WHISTLE_TEXT.missing(formatWhistleMissingNotes(result))
                : WHISTLE_TEXT.noMissing}
            </p>
            <p className="calibration-note">{WHISTLE_TEXT.noStoreNote}</p>
            <div className="calibration-actions">
              <Button variant="default" type="button" onClick={handleRestart}>{WHISTLE_TEXT.restart}</Button>
            </div>
          </div>
        ) : (
          <>
            <div className="calibration-guide">
              <span>{WHISTLE_TEXT.guideStep}</span>
              <strong>{WHISTLE_TEXT.guideTitle}</strong>
              <p>{WHISTLE_TEXT.guide}</p>
            </div>
            <div className="whistle-live-panel">
              <div className="whistle-live-header">
                <strong>{WHISTLE_TEXT.coveredTitle(covered.length)}</strong>
                <WhistleLiveReadout store={store} listening={microphone.state === 'listening'} />
              </div>
              {covered.length > 0 ? (
                <div className="whistle-notes" role="list" aria-label="本次已记录的音高">
                  {covered.map(midi => <span key={midi} role="listitem">{formatFollowPitch(midi)}</span>)}
                </div>
              ) : <p className="whistle-empty">{WHISTLE_TEXT.coveredEmpty}</p>}
            </div>
            {microphone.state === 'error' && <p className="follow-tuner-error" role="alert">{microphone.error}</p>}
            <div className="calibration-actions">
              <Button variant="default" type="button" onClick={handleToggleMicrophone}>{primaryLabel}</Button>
              <Button variant="outline" type="button" disabled={covered.length === 0 || microphone.state === 'opening'} onClick={handleFinish}>
                {WHISTLE_TEXT.finish}
              </Button>
              {canClear && <Button variant="outline" type="button" onClick={resetTest}>{WHISTLE_TEXT.clear}</Button>}
            </div>
          </>
        )}
      </section>

      <InstrumentDiagramCard
        titleId="whistle-card-title"
        instrument="whistle"
        tuning={getFollowTuning('whistle-c')}
        title={WHISTLE_TEXT.cardTitle}
        note={null}
        cardNote={result ? `本次最低音：${resultTone}；结果仅本次显示，不保存、不移调。` : undefined}
      />
    </>
  );
};
