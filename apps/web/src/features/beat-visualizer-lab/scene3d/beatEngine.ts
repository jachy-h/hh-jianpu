import { clamp, clampBpm, DEFAULT_BPM, secondsPerBeat } from './math';
import { METERS } from './types';
import type { BeatSnapshot, MeterDefinition, MeterId, PlaybackStatus, SoundId } from './types';

const LOOKAHEAD_SECONDS = 0.12;
const SCHEDULER_INTERVAL_MS = 25;
const START_DELAY_SECONDS = 0.05;
const TAP_RESET_MS = 2600;

type AudioContextConstructor = new () => AudioContext;

const getAudioContextConstructor = (): AudioContextConstructor | null => {
  if (typeof window === 'undefined') return null;
  const globalWindow = window as Window & { webkitAudioContext?: AudioContextConstructor };
  return window.AudioContext ?? globalWindow.webkitAudioContext ?? null;
};

/**
 * 以 AudioContext 时钟为唯一时间基准的节拍引擎。
 * 声音由调度器提前排程，画面每帧只读取同一个时钟，rAF 不直接触发声音。
 */
export class BeatEngine {
  private meter: MeterDefinition;
  private bpmValue: number;
  private statusValue: PlaybackStatus = 'stopped';
  private volumeValue = 0.8;
  private soundValue: SoundId = 'wood';
  private revisionValue = 0;

  private context: AudioContext | null = null;
  private master: GainNode | null = null;
  private compressor: DynamicsCompressorNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private contextUnavailable = false;

  private anchorBeat = 0;
  private anchorTime = 0;
  private nextBeat = 0;
  private schedulerId: number | null = null;
  private clockMode: 'audio' | 'performance' = 'performance';
  private audioActive = false;
  private playToken = 0;
  private scheduledSources: { node: AudioScheduledSourceNode; when: number }[] = [];

  private tapTimes: number[] = [];
  private resumeAfterVisibility = false;

  private readonly listeners = new Set<() => void>();

  constructor(meterId: MeterId = '4/4', bpm = DEFAULT_BPM) {
    this.meter = METERS[meterId];
    this.bpmValue = clampBpm(bpm);
  }

  get meterDefinition(): MeterDefinition {
    return this.meter;
  }

  get bpm(): number {
    return this.bpmValue;
  }

  get positionBeats(): number {
    return Math.max(0, this.computePositionBeats());
  }

  get status(): PlaybackStatus {
    return this.statusValue;
  }

  get volume(): number {
    return this.volumeValue;
  }

  get sound(): SoundId {
    return this.soundValue;
  }

  get audioAvailable(): boolean {
    return !this.contextUnavailable;
  }

  read(): BeatSnapshot {
    const positionBeats = Math.max(0, this.computePositionBeats());
    const beatIndex = ((Math.floor(positionBeats) % this.meter.beatsPerBar) + this.meter.beatsPerBar) % this.meter.beatsPerBar;
    return {
      positionBeats,
      bpm: this.bpmValue,
      status: this.statusValue,
      meter: this.meter,
      barIndex: Math.floor(Math.floor(positionBeats) / this.meter.beatsPerBar),
      beatIndex,
      phase: positionBeats - Math.floor(positionBeats),
      revision: this.revisionValue,
    };
  }

  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  play(): void {
    if (this.statusValue === 'playing') return;
    const wasStopped = this.statusValue === 'stopped';
    const position = this.computePositionBeats();
    const token = ++this.playToken;
    this.statusValue = 'playing';
    this.anchorBeat = wasStopped ? 0 : position;
    this.revisionValue += 1;
    this.emit();

    const context = this.ensureContext();
    if (context && context.state === 'running') {
      this.clockMode = 'audio';
      this.audioActive = true;
      this.anchorTime = context.currentTime + START_DELAY_SECONDS;
      this.nextBeat = this.anchorBeat < 1e-6 ? 0 : Math.ceil(this.anchorBeat + 1e-6);
      this.startScheduler();
      return;
    }

    // 音频尚未就绪时不冻结画面：先用 performance 时钟驱动视觉，
    // 等 AudioContext 真正 running 后再无缝切换到音频时钟并开始排程。
    this.clockMode = 'performance';
    this.audioActive = false;
    this.anchorTime = this.perfNow() + START_DELAY_SECONDS;
    this.nextBeat = this.anchorBeat < 1e-6 ? 0 : Math.ceil(this.anchorBeat + 1e-6);
    this.stopScheduler();

    if (context) {
      void context.resume().then(() => {
        if (token !== this.playToken || this.statusValue !== 'playing' || this.context !== context) return;
        const current = this.computePositionBeats();
        this.clockMode = 'audio';
        this.audioActive = true;
        this.anchorBeat = current;
        this.anchorTime = context.currentTime + START_DELAY_SECONDS;
        this.nextBeat = Math.ceil(current + 1e-6);
        this.startScheduler();
      }).catch(() => {
        this.contextUnavailable = true;
      });
    }
  }

