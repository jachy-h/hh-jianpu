import { useCallback, useEffect, useRef, useState } from 'react';
import { LayeredAudioEngine, type LayeredAudioChannels } from './audio';
import { createLayeredClock, type LayeredClock, type LayeredClockStatus } from './clock';
import { LAYERED_BPM_LIMIT, LAYERED_LAB_DEFAULTS } from './config';
import { clamp, getTotalBeats } from './model';
import type { LayeredScore } from './types';

const END_EPSILON = 1e-4;

function fallbackNowSeconds(): number {
  if (typeof performance !== 'undefined' && typeof performance.now === 'function') {
    return performance.now() / 1000;
  }
  return Date.now() / 1000;
}

export interface LayeredPlayback {
  readonly clock: LayeredClock;
  readonly status: LayeredClockStatus;
  readonly playing: boolean;
  readonly ended: boolean;
  readonly bpm: number;
  readonly melodyEnabled: boolean;
  readonly metronomeEnabled: boolean;
  readonly audioUnavailable: boolean;
  /** 每次离散状态变化（播放、暂停、跳转、改速、结束）递增，供帧读取器刷新。 */
  readonly revision: number;
  playPause(): Promise<void>;
  stop(): void;
  seek(beat: number): void;
  setBpm(bpm: number): void;
  setMelodyEnabled(enabled: boolean): void;
  setMetronomeEnabled(enabled: boolean): void;
  finish(): void;
}

/**
 * 分层排版播放控制：一个时钟 + 一个音频执行层。
 * 时钟、旋律、节拍器与动画读同一份 readBeat()/captureAnchor()。
 */
export function useLayeredPlayback(score: LayeredScore): LayeredPlayback {
  const totalBeats = getTotalBeats(score);
  const beatsPerBar = score.measures[0]?.beatsPerBar ?? 4;
  const audioRef = useRef<LayeredAudioEngine>();
  if (!audioRef.current) {
    audioRef.current = new LayeredAudioEngine(score.events, totalBeats, beatsPerBar);
  }
  const clockRef = useRef<LayeredClock>();
  if (!clockRef.current) {
    const audio = audioRef.current;
    clockRef.current = createLayeredClock({
      bpm: LAYERED_LAB_DEFAULTS.bpm,
      totalBeats,
      now: () => audio.now() ?? fallbackNowSeconds(),
    });
  }
  const clock = clockRef.current;
  const audio = audioRef.current;
  const channelsRef = useRef<LayeredAudioChannels>({
    melody: LAYERED_LAB_DEFAULTS.melody,
    metronome: LAYERED_LAB_DEFAULTS.metronome,
  });
  const pendingRef = useRef(false);

  const [status, setStatus] = useState<LayeredClockStatus>('idle');
  const [ended, setEnded] = useState(false);
  const [bpm, setBpmState] = useState<number>(LAYERED_LAB_DEFAULTS.bpm);
  const [melodyEnabled, setMelodyState] = useState<boolean>(LAYERED_LAB_DEFAULTS.melody);
  const [metronomeEnabled, setMetronomeState] = useState<boolean>(LAYERED_LAB_DEFAULTS.metronome);
  const [audioUnavailable, setAudioUnavailable] = useState(false);
  const [revision, setRevision] = useState(0);

  const bumpRevision = useCallback(() => setRevision(value => value + 1), []);

  useEffect(() => () => {
    audio.dispose();
  }, [audio]);

  const playPause = useCallback(async () => {
    if (pendingRef.current) return;
    const snapshot = clock.readSnapshot();
    if (snapshot.status === 'playing') {
      clock.pause();
      audio.cancelAll();
      setStatus('paused');
      bumpRevision();
      return;
    }

    pendingRef.current = true;
    try {
      const beforeBeat = clock.readBeat();
      const wasEnded = ended || beforeBeat >= totalBeats - END_EPSILON;
      const audioReady = await audio.ensureStarted();
      // 首次创建上下文后 now() 的取值域从 fallback 切换为音频时间；失败时清理上下文回到 fallback。
      if (!audioReady) audio.dispose();
      clock.reanchor(beforeBeat);
      setAudioUnavailable(!audioReady);
      if (wasEnded) clock.seek(0);
      clock.play();
      setEnded(false);
      setStatus('playing');
      bumpRevision();
      if (audioReady && audio.isReady) audio.reschedule(clock, channelsRef.current);
    } finally {
      pendingRef.current = false;
    }
  }, [audio, bumpRevision, clock, ended, totalBeats]);

  const stop = useCallback(() => {
    clock.stop();
    audio.cancelAll();
    setStatus('idle');
    setEnded(false);
    bumpRevision();
  }, [audio, bumpRevision, clock]);

  const finish = useCallback(() => {
    if (clock.readSnapshot().status !== 'playing') return;
    clock.pause();
    audio.cancelAll();
    setEnded(true);
    setStatus('paused');
    bumpRevision();
  }, [audio, bumpRevision, clock]);

  const seek = useCallback((beat: number) => {
    const snapshot = clock.readSnapshot();
    const target = clamp(beat, 0, totalBeats);
    clock.seek(target);
    if (snapshot.status === 'playing') {
      if (target >= totalBeats - END_EPSILON) {
        clock.pause();
        audio.cancelAll();
        setEnded(true);
        setStatus('paused');
      } else {
        audio.reschedule(clock, channelsRef.current);
      }
    } else {
      audio.cancelAll();
      if (target < totalBeats - END_EPSILON) setEnded(false);
    }
    bumpRevision();
  }, [audio, bumpRevision, clock, totalBeats]);

  const setBpm = useCallback((nextBpm: number) => {
    if (!Number.isFinite(nextBpm)) return;
    const safeBpm = clamp(Math.round(nextBpm), LAYERED_BPM_LIMIT.min, LAYERED_BPM_LIMIT.max);
    clock.setBpm(safeBpm);
    setBpmState(safeBpm);
    if (clock.readSnapshot().status === 'playing') {
      audio.reschedule(clock, channelsRef.current);
    }
    bumpRevision();
  }, [audio, bumpRevision, clock]);

  const setMelodyEnabled = useCallback((enabled: boolean) => {
    channelsRef.current = { ...channelsRef.current, melody: enabled };
    setMelodyState(enabled);
    if (clock.readSnapshot().status === 'playing' && audio.isReady) {
      audio.rescheduleMelody(clock, enabled);
    }
  }, [audio, clock]);

  const setMetronomeEnabled = useCallback((enabled: boolean) => {
    channelsRef.current = { ...channelsRef.current, metronome: enabled };
    setMetronomeState(enabled);
    if (clock.readSnapshot().status === 'playing' && audio.isReady) {
      audio.rescheduleMetronome(clock, enabled);
    }
  }, [audio, clock]);

  return {
    clock,
    status,
    playing: status === 'playing',
    ended,
    bpm,
    melodyEnabled,
    metronomeEnabled,
    audioUnavailable,
    revision,
    playPause,
    stop,
    seek,
    setBpm,
    setMelodyEnabled,
    setMetronomeEnabled,
    finish,
  };
}
