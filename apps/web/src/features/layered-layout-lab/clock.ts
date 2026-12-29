/** 分层排版单一时钟：所有拍位都由锚点与当前时间直接计算，不做逐帧 delta 累加。 */

export type LayeredClockStatus = 'idle' | 'playing' | 'paused';

export interface LayeredClockSnapshot {
  readonly beat: number;
  readonly bpm: number;
  readonly status: LayeredClockStatus;
  readonly revision: number;
}

export interface LayeredClockAnchor {
  readonly beat: number;
  readonly time: number;
  readonly bpm: number;
  readonly status: LayeredClockStatus;
}

export interface LayeredClockOptions {
  readonly bpm: number;
  readonly totalBeats: number;
  readonly now: () => number;
}

export interface LayeredClock {
  readBeat(): number;
  readSnapshot(): LayeredClockSnapshot;
  captureAnchor(): LayeredClockAnchor;
  getTotalBeats(): number;
  subscribe(listener: () => void): () => void;
  play(): void;
  pause(): void;
  stop(): void;
  seek(beat: number): void;
  setBpm(bpm: number): void;
  /** 在 now() 取值域切换后，以给定拍位重新建立当前取值域的锚点。 */
  reanchor(beat: number): void;
}

export function createLayeredClock(options: LayeredClockOptions): LayeredClock {
  if (!Number.isFinite(options.bpm) || options.bpm <= 0) throw new Error('BPM 必须为正数');
  if (!Number.isFinite(options.totalBeats) || options.totalBeats <= 0) throw new Error('总拍数必须为正数');
  const totalBeats = options.totalBeats;
  let bpm = options.bpm;
  let status: LayeredClockStatus = 'idle';
  let anchorBeat = 0;
  let anchorTime = 0;
  let revision = 0;
  const listeners = new Set<() => void>();

  const clampBeat = (beat: number): number => {
    if (!Number.isFinite(beat)) return 0;
    return Math.min(totalBeats, Math.max(0, beat));
  };

  const beatAt = (time: number): number => {
    if (status !== 'playing') return anchorBeat;
    const elapsedSeconds = Math.max(0, time - anchorTime);
    return clampBeat(anchorBeat + elapsedSeconds * bpm / 60);
  };

  const freeze = (time: number): void => {
    anchorBeat = beatAt(time);
    anchorTime = time;
  };

  const notify = (): void => {
    revision += 1;
    listeners.forEach(listener => listener());
  };

  return {
    readBeat() {
      return status === 'playing' ? beatAt(options.now()) : anchorBeat;
    },
    readSnapshot() {
      return {
        beat: status === 'playing' ? beatAt(options.now()) : anchorBeat,
        bpm,
        status,
        revision,
      };
    },
    captureAnchor() {
      const time = options.now();
      return {
        beat: beatAt(time),
        time,
        bpm,
        status,
      };
    },
    getTotalBeats() {
      return totalBeats;
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    play() {
      if (status === 'playing') return;
      if (anchorBeat >= totalBeats - 1e-9) anchorBeat = 0;
      anchorTime = options.now();
      status = 'playing';
      notify();
    },
    pause() {
      if (status !== 'playing') return;
      freeze(options.now());
      status = 'paused';
      notify();
    },
    stop() {
      anchorBeat = 0;
      anchorTime = options.now();
      status = 'idle';
      notify();
    },
    seek(beat) {
      anchorBeat = clampBeat(beat);
      anchorTime = options.now();
      notify();
    },
    setBpm(nextBpm) {
      if (!Number.isFinite(nextBpm) || nextBpm <= 0) throw new Error('BPM 必须为正数');
      if (nextBpm === bpm) return;
      const time = options.now();
      freeze(time);
      bpm = nextBpm;
      anchorTime = time;
      notify();
    },
    reanchor(beat) {
      anchorBeat = clampBeat(beat);
      anchorTime = options.now();
      notify();
    },
  };
}