  pause(): void {
    if (this.statusValue !== 'playing') return;
    this.playToken += 1;
    this.anchorBeat = this.computePositionBeats();
    this.anchorTime = this.clockNow();
    this.statusValue = 'paused';
    this.audioActive = false;
    this.stopScheduler();
    this.revisionValue += 1;
    this.emit();
  }

  toggle(): void {
    if (this.statusValue === 'playing') this.pause();
    else this.play();
  }

  stop(): void {
    this.playToken += 1;
    this.stopScheduler();
    this.audioActive = false;
    this.anchorBeat = 0;
    this.anchorTime = this.clockNow();
    this.nextBeat = 0;
    this.statusValue = 'stopped';
    this.revisionValue += 1;
    this.emit();
  }

  setBpm(value: number): void {
    const next = clampBpm(value);
    if (next === this.bpmValue) return;
    if (this.statusValue === 'playing') {
      const position = this.computePositionBeats();
      this.anchorBeat = position;
      this.anchorTime = this.clockNow();
      if (this.audioActive) {
        this.nextBeat = Math.max(this.nextBeat, Math.ceil(position + 1e-6));
      }
    }
    this.bpmValue = next;
    this.revisionValue += 1;
    this.emit();
  }

  setMeter(meterId: MeterId): void {
    if (this.meter.id === meterId) return;
    this.meter = METERS[meterId];
    this.anchorBeat = 0;
    this.nextBeat = 0;
    if (this.statusValue === 'playing') {
      this.anchorTime = this.clockNow() + START_DELAY_SECONDS;
      if (this.audioActive) this.startScheduler();
    } else {
      this.anchorTime = this.clockNow();
      this.stopScheduler();
    }
    this.revisionValue += 1;
    this.emit();
  }

  setVolume(value: number): void {
    this.volumeValue = clamp(value, 0, 1);
    if (this.master && this.context) {
      this.master.gain.setTargetAtTime(this.masterGainForVolume(this.volumeValue), this.context.currentTime, 0.01);
    }
    this.emit();
  }

  setSound(sound: SoundId): void {
    this.soundValue = sound;
    this.emit();
  }

  /** 返回新的 BPM，供 UI 同步。 */
  tap(): number {
    const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
    if (this.tapTimes.length > 0 && now - this.tapTimes[this.tapTimes.length - 1] > TAP_RESET_MS) {
      this.tapTimes = [];
    }
    this.tapTimes.push(now);
    if (this.tapTimes.length > 6) this.tapTimes.shift();
    if (this.tapTimes.length >= 2) {
      let total = 0;
      for (let index = 1; index < this.tapTimes.length; index += 1) {
        total += this.tapTimes[index] - this.tapTimes[index - 1];
      }
      const average = total / (this.tapTimes.length - 1);
      if (average > 0) this.setBpm(60000 / average);
    }
    return this.bpmValue;
  }

  handleVisibility(hidden: boolean): void {
    if (hidden) {
      if (this.statusValue === 'playing') {
        this.resumeAfterVisibility = true;
        this.pause();
      }
    } else if (this.resumeAfterVisibility) {
      this.resumeAfterVisibility = false;
      this.play();
    }
  }

