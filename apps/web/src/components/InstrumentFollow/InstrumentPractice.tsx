import { Button } from '../ui/shadcn';
import { useCallback, useLayoutEffect, useRef, useState, type FC } from 'react';
import type { KeyName } from '@hh-jianpu/core';
import { createPitchSampler, PITCH_SAMPLE_INTERVAL_MS, type PitchSampler } from '../../services/pitch';
import type { FollowPitch } from '../../utils/instrumentFollow';
import {
  getPracticeFeedback, getPracticeHint, getPracticeMeterLimit, stablePracticePitch,
  PRACTICE_HISTORY_SIZE, PRACTICE_IN_TUNE_CENTS,
  type PracticeInstrument, type PracticeResult,
} from '../../utils/instrumentPractice';
import { JianpuNote } from './JianpuNote';

interface Session {
  stream?: MediaStream;
  sampler?: PitchSampler;
}

type MicrophoneState = 'idle' | 'opening' | 'listening' | 'error';
const HISTORY_SECONDS = Math.round(PRACTICE_HISTORY_SIZE * PITCH_SAMPLE_INTERVAL_MS / 1000);
const SETTLING_FRAMES = 2;
const NEW_NOTE_PITCH_DISTANCE = 0.35;

const MICROPHONE_ERRORS: Record<string, string> = {
  NotAllowedError: '麦克风权限被拒绝，请在浏览器中允许后重试。',
  SecurityError: '麦克风权限被拒绝，请在浏览器中允许后重试。',
  NotFoundError: '没有找到可用的麦克风。',
  NotReadableError: '无法读取麦克风，请检查设备是否被其他应用占用。',
};

function releaseSession(session: Session) {
  session.sampler?.stop();
  session.stream?.getTracks().forEach(track => track.stop());
}

function meterPosition(cents: number, limit: number): number {
  return (Math.max(-limit, Math.min(limit, cents)) + limit) * 100 / (2 * limit);
}

interface InstrumentPracticeProps {
  readonly target: FollowPitch;
  readonly instrument: PracticeInstrument;
  readonly instrumentKey: KeyName;
  readonly onResult: (midi: number, result: PracticeResult) => void;
}

