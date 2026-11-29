import { clamp, clampBpm, DEFAULT_BPM, secondsPerBeat } from './math';
import { DONG_SAMPLE, DA_SAMPLE } from './sampleSources';
import {
  createDefaultBeatNotes,
  noteCountForBeat,
  normalizeBeatNote,
  resolveNoteFrame,
} from './notes';
import { METERS, normalizeAccentBeats } from './types';
import type { BeatSnapshot, BeatNote, MeterDefinition, MeterId, PlaybackStatus, SoundId } from './types';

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
  private accentBeatsValue: number[];
  private beatNotesValue: BeatNote[];
  private bpmValue: number;
  private statusValue: PlaybackStatus = 'stopped';
  private volumeValue = 0.8;
  private soundValue: SoundId = 'wood';
  private revisionValue = 0;

  private context: AudioContext | null = null;
  private master: GainNode | null = null;
  private compressor: DynamicsCompressorNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private dongBuffer: AudioBuffer | null = null;
  private daBuffer: AudioBuffer | null = null;
  private samplesLoading = false;
  private diyAccentSource: string | null = null;
  private diyWeakSource: string | null = null;
  private diyAccentBuffer: AudioBuffer | null = null;
  private diyWeakBuffer: AudioBuffer | null = null;
  private diyRevision = 0;
  private contextUnavailable = false;

  private anchorBeat = 0;
  private anchorTime = 0;
  private nextCueBeat = 0;
  private nextCueNote = 0;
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
    this.accentBeatsValue = [...this.meter.accentBeats];
    this.beatNotesValue = createDefaultBeatNotes(this.meter.beatsPerBar);
    this.bpmValue = clampBpm(bpm);
  }

  get meterDefinition(): MeterDefinition {
    return this.meter;
  }

  /** 当前重拍拍索引；声音重音与三维地面样式共用这一份配置。 */
  get accentBeats(): readonly number[] {
    return this.accentBeatsValue;
  }

  /** 当前逐拍设置的拍内音符数。 */
  get beatNotes(): readonly BeatNote[] {
    return this.beatNotesValue;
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
    const note = resolveNoteFrame(positionBeats, this.meter.beatsPerBar, this.beatNotesValue);
    return {
      positionBeats,
      bpm: this.bpmValue,
      status: this.statusValue,
      meter: this.meter,
      barIndex: note.barIndex,
      beatIndex: note.beatIndex,
      accentBeats: this.accentBeatsValue,
      phase: note.phase,
      beatNote: note.beatNote,
      noteIndex: note.noteIndex,
      notePhase: note.notePhase,
      absoluteNote: note.absoluteNote,
      revision: this.revisionValue,
    };
  }

  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  /** 开始或继续播放。首次播放前由调用方先预热音频上下文。 */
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
      this.resetCue(this.anchorBeat);
      this.startScheduler();
      return;
    }

    // 音频尚未就绪时不冻结画面：先用 performance 时钟驱动视觉，
    // 等 AudioContext 真正 running 后再无缝切换到音频时钟并开始排程。
    this.clockMode = 'performance';
    this.audioActive = false;
    this.anchorTime = this.perfNow() + START_DELAY_SECONDS;
    this.resetCue(this.anchorBeat);
    this.stopScheduler();

    if (context) {
      void context.resume().then(() => {
        if (token !== this.playToken || this.statusValue !== 'playing' || this.context !== context) return;
        const current = this.computePositionBeats();
        this.clockMode = 'audio';
        this.audioActive = true;
        this.anchorBeat = current;
        this.anchorTime = context.currentTime + START_DELAY_SECONDS;
        this.resetCue(current);
        this.startScheduler();
      }).catch(() => {
        this.contextUnavailable = true;
      });
    }
  }

  /** 在用户手势里预热音频上下文，避免首次播放时声音比落地晚一截。 */
  prepareAudio(): void {
    const context = this.ensureContext();
    if (context && context.state !== 'running') {
      void context.resume().catch(() => {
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
    this.nextCueBeat = 0;
    this.nextCueNote = 0;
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
    }
    this.bpmValue = next;
    if (this.statusValue === 'playing') {
      this.resetCue(this.anchorBeat);
      // 已经排程的未来音符按旧速度计算，换速后必须取消并重新排。
      this.cancelFutureClicks();
    }
    this.revisionValue += 1;
    this.emit();
  }

  setMeter(meterId: MeterId): void {
    if (this.meter.id === meterId) return;
    this.meter = METERS[meterId];
    // 换拍号后重拍与拍内音符回到该拍号的默认设置。
    this.accentBeatsValue = [...this.meter.accentBeats];
    this.beatNotesValue = createDefaultBeatNotes(this.meter.beatsPerBar);
    this.anchorBeat = 0;
    this.nextCueBeat = 0;
    this.nextCueNote = 0;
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

  setAccentBeats(beats: readonly number[]): void {
    const next = normalizeAccentBeats(beats, this.meter.beatsPerBar);
    if (
      next.length === this.accentBeatsValue.length
      && next.every((beat, index) => beat === this.accentBeatsValue[index])
    ) {
      return;
    }
    this.accentBeatsValue = next;
    this.revisionValue += 1;
    this.emit();
  }

  /** 设置某一拍（小节内索引）的拍内音符数。 */
  setBeatNote(beatIndex: number, value: number): void {
    if (!Number.isInteger(beatIndex) || beatIndex < 0 || beatIndex >= this.meter.beatsPerBar) return;
    const note = normalizeBeatNote(value);
    if (this.beatNotesValue[beatIndex] === note) return;
    const next = [...this.beatNotesValue];
    next[beatIndex] = note;
    this.beatNotesValue = next;
    if (this.statusValue === 'playing') {
      const position = this.computePositionBeats();
      this.anchorBeat = position;
      this.anchorTime = this.clockNow();
      this.resetCue(position);
      this.cancelFutureClicks();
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
    if (sound === 'dongda' && this.context) this.loadSamples(this.context);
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
      this.loadSamples(context);
      this.loadDiySamples(context);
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

  private decodeDataUrl(context: AudioContext, dataUrl: string): Promise<AudioBuffer> {
    return new Promise((resolve, reject) => {
      const comma = dataUrl.indexOf(',');
      const binary = window.atob(comma >= 0 ? dataUrl.slice(comma + 1) : dataUrl);
      const bytes = new Uint8Array(binary.length);
      for (let index = 0; index < binary.length; index += 1) {
        bytes[index] = binary.charCodeAt(index);
      }
      context.decodeAudioData(bytes.buffer, resolve, reject);
    });
  }

  /** 解码随包内联的“咚 / 哒”采样；失败时保留合成音色兜底。 */
  private loadSamples(context: AudioContext): void {
    if (this.samplesLoading || (this.dongBuffer && this.daBuffer)) return;
    this.samplesLoading = true;

    Promise.all([
      this.decodeDataUrl(context, DONG_SAMPLE),
      this.decodeDataUrl(context, DA_SAMPLE),
    ])
      .then(([dong, da]) => {
        this.dongBuffer = dong;
        this.daBuffer = da;
      })
      .catch(() => {
        // 解码失败时继续使用原有合成音色。
      })
      .then(() => {
        this.samplesLoading = false;
      });
  }

  /** 设置云存储加载的 DIY 重拍 / 弱拍；有音频上下文时立即解码。 */
  setDiySamples(accent: string | null, weak: string | null): void {
    if (accent === this.diyAccentSource && weak === this.diyWeakSource) return;
    this.diyAccentSource = accent;
    this.diyWeakSource = weak;
    this.diyAccentBuffer = null;
    this.diyWeakBuffer = null;
    if (this.context) this.loadDiySamples(this.context);
  }

  private loadDiySamples(context: AudioContext): void {
    const revision = ++this.diyRevision;
    this.diyAccentBuffer = null;
    this.diyWeakBuffer = null;
    const accentSource = this.diyAccentSource;
    const weakSource = this.diyWeakSource;
    const decode = (source: string | null): Promise<AudioBuffer | null> => (
      source ? this.decodeDataUrl(context, source) : Promise.resolve(null)
    );
    Promise.all([decode(accentSource), decode(weakSource)])
      .then(([accent, weak]) => {
        if (revision !== this.diyRevision) return;
        this.diyAccentBuffer = accent;
        this.diyWeakBuffer = weak;
      })
      .catch(() => {
        // DIY 采样不可用时沿用内置咚哒。
      });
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

    // 若因换速或后台恢复导致待排音符已经过去，直接跳到未来。
    let guard = 0;
    while (this.cueTime() < now - 0.04 && guard < 128) {
      this.advanceCue();
      guard += 1;
    }

    guard = 0;
    while (guard < 64) {
      const when = this.cueTime();
      if (when > horizon) break;
      this.scheduleClick(this.nextCueBeat, this.nextCueNote, Math.max(when, now + 0.004));
      this.advanceCue();
      guard += 1;
    }
    this.pruneScheduled();
  }

  private noteCount(beat: number): BeatNote {
    return noteCountForBeat(beat, this.meter.beatsPerBar, this.beatNotesValue);
  }

  private cuePosition(): number {
    return this.nextCueBeat + this.nextCueNote / this.noteCount(this.nextCueBeat);
  }

  private cueTime(): number {
    return this.timeOfBeat(this.cuePosition());
  }

  private advanceCue(): void {
    this.nextCueNote += 1;
    if (this.nextCueNote >= this.noteCount(this.nextCueBeat)) {
      this.nextCueBeat += 1;
      this.nextCueNote = 0;
    }
  }

  /** 从当前位置找到下一个待排音符；位置正好落在音符上时保留该音符。 */
  private resetCue(position: number): void {
    const q = Math.max(0, position);
    let beat = Math.floor(q);
    const count = this.noteCount(beat);
    const phase = q - beat;
    let note = Math.min(count - 1, Math.max(0, Math.floor(phase * count + 1e-9)));
    if (q > beat + note / count + 1e-9) {
      note += 1;
      if (note >= count) {
        beat += 1;
        note = 0;
      }
    }
    this.nextCueBeat = beat;
    this.nextCueNote = note;
  }

  private scheduleClick(beat: number, noteIndex: number, when: number): void {
    const context = this.context;
    const master = this.master;
    if (!context || !master) return;
    const beatIndex = ((beat % this.meter.beatsPerBar) + this.meter.beatsPerBar) % this.meter.beatsPerBar;
    const accentedBeat = this.accentBeatsValue.includes(beatIndex);
    const accent = noteIndex === 0 && accentedBeat;
    // 拍点正常，拍内细分音符更轻，重拍最响。
    const level = accent ? 1 : noteIndex === 0 ? 0.62 : 0.45;

    if (this.soundValue === 'dongda' || this.soundValue === 'diy') {
      // 重音落在整拍上：这一拍的所有细分音符都用重拍采样，
      // 首音最响，后续音符保持与普通拍点相近的音量。
      const sampleLevel = accentedBeat
        ? (noteIndex === 0 ? 1 : 0.62)
        : (noteIndex === 0 ? 0.62 : 0.45);
      this.scheduleSample(
        context,
        master,
        when,
        sampleLevel,
        accentedBeat,
        this.soundValue === 'diy',
      );
      return;
    }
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

  private scheduleSample(
    context: AudioContext,
    master: GainNode,
    when: number,
    level: number,
    useAccentSample: boolean,
    useDiy = false,
  ): void {
    const builtin = useAccentSample ? this.dongBuffer : this.daBuffer;
    const buffer = useDiy
      ? (useAccentSample ? this.diyAccentBuffer : this.diyWeakBuffer) ?? builtin
      : builtin;
    if (!buffer) {
      this.scheduleWood(context, master, when, level, useAccentSample);
      return;
    }
    const source = context.createBufferSource();
    const gain = context.createGain();
    source.buffer = buffer;
    gain.gain.setValueAtTime(level, when);
    source.connect(gain);
    gain.connect(master);
    source.start(when);
    this.track(source, when);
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