  dispose(): void {
    this.playToken += 1;
    this.audioActive = false;
    this.stopScheduler();
    this.scheduledSources = [];
    this.listeners.clear();
    const context = this.context;
    this.context = null;
    this.master = null;
    this.compressor = null;
    this.noiseBuffer = null;
    if (context && context.state !== 'closed') {
      void context.close().catch(() => undefined);
    }
  }

  private computePositionBeats(): number {
    if (this.statusValue !== 'playing') return this.anchorBeat;
    const elapsed = Math.max(0, this.clockNow() - this.anchorTime);
    return this.anchorBeat + elapsed * (this.bpmValue / 60);
  }

  private clockNow(): number {
    if (this.clockMode === 'audio' && this.context && this.context.state !== 'closed') {
      return this.context.currentTime;
    }
    return this.perfNow();
  }

  private perfNow(): number {
    return typeof performance !== 'undefined' ? performance.now() / 1000 : Date.now() / 1000;
  }

  private emit(): void {
    this.listeners.forEach((listener) => listener());
  }

  private ensureContext(): AudioContext | null {
    if (this.context) return this.context;
    if (this.contextUnavailable) return null;
    const Constructor = getAudioContextConstructor();
    if (!Constructor) {
      this.contextUnavailable = true;
      return null;
    }
    try {
      const context = new Constructor();
      const master = context.createGain();
      const compressor = context.createDynamicsCompressor();
      compressor.threshold.value = -6;
      compressor.knee.value = 10;
      compressor.ratio.value = 12;
      compressor.attack.value = 0.002;
      compressor.release.value = 0.16;
      master.gain.value = this.masterGainForVolume(this.volumeValue);
      master.connect(compressor);
      compressor.connect(context.destination);
      this.context = context;
      this.master = master;
      this.compressor = compressor;
      this.noiseBuffer = this.createNoiseBuffer(context);
      return context;
    } catch {
      this.contextUnavailable = true;
      return null;
    }
  }

  private masterGainForVolume(volume: number): number {
    // 明显提高整体响度；DynamicsCompressor 负责收住峰值，避免削波。
    return volume <= 0 ? 0 : Math.pow(volume, 1.15) * 2.0;
  }

  private createNoiseBuffer(context: AudioContext): AudioBuffer {
    const length = Math.floor(context.sampleRate * 0.12);
    const buffer = context.createBuffer(1, length, context.sampleRate);
    const data = buffer.getChannelData(0);
    let last = 0;
    for (let index = 0; index < length; index += 1) {
      const white = Math.random() * 2 - 1;
      last = last * 0.55 + white * 0.45;
      data[index] = last * (1 - index / length);
    }
    return buffer;
  }

  private timeOfBeat(beat: number): number {
    return this.anchorTime + (beat - this.anchorBeat) * secondsPerBeat(this.bpmValue);
  }

  private startScheduler(): void {
    this.stopScheduler();
    if (typeof window === 'undefined') return;
    this.tickScheduler();
    this.schedulerId = window.setInterval(() => this.tickScheduler(), SCHEDULER_INTERVAL_MS);
  }

  private stopScheduler(): void {
    if (this.schedulerId !== null && typeof window !== 'undefined') {
      window.clearInterval(this.schedulerId);
    }
    this.schedulerId = null;
    this.cancelFutureClicks();
  }

  private cancelFutureClicks(): void {
    const context = this.context;
    if (!context) {
      this.scheduledSources = [];
      return;
    }
    const now = context.currentTime;
    for (const { node, when } of this.scheduledSources) {
      if (when > now + 0.003) {
        try {
          node.stop();
        } catch {
          // 已经停止的节点忽略。
        }
      }
    }
    this.scheduledSources = this.scheduledSources.filter(({ when }) => when <= now + 0.003);
  }

  private track(node: AudioScheduledSourceNode, when: number): void {
    this.scheduledSources.push({ node, when });
  }

  private pruneScheduled(): void {
    const context = this.context;
    if (!context) return;
    const now = context.currentTime;
    this.scheduledSources = this.scheduledSources.filter(({ when }) => when > now - 0.2);
  }

