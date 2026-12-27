import { useCallback, useEffect, useRef, useState } from 'react';
import { createPitchSampler, type PitchDetection, type PitchSampler } from '../../services/pitch';
import {
  MICROPHONE_AUDIO_UNAVAILABLE_MESSAGE,
  MICROPHONE_ERROR_MESSAGES,
  MICROPHONE_INTERRUPTED_MESSAGE,
  MICROPHONE_UNAVAILABLE_MESSAGE,
} from '../../utils/instrumentFollowConfig';

export type MicrophoneState = 'idle' | 'opening' | 'listening' | 'error';

interface Session {
  stream?: MediaStream;
  sampler?: PitchSampler;
}

export interface PitchMicrophoneOptions {
  readonly onFrame: (frame: PitchDetection) => void;
  /** 打开麦克风后先跳过的帧数，避免把残余声音当成稳定音。 */
  readonly settleFrames?: number;
  readonly noiseSuppression?: boolean;
  readonly checkHarmonics?: boolean;
  readonly fastMonitor?: boolean;
  readonly minCorrelation?: number;
  readonly maxFrequency?: number;
  /** 页面切到后台时自动释放麦克风；默认开启。 */
  readonly closeOnHidden?: boolean;
}

export interface PitchMicrophoneController {
  readonly state: MicrophoneState;
  readonly error: string;
  readonly start: () => Promise<void>;
  readonly stop: () => void;
}

function releaseSession(session: Session) {
  session.sampler?.stop();
  session.stream?.getTracks().forEach(track => track.stop());
}

function describeFailure(reason: unknown): string {
  if (reason instanceof Error && reason.message === 'AUDIO_UNAVAILABLE') return MICROPHONE_AUDIO_UNAVAILABLE_MESSAGE;
  const name = reason instanceof Error ? reason.name : '';
  return MICROPHONE_ERROR_MESSAGES[name] ?? MICROPHONE_INTERRUPTED_MESSAGE;
}

/**
 * 乐器跟谱各麦克风模式共用的采集会话。
 * 负责权限申请、错误映射、页面隐藏与卸载清理；音高稳定度与业务判断由调用方处理。
 */
export function usePitchMicrophone({
  onFrame,
  settleFrames = 2,
  noiseSuppression = false,
  checkHarmonics = true,
  fastMonitor,
  minCorrelation,
  maxFrequency = 2500,
  closeOnHidden = true,
}: PitchMicrophoneOptions): PitchMicrophoneController {
  const [state, setState] = useState<MicrophoneState>('idle');
  const [error, setError] = useState('');
  const active = useRef<Session | null>(null);
  const skipFrames = useRef(0);
  const correlation = useRef(minCorrelation);
  const frameHandler = useRef(onFrame);
  const mounted = useRef(true);

  useEffect(() => {
    frameHandler.current = onFrame;
    correlation.current = minCorrelation;
  }, [onFrame, minCorrelation]);

  const failSession = useCallback((session: Session, reason: unknown) => {
    if (active.current !== session) return;
    active.current = null;
    releaseSession(session);
    if (!mounted.current) return;
    setError(describeFailure(reason));
    setState('error');
  }, []);

  const stop = useCallback(() => {
    const session = active.current;
    active.current = null;
    if (session) releaseSession(session);
    if (!mounted.current) return;
    setError('');
    setState('idle');
  }, []);

  useEffect(() => {
    const pause = () => { if (active.current) stop(); };
    window.addEventListener('follow:pause-input', pause);
    return () => window.removeEventListener('follow:pause-input', pause);
  }, [stop]);

  const start = useCallback(async () => {
    if (active.current) return;
    window.dispatchEvent(new Event('follow:pause-input'));
    if (!navigator.mediaDevices?.getUserMedia) {
      setError(MICROPHONE_UNAVAILABLE_MESSAGE);
      setState('error');
      return;
    }

    const session: Session = {};
    active.current = session;
    setError('');
    setState('opening');

    try {
      session.stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: false, autoGainControl: false, noiseSuppression },
      });
      if (active.current !== session) {
        releaseSession(session);
        return;
      }

      session.stream.getAudioTracks().forEach(track => track.addEventListener(
        'ended',
        () => failSession(session, new Error('MicrophoneEnded')),
        { once: true },
      ));
      skipFrames.current = settleFrames;
      const sampler = createPitchSampler(session.stream, null, {
        fastMonitor,
        get minCorrelation() { return correlation.current; },
        maxFrequency,
        checkHarmonics,
        onSignalFrame: frame => {
          if (active.current !== session) return;
          if (skipFrames.current > 0) {
            skipFrames.current -= 1;
            return;
          }
          frameHandler.current(frame);
        },
        onError: reason => failSession(session, reason),
      });
      if (!sampler) throw new Error('AUDIO_UNAVAILABLE');
      session.sampler = sampler;
      sampler.start();
      if (active.current !== session) {
        releaseSession(session);
        return;
      }
      setState('listening');
    } catch (reason) {
      failSession(session, reason);
    }
  }, [checkHarmonics, failSession, maxFrequency, fastMonitor, noiseSuppression, settleFrames]);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      const session = active.current;
      active.current = null;
      if (session) releaseSession(session);
    };
  }, []);

  useEffect(() => {
    if (!closeOnHidden || typeof document === 'undefined') return;
    const handleVisibility = () => {
      if (document.visibilityState === 'hidden' && active.current) stop();
    };
    document.addEventListener('visibilitychange', handleVisibility);
    return () => document.removeEventListener('visibilitychange', handleVisibility);
  }, [closeOnHidden, stop]);

  return { state, error, start, stop };
}