export const InstrumentPractice: FC<InstrumentPracticeProps> = ({ target, instrument, instrumentKey, onResult }) => {
  const [microphone, setMicrophone] = useState<MicrophoneState>('idle');
  const [error, setError] = useState('');
  const [samples, setSamples] = useState<readonly (number | null)[]>([]);
  const active = useRef<Session | null>(null);
  const skipFrames = useRef(0);
  const capture = useRef({ target, instrumentKey, onResult });
  const history = useRef<readonly (number | null)[]>([]);
  const heldPitch = useRef<number | null>(null);

  const resetSamples = () => {
    history.current = [];
    setSamples([]);
  };

  const closeMicrophone = useCallback(() => {
    const session = active.current;
    active.current = null;
    if (session) releaseSession(session);
  }, []);

  useLayoutEffect(() => closeMicrophone, [closeMicrophone]);

  useLayoutEffect(() => {
    capture.current = { target, instrumentKey, onResult };
  }, [target, instrumentKey, onResult]);

  useLayoutEffect(() => {
    // 等旧音停止或变为另一个音，再给新目标记成绩。
    heldPitch.current = stablePracticePitch(history.current) ?? heldPitch.current;
    skipFrames.current = SETTLING_FRAMES;
    history.current = [];
    setSamples([]);
  }, [target]);

  const handleMicrophone = async () => {
    if (active.current) {
      closeMicrophone();
      resetSamples();
      setMicrophone('idle');
      return;
    }

    if (!navigator.mediaDevices?.getUserMedia) {
      setError('浏览器无法访问麦克风，请使用支持麦克风的浏览器并通过安全连接打开。');
      setMicrophone('error');
      return;
    }

    const session: Session = {};
    active.current = session;
    heldPitch.current = null;
    setMicrophone('opening');
    const fail = (reason: unknown) => {
      if (active.current !== session) return;
      closeMicrophone();
      const name = reason instanceof DOMException ? reason.name : '';
      setError(MICROPHONE_ERRORS[name] ?? '麦克风检测已中断，请检查设备后重试。');
      resetSamples();
      setMicrophone('error');
    };

    try {
      session.stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: false, autoGainControl: false, noiseSuppression: false },
      });
      if (active.current !== session) {
        releaseSession(session);
        return;
      }

      session.stream.getAudioTracks().forEach(track => track.addEventListener('ended', fail, { once: true }));
      skipFrames.current = SETTLING_FRAMES;
      const sampler = createPitchSampler(session.stream, null, {
        maxFrequency: 2500,
        checkHarmonics: true,
        onFrame: midi => {
          if (active.current !== session) return;
          if (skipFrames.current > 0) {
            skipFrames.current--;
            return;
          }
          const frames = [...history.current.slice(1 - PRACTICE_HISTORY_SIZE), midi];
          history.current = frames;
          setSamples(frames);
          if (midi === null && frames[frames.length - 2] === null) heldPitch.current = null;
          const stable = stablePracticePitch(frames);
          if (stable === null || (heldPitch.current !== null && Math.abs(stable - heldPitch.current) <= NEW_NOTE_PITCH_DISTANCE)) return;
          heldPitch.current = null;
          const current = capture.current;
          const { grade, cents } = getPracticeFeedback(stable, current.target, current.instrumentKey);
          current.onResult(current.target.midi, { grade, cents });
        },
        onError: fail,
      });
      if (!sampler) throw new Error('Web Audio unavailable');
      session.sampler = sampler;
      sampler.start();
      setMicrophone('listening');
    } catch (reason) {
      fail(reason);
    }
  };

  const stable = stablePracticePitch(samples);
  const feedback = stable !== null ? getPracticeFeedback(stable, target, instrumentKey) : null;
  const hint = feedback && stable !== null && Math.abs(stable - feedback.detectedMidi) <= 0.35
    ? getPracticeHint(instrument, target.midi, feedback.detectedMidi, feedback.octaveShift) : null;
  const cents = feedback?.cents ?? 0;
  const direction = cents > 0 ? '偏高' : '偏低';
  const limit = getPracticeMeterLimit(cents);
  const historyLimit = getPracticeMeterLimit(samples.reduce<number>(
    (max, sample) => sample === null ? max : Math.max(max, Math.abs(Math.round((sample - target.midi) * 100))),
    0,
  ));
  const inTuneInset = meterPosition(-PRACTICE_IN_TUNE_CENTS, limit);
  const octaveDistance = feedback?.octaveShift ?? 0;
  const status = feedback?.status ?? (microphone === 'opening' ? '正在请求麦克风'
    : microphone === 'listening' ? '等待稳定的吹奏音' : '开启麦克风后吹奏');

  return (
    <section className="follow-tuner" aria-labelledby="follow-tuner-title">
      <div className="follow-tuner-header">
        <div>
          <h2 id="follow-tuner-title">音准练习</h2>
          <p>1={instrumentKey}</p>
        </div>
        <Button variant="unstyled" size={null} type="button" className="follow-tuner-mic"
          aria-pressed={microphone === 'listening'} onClick={() => void handleMicrophone()}>
          {microphone === 'opening' ? '取消' : microphone === 'listening' ? '关闭麦克风' : '开启麦克风'}
        </Button>
      </div>
      {microphone === 'error' && <p className="follow-tuner-error" role="alert">{error}</p>}
      <div className="follow-tuner-readout">
        <div><span>目标音</span><strong><JianpuNote note={target.notation} /></strong></div>
        <div><span>检测音</span><strong>{feedback ? <JianpuNote note={feedback.notation} /> : '—'}</strong></div>
        <div className="follow-tuner-result" data-in-tune={feedback?.status === '音准'}>
          <span role="status">{status}</span>
          {feedback && <strong>
            {cents === 0 ? '0 音分' : `${direction} ${Math.abs(cents)} 音分`}
            {octaveDistance !== 0 && <small> · {octaveDistance > 0 ? '高' : '低'} {Math.abs(octaveDistance)} 个八度</small>}
          </strong>}
        </div>
      </div>
      <div className="follow-meter" aria-hidden="true">
        <div className="follow-meter-track">
          <div className="follow-meter-in-tune" style={{
            left: `${inTuneInset}%`,
            right: `${inTuneInset}%`,
          }} />
          {feedback && <span className="follow-meter-needle" style={{ left: `${meterPosition(cents, limit)}%` }} />}
        </div>
        <div className="follow-meter-labels">
          <span>低 {limit}</span><span>目标 0</span><span>高 {limit}</span>
        </div>
      </div>
      <div className="follow-tuner-history">
        <p>最近 {HISTORY_SECONDS} 秒 · ±{historyLimit} 音分</p>
        <div className="follow-tuner-plot" aria-hidden="true">
          {samples.map((sample, index) => sample !== null && <i key={index} style={{
            left: `${(1 - (samples.length - 1 - index) / (PRACTICE_HISTORY_SIZE - 1)) * 100}%`,
            top: `${100 - meterPosition((sample - target.midi) * 100, historyLimit)}%`,
          }} />)}
        </div>
      </div>
      <p className="follow-tuner-hint">{hint ?? '100 音分 = 1 个半音。'}</p>
    </section>
  );
};