  private tickScheduler(): void {
    const context = this.context;
    if (!this.audioActive || !context || !this.master || context.state !== 'running' || this.statusValue !== 'playing') return;
    const now = context.currentTime;
    const horizon = now + LOOKAHEAD_SECONDS;

    // 若因换速或后台恢复导致待排拍点已经过去，直接跳到未来。
    let guard = 0;
    while (this.timeOfBeat(this.nextBeat) < now - 0.04 && guard < 64) {
      this.nextBeat += 1;
      guard += 1;
    }

    guard = 0;
    while (guard < 32) {
      const when = this.timeOfBeat(this.nextBeat);
      if (when > horizon) break;
      this.scheduleClick(this.nextBeat, Math.max(when, now + 0.004));
      this.nextBeat += 1;
      guard += 1;
    }
    this.pruneScheduled();
  }

  private scheduleClick(beat: number, when: number): void {
    const context = this.context;
    const master = this.master;
    if (!context || !master) return;

    const beatIndex = ((beat % this.meter.beatsPerBar) + this.meter.beatsPerBar) % this.meter.beatsPerBar;
    const accent = this.meter.accentBeats.includes(beatIndex);
    const level = accent ? 1 : 0.62;

    if (this.soundValue === 'wood') {
      this.scheduleWood(context, master, when, level, accent);
      return;
    }
    if (this.soundValue === 'click') {
      this.scheduleOscillator(context, master, when, accent ? 1760 : 1320, 0.045, level, 'square', 0.55);
      return;
    }
    if (this.soundValue === 'bell') {
      const frequency = accent ? 1318.5 : 987.8;
      this.scheduleOscillator(context, master, when, frequency, 0.42, level * 0.7, 'sine', 1);
      this.scheduleOscillator(context, master, when, frequency * 2.01, 0.24, level * 0.22, 'sine', 1);
      return;
    }
    const frequency = accent ? 659.3 : 493.9;
    this.scheduleOscillator(context, master, when, frequency, 0.24, level * 0.75, 'sine', 0.35);
    this.scheduleOscillator(context, master, when, frequency * 1.5, 0.12, level * 0.12, 'triangle', 0.35);
  }

  private scheduleWood(context: AudioContext, master: GainNode, when: number, level: number, accent: boolean): void {
    if (!this.noiseBuffer) return;
    const source = context.createBufferSource();
    source.buffer = this.noiseBuffer;
    const band = context.createBiquadFilter();
    band.type = 'bandpass';
    band.frequency.value = accent ? 980 : 760;
    band.Q.value = 1.6;
    const gain = context.createGain();
    gain.gain.setValueAtTime(0.0001, when);
    gain.gain.exponentialRampToValueAtTime(0.85 * level, when + 0.004);
    gain.gain.exponentialRampToValueAtTime(0.0001, when + 0.09);
    source.connect(band);
    band.connect(gain);
    gain.connect(master);
    source.start(when);
    source.stop(when + 0.12);
    this.track(source, when);

    this.scheduleOscillator(context, master, when, accent ? 360 : 290, 0.07, level * 0.7, 'sine', 0.2);
  }

  private scheduleOscillator(
    context: AudioContext,
    master: GainNode,
    when: number,
    frequency: number,
    duration: number,
    level: number,
    type: OscillatorType,
    attackRatio: number,
  ): void {
    const oscillator = context.createOscillator();
    const gain = context.createGain();
    oscillator.type = type;
    oscillator.frequency.setValueAtTime(frequency, when);
    if (type !== 'square') {
      oscillator.frequency.exponentialRampToValueAtTime(Math.max(40, frequency * 0.86), when + duration);
    }
    const attack = Math.max(0.002, duration * attackRatio * 0.2);
    gain.gain.setValueAtTime(0.0001, when);
    gain.gain.exponentialRampToValueAtTime(Math.max(0.0002, 0.55 * level), when + attack);
    gain.gain.exponentialRampToValueAtTime(0.0001, when + duration);
    oscillator.connect(gain);
    gain.connect(master);
    oscillator.start(when);
    oscillator.stop(when + duration + 0.02);
    this.track(oscillator, when);
  }
}
