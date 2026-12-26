import { folkVelocity } from '../folk.js';
// ============================================================
// Player — 共享播放编排，平台副作用通过 Runtime 注入
// ============================================================
// Parser/Scheduler/状态计算不依赖任何应用或音频库。

import type { Score, PlaybackStatus, VoiceId } from '../types/index.js';
import { connectSingingNotes, scheduleNotes, selectMeasureSegment, type MeasureLoopRange, type ScheduledNote, type SingingScheduledNote } from './scheduler.js';
import type { PlaybackRuntime, InstrumentInfo } from './contracts.js';
import { activeNoteIndices, sustainingNotes } from './session.js';
import type { InstrumentBank, PlaybackInstrument } from './instrument.js';
import { createPlaybackMeasures, resolvePlaybackPosition, type PlaybackMeasure, type PlaybackPosition } from './position.js';
import { createMetronomeClicks } from './metronome.js';

export interface PlayerOptions {
  readonly instruments: readonly InstrumentInfo[];
  readonly runtime: () => Promise<PlaybackRuntime>;
  readonly instrumentId?: string;
  /** 当所选音色加载失败或超过等待时间时，为本次播放启用备用音色。 */
  readonly instrumentFallback?: {
    readonly id: string;
    /** 返回 undefined 时，只在音源加载失败后回退。 */
    readonly timeoutMs: number | ((instrumentId: string) => number | undefined);
  };
  /** 采样准备进度（0–1），结束时传入 null。 */
  readonly onInstrumentProgress?: (progress: number | null) => void;
  /** 解码后音色库的驻留上限；默认 2，当前选中和正在播放的音色始终保留。 */
  readonly maxResidentInstrumentBanks?: number;
}

export type NoteHighlightCallback = (noteIndex: number, activeIndices?: number[]) => void;
export type StatusChangeCallback = (status: PlaybackStatus) => void;
/** 节拍器拍点回调：beat 为当前拍（1-based），beatsPerMeasure 为每小节总拍数 */
export type BeatCallback = (beat: number, beatsPerMeasure: number) => void;

/**
 * Player — 简谱播放器
 *
 * 职责：
 * 1. 将 Score 调度为时间事件
 * 2. 通过注入的时钟与音源执行发声命令
 * 3. 触发高亮回调同步 UI
 */
export class Player {
  private scheduledNotes: ScheduledNote[] = [];
  private activePlaybackNotes: ScheduledNote[] = [];
  private playbackDelayBeats = 0;
  private playbackMeasures: PlaybackMeasure[] = [];
  private playbackProgress: { totalBeats: number; limitBeats: number; completed: boolean } | null = null;
  private lastPlaybackProgress: number | undefined;
  private _score: Score | null = null;  // 保存曲谱，播放时按当前 tempo 重新计算时序
  private readonly instrumentDefinitions: Map<string, InstrumentInfo>;
  private readonly voices = new Map<VoiceId, PlaybackInstrument>();
  private readonly soundingNotes = new Map<ScheduledNote, { id: string; voice: PlaybackInstrument }>();
  private noteSequence = 0;
  private loopEndHandler: ((time: number) => void) | null = null;
  private readonly instrumentBanks = new Map<string, InstrumentBank>();
  private instrumentBankRecency: string[] = [];
  private readonly maxResidentInstrumentBanks: number;
  private readonly instrumentLoads = new Map<string, { promise: Promise<void>; progress: number | null }>();
  private instrumentGeneration = 0;
  private _instrumentId: string;
  private playbackInstrumentId: string | null = null;
  private warmupInstrumentId: string | null = null;
  private mutedVoices = new Set<VoiceId>();
  private runtime: PlaybackRuntime | null = null;
  private isInitialized = false;
  private initialization: Promise<void> | null = null;
  private audioGeneration = 0;
  private playbackGeneration = 0;
  private _tempo: number = 120;
  private _status: PlaybackStatus = 'idle';
  private _metronomeEnabled: boolean = true; // 默认启用节拍器
  private loopGapBeats = 0;
  private gapStart: number | null = null;

  /** 跟随实际播放时钟，暂停或循环回绕时隐藏间歇提示。 */
  getLoopCountdown(): number {
    if (this._status !== 'playing' || !this.runtime || this.gapStart === null) return 0;
    const transport = this.runtime.transport;
    const elapsed = (transport.presentationBeat ?? transport.beat) - this.gapStart;
    return elapsed < 0 ? 0 : Math.max(0, Math.ceil(this.loopGapBeats - elapsed));
  }
  private _loopRange: MeasureLoopRange | null = null;
  private warmupTimeoutId: (() => void) | null = null;
  private warmupGeneration = 0;

  private onNoteHighlight: NoteHighlightCallback | null = null;
  private onStatusChange: StatusChangeCallback | null = null;
  private onBeat: BeatCallback | null = null;

  constructor(private readonly options: PlayerOptions) {
    this.instrumentDefinitions = new Map(options.instruments.map(definition => [definition.id, definition]));
    this._instrumentId = options.instrumentId ?? this.instrumentDefinitions.keys().next().value ?? '';
    if (!this.instrumentDefinitions.has(this._instrumentId)) throw new Error('未知播放音色');
    if (options.instrumentFallback && !this.instrumentDefinitions.has(options.instrumentFallback.id)) {
      throw new Error('未知备用播放音色');
    }
    const maxResident = options.maxResidentInstrumentBanks ?? 2;
    if (!Number.isInteger(maxResident) || maxResident < 1) throw new Error('音色库驻留上限必须为正整数');
    this.maxResidentInstrumentBanks = maxResident;
  }

  /** 切换音色时停止播放并释放声部，保留已准备和正在加载的音色资源。 */
  setInstrument(id: string): void {
    if (!this.instrumentDefinitions.has(id)) throw new Error(`未知播放音色：${id}`);
    if (id === this._instrumentId) return;
    this.stop();
    this.instrumentGeneration++;
    this.disposeVoices();
    this.playbackInstrumentId = null;
    this._instrumentId = id;
    this.touchInstrumentBank(id);
    this.trimInstrumentBanks();
    this.options.onInstrumentProgress?.(null);
  }

  get instrumentId(): string { return this._instrumentId; }

  /** 当前播放或暂停会话所使用的音色。 */
  get activeInstrumentId(): string | null {
    return this._status === 'idle' ? null : this.playbackInstrumentId;
  }

  /** 提前准备当前音色，不启动音频时钟或播放。 */
  async preloadInstrument(): Promise<void> {
    const generation = this.instrumentGeneration;
    await this.initRuntime();
    if (generation === this.instrumentGeneration && this.runtime) await this.prepareInstrument();
  }

  private touchInstrumentBank(id: string): void {
    const index = this.instrumentBankRecency.indexOf(id);
    if (index >= 0) this.instrumentBankRecency.splice(index, 1);
    this.instrumentBankRecency.push(id);
  }

  private protectedInstrumentBanks(): Set<string> {
    const protectedIds = new Set<string>([this._instrumentId]);
    if (this.playbackInstrumentId) protectedIds.add(this.playbackInstrumentId);
    if (this.warmupInstrumentId) protectedIds.add(this.warmupInstrumentId);
    for (const id of this.instrumentLoads.keys()) protectedIds.add(id);
    return protectedIds;
  }

  private disposeInstrumentBank(id: string): void {
    const bank = this.instrumentBanks.get(id);
    if (!bank) return;
    this.instrumentBanks.delete(id);
    const index = this.instrumentBankRecency.indexOf(id);
    if (index >= 0) this.instrumentBankRecency.splice(index, 1);
    bank.dispose();
  }

  /** 超出驻留上限时释放最久未使用的音色库，播放和预热中的库不参与回收。 */
  private trimInstrumentBanks(): void {
    if (this.instrumentBanks.size <= this.maxResidentInstrumentBanks) return;
    const protectedIds = this.protectedInstrumentBanks();
    const candidates = this.instrumentBankRecency.filter(id => this.instrumentBanks.has(id) && !protectedIds.has(id));
    for (const id of candidates) {
      if (this.instrumentBanks.size <= this.maxResidentInstrumentBanks) break;
      this.disposeInstrumentBank(id);
    }
    this.instrumentBankRecency = this.instrumentBankRecency.filter(id => this.instrumentBanks.has(id));
  }

  private async prepareInstrument(id = this._instrumentId): Promise<void> {
    if (this.instrumentBanks.has(id)) {
      this.touchInstrumentBank(id);
      return;
    }
    const onProgress = this.options.onInstrumentProgress;
    const pending = this.instrumentLoads.get(id);
    if (pending) {
      if (pending.progress !== null && id === this._instrumentId) onProgress?.(pending.progress);
      return pending.promise;
    }
    const generation = this.audioGeneration;
    const runtime = this.runtime!;
    const promise = Promise.resolve().then(async () => {
      if (generation !== this.audioGeneration) return;
      try {
        const bank = await runtime.loadInstrument(id, onProgress && ((loaded, total) => {
          if (generation !== this.audioGeneration) return;
          load.progress = loaded / total;
          if (id === this._instrumentId) onProgress(load.progress);
        }));
        if (generation === this.audioGeneration) {
          this.instrumentBanks.set(id, bank);
          this.touchInstrumentBank(id);
          this.trimInstrumentBanks();
        } else bank.dispose();
      } finally {
        if (generation === this.audioGeneration) {
          this.instrumentLoads.delete(id);
          if (id === this._instrumentId) onProgress?.(null);
        }
      }
    });
    const load: { promise: Promise<void>; progress: number | null } = { promise, progress: null };
    this.instrumentLoads.set(id, load);
    return promise;
  }

  private async preparePlaybackInstrument(runtime: PlaybackRuntime, isCurrent: () => boolean): Promise<string | null> {
    const id = this._instrumentId;
    const fallback = this.options.instrumentFallback;
    if (!fallback || fallback.id === id || this.instrumentBanks.has(id)) {
      await this.prepareInstrument(id);
      return isCurrent() ? id : null;
    }

    const timeoutMs = typeof fallback.timeoutMs === 'function' ? fallback.timeoutMs(id) : fallback.timeoutMs;
    const loading = this.prepareInstrument(id).then(() => true, () => false);
    let ready: boolean;
    if (timeoutMs === undefined) {
      ready = await loading;
    } else {
      let cancelTimeout: (() => void) | undefined;
      ready = await Promise.race([
        loading,
        new Promise<false>(resolve => {
          cancelTimeout = runtime.delay(() => resolve(false), timeoutMs / 1000);
        }),
      ]).finally(() => cancelTimeout?.());
    }

    if (!isCurrent()) return null;
    if (ready) return id;
    await this.prepareInstrument(fallback.id);
    return isCurrent() ? fallback.id : null;
  }

  private releaseVoices(id?: VoiceId): void {
    for (const [voiceId, voice] of this.voices) {
      if (!id || voiceId === id) voice.releaseAll();
    }
    for (const event of this.soundingNotes.keys()) {
      if (!id || (event.voiceId ?? 'upper') === id) this.soundingNotes.delete(event);
    }
  }

  private startNote(event: SingingScheduledNote, time: number, resumed = false): void {
    if (event.frequency === null) return;
    const voice = this.getInstrumentForEvent(event);
    if (!voice) return;
    const previous = this.soundingNotes.get(event);
    previous?.voice.noteOff(previous.id, time);
    const id = `${this.playbackGeneration}:${++this.noteSequence}`;
    const secondsPerBeat = 60 / this._tempo;
    const previousSingingDuration = event.previousSingingDurationBeats;
    voice.noteOn({ id, frequency: event.frequency, resumed: resumed || event.continuationFrequency !== undefined,
      scaleDegree: event.note.type === 'note' ? event.note.pitch : event.continuationScaleDegree,
      ...(event.note.type === 'note' && event.note.folk ? { velocity: folkVelocity(event.note) } : {}),
      staccato: event.note.type === 'note' && event.note.articulation === 'staccatissimo',
      ...(previousSingingDuration === undefined ? {} : {
        singingTiming: {
          duration: (event.soundingDurationBeats ?? event.durationBeats) * secondsPerBeat,
          previousDuration: previousSingingDuration * secondsPerBeat,
        },
      }),
    }, time);
    this.soundingNotes.set(event, { id, voice });
  }

  private endNote(event: ScheduledNote, time: number): void {
    const sounding = this.soundingNotes.get(event);
    if (!sounding) return;
    sounding.voice.noteOff(sounding.id, time);
    this.soundingNotes.delete(event);
  }

  private clearLoopHandler(): void {
    if (this.loopEndHandler && this.runtime) this.runtime.transport.offLoop(this.loopEndHandler);
    this.loopEndHandler = null;
  }

  private disposeVoices(): void {
    for (const voice of this.voices.values()) voice.dispose();
    this.voices.clear();
    this.soundingNotes.clear();
  }

  /**
   * 初始化平台适配器（懒加载，首次播放时调用）
   */
  private async initRuntime(): Promise<void> {
    if (this.isInitialized) return;

    if (this.initialization) return this.initialization;
    this.initialization = this.initializeAudio();
    try {
      await this.initialization;
    } finally {
      this.initialization = null;
    }
  }

  private async initializeAudio(): Promise<void> {
    const generation = this.audioGeneration;
    const runtime = await this.options.runtime();
    if (generation !== this.audioGeneration) { runtime.dispose(); return; }
    this.runtime = runtime;
    runtime.onInterrupt?.(() => this.stop());

    this.isInitialized = true;
  }

  /**
   * 设置音符高亮回调
   */
  setNoteHighlightCallback(cb: NoteHighlightCallback): void {
    this.onNoteHighlight = cb;
  }

  /** 设置声部静音；不改变全曲时间轴或另一声部的发声。 */
  setVoiceMuted(id: VoiceId, muted: boolean): void {
    if (muted) {
      this.mutedVoices.add(id);
      this.releaseVoices(id);
    } else this.mutedVoices.delete(id);
  }

  /**
   * 设置播放状态变化回调
   */
  setStatusChangeCallback(cb: StatusChangeCallback): void {
    this.onStatusChange = cb;
  }

  /**
   * 启用/禁用节拍器
   * 需要在 play() 前调用才能生效
   */
  setMetronomeEnabled(enabled: boolean): void {
    this._metronomeEnabled = enabled;
  }

  getLoopGapBeats(): number {
    return this.loopGapBeats;
  }

  setLoopGapBeats(beats: number): void {
    this.loopGapBeats = Number.isFinite(beats) ? Math.max(0, beats) : 0;
  }

  setLoopRange(range: MeasureLoopRange | null): void {
    this._loopRange = range;
  }

  /**
   * 设置节拍器拍点回调（用于 UI 同步显示当前拍）
   */
  setBeatCallback(cb: BeatCallback | null): void {
    this.onBeat = cb;
  }

  /**
   * 预热节拍器：在延迟期间播放节拍声
   * @param beats 预热拍数
   * @param onComplete 预热完成回调（回调时在下一拍开始音符播放）
   */
  async startMetronomeWarmup(
    beats: number,
    onComplete: () => void,
    onBeat?: (remainingBeats: number) => void
  ): Promise<void> {
    const generation = ++this.warmupGeneration;
    this.warmupInstrumentId = null;
    await this.initRuntime();
    if (generation !== this.warmupGeneration) return;
    const runtime = this.runtime!;
    await runtime.start();
    if (generation !== this.warmupGeneration) return;
    const instrumentId = await this.preparePlaybackInstrument(runtime, () => generation === this.warmupGeneration);
    if (!instrumentId || generation !== this.warmupGeneration) return;
    this.warmupInstrumentId = instrumentId;
    this.touchInstrumentBank(instrumentId);
    this.trimInstrumentBanks();

    let currentBeat = beats;

    const tick = () => {
      if (currentBeat <= 0) {
        return;
      }
      if (this.runtime) {
        if (this._metronomeEnabled) this.runtime.click(523.25, runtime.now(), true);
      }
      this.onBeat?.(currentBeat, 4);
      onBeat?.(currentBeat);
      currentBeat--;
    };

    // 立即播放第一拍，后续每拍读取最新 BPM，允许预热过程中调整速度。
    tick();
    const scheduleNextBeat = (): void => {
      const secondsPerBeat = 60 / this._tempo;
      this.warmupTimeoutId = this.runtime!.delay(() => {
        this.warmupTimeoutId = null;
        if (generation !== this.warmupGeneration) return;
        if (currentBeat <= 0) {
          onComplete();
          return;
        }
        tick();
        scheduleNextBeat();
      }, secondsPerBeat);
    };
    scheduleNextBeat();
  }

  /**
   * 停止预热节拍器
   */
  stopMetronomeWarmup(): void {
    // 清除节拍器预热的计时器，防止多次点击时并发执行
    this.warmupGeneration++;
    this.warmupInstrumentId = null;
    if (this.warmupTimeoutId !== null) {
      this.warmupTimeoutId();
      this.warmupTimeoutId = null;
    }
  }

  /**
   * 加载曲谱（仅保存曲谱，播放时按当前 tempo 重新计算时序）
   */
  loadScore(score: Score): void {
    this.stop();
    this._score = score;
    this._tempo = score.metadata.tempo;
  }

  /**
   * 播放
   * @param delayBeats 延迟拍数（可选，默认为 0）
   */
  async play(delayBeats: number = 0): Promise<void> {
    const generation = this._status === 'paused' ? this.playbackGeneration : ++this.playbackGeneration;
    await this.initRuntime();
    if (generation !== this.playbackGeneration) return;
    const runtime = this.runtime!;

    // 确保 AudioContext 已激活（需要用户交互后才能播放）
    await runtime.start();
    if (generation !== this.playbackGeneration) return;
    // 如果是从暂停状态恢复，直接继续播放
    if (this._status === 'paused') {
      const transport = runtime.transport;
      const beat = transport.beat - this.playbackDelayBeats;
      // 暂停已释放音源，恢复时补回仍应持续的音，不重新起算时间轴。
      for (const event of sustainingNotes(this.activePlaybackNotes, beat)) {
        if (!this._score?.secondaryVoice || !this.mutedVoices.has(event.voiceId ?? 'upper')) this.startNote(event, runtime.now(), true);
      }
      runtime.transport.start();
      this.setStatus('playing');
      return;
    }

    const instrumentId = this.warmupInstrumentId
      ?? await this.preparePlaybackInstrument(runtime, () => generation === this.playbackGeneration);
    if (!instrumentId || generation !== this.playbackGeneration) return;
    this.warmupInstrumentId = null;
    if (this.playbackInstrumentId !== instrumentId) {
      this.disposeVoices();
      this.playbackInstrumentId = instrumentId;
    }
    this.touchInstrumentBank(instrumentId);
    this.trimInstrumentBanks();

    // 用当前 tempo 重新计算时序（确保播放前调整 tempo 滑块立即生效）
    if (this._score) {
      this.scheduledNotes = scheduleNotes(this._score, this._tempo, { expandRepeats: !this._loopRange });
    }

    // 清除之前的调度
    this.clearLoopHandler();
    runtime.transport.cancel();
    runtime.transport.bpm = this._tempo;

    const transport = runtime.transport;
    const beatToTransportTime = (beats: number): number => Math.max(0, beats);

    const range = this._loopRange;
    const segment = range ? selectMeasureSegment(this.scheduledNotes, range) : null;
    if (range && !segment) return;
    const events = segment?.events ?? this.scheduledNotes;
    const selectedNotes = this.instrumentBanks.get(instrumentId)?.connectSingingNotes
      ? connectSingingNotes(events) : events;
    const loopDurationBeats = segment?.durationBeats ?? 0;
    this.activePlaybackNotes = selectedNotes;
    this.playbackMeasures = this._score ? createPlaybackMeasures(this._score, range, segment?.startBeat ?? 0) : [];
    const fullMeasures = range && this._score ? createPlaybackMeasures(this._score, null) : this.playbackMeasures;
    const totalBeats = fullMeasures[fullMeasures.length - 1]?.endBeat ?? 0;
    this.lastPlaybackProgress = undefined;
    this.playbackProgress = totalBeats > 0 ? { totalBeats, limitBeats: segment?.durationBeats ?? totalBeats, completed: false } : null;
    // 在启动时间轴前准备声部适配器，奏法作为每个音符的发声参数传入。
    for (const event of selectedNotes) {
      if (event.frequency !== null) this.getInstrumentForEvent(event);
    }
    this.playbackDelayBeats = delayBeats;
    this.gapStart = range && segment ? delayBeats + loopDurationBeats : null;
    transport.loop = false;
    if (range && segment) {
      transport.setLoopPoints(
        beatToTransportTime(delayBeats),
        beatToTransportTime(delayBeats + loopDurationBeats + this.loopGapBeats)
      );
      transport.loop = true;
    }

    // 起音和结束分别按拍点调度；音源不再把时值锁定为起音时的秒数。
    for (const scheduled of selectedNotes) {
      if (scheduled.frequency === null) continue;
      transport.schedule((time: number) => {
        if (generation !== this.playbackGeneration) return;
        if (!this._score?.secondaryVoice || !this.mutedVoices.has(scheduled.voiceId ?? 'upper')) {
          this.startNote(scheduled, time);
        }
      }, beatToTransportTime(delayBeats + scheduled.startBeat));
      const endBeat = delayBeats + scheduled.startBeat + (scheduled.soundingDurationBeats ?? scheduled.durationBeats);
      transport.schedule((time: number) => {
        if (generation === this.playbackGeneration) this.endNote(scheduled, time);
      }, beatToTransportTime(endBeat));
    }
    // Transport 在 loopEnd 的 tick 先回绕，那个 tick 上的 schedule 不会执行。
    // 用边界事件释放上一轮仍活动的音，不影响新一轮独立 ID 或前音释放尾音。
    if (range && segment) {
      this.loopEndHandler = (time: number) => {
        if (generation !== this.playbackGeneration) return;
        runtime.draw.schedule(() => {
          if (generation === this.playbackGeneration && this.playbackProgress) this.playbackProgress.completed = true;
        }, time);
        for (const event of this.soundingNotes.keys()) this.endNote(event, time);
      };
      transport.onLoop(this.loopEndHandler);
    }

    if (range && segment && this.loopGapBeats > 0) {
      transport.schedule(time => {
        if (generation !== this.playbackGeneration) return;
        for (const event of this.soundingNotes.keys()) this.endNote(event, time);
      }, beatToTransportTime(delayBeats + loopDurationBeats));
    }

    // 同一拍点只产生一次 UI 更新；使用每个声部最近的记谱事件，包含延音线和休止。
    const boundaries = [...new Set(selectedNotes.flatMap(event => [event.startBeat, event.startBeat + event.durationBeats]))].sort((a, b) => a - b);
    for (const beat of boundaries) {
      const indices = activeNoteIndices(selectedNotes, beat);
      transport.schedule((time: number) => {
        runtime.draw.schedule(() => {
          if (generation === this.playbackGeneration && this._status === 'playing') {
            this.onNoteHighlight?.(indices[0] ?? -1, indices);
          }
        }, time);
      }, beatToTransportTime(delayBeats + beat));
    }

    // 在最后一个音符结束后自动停止
    const lastNote = selectedNotes.reduce<ScheduledNote | undefined>((last, event) => !last || event.startBeat + event.durationBeats > last.startBeat + last.durationBeats ? event : last, undefined);
    if (lastNote) {
      if (!range) {
        const endBeat = delayBeats + lastNote.startBeat + lastNote.durationBeats;
        transport.schedule((time: number) => {
          runtime.draw.schedule(() => {
            if (generation !== this.playbackGeneration) return;
            if (this.playbackProgress) this.playbackProgress.completed = true;
            this.stop();
          }, time);
        }, beatToTransportTime(endBeat));
      }
    }

    // === 节拍器调度（与音符共用同一 Transport，不互相干扰） ===
    // 每个小节按自己的拍号生成拍点，变拍后重音自动回到新小节第一拍。
    if (this._score && this.runtime) {
      for (const click of createMetronomeClicks(this._score, this.playbackMeasures)) {
        const callback = (time: number) => {
          if (generation !== this.playbackGeneration) return;
          if (this._metronomeEnabled) runtime.click(click.downbeat ? 1500 : 1000, time, click.downbeat);
          // UI 回调：在主线程触发
          runtime.draw.schedule(() => {
            if (generation === this.playbackGeneration && this._status === 'playing') {
              this.onBeat?.(click.beatInMeasure, click.beatsPerMeasure);
            }
          }, time);
        };
        transport.schedule(callback, beatToTransportTime(delayBeats + click.beat));
      }
    }

    transport.start();
    this.setStatus('playing');
  }

  /**
   * 暂停
   */
  pause(): void {
    if (!this.runtime || this._status !== 'playing') return;
    this.releaseVoices();
    this.runtime.transport.pause();
    this.setStatus('paused');
  }

  /**
   * 停止
   */
  stop(): void {
    this.lastPlaybackProgress = this.getPlaybackProgress();
    this.playbackProgress = null;
    this.playbackGeneration++;
    this.activePlaybackNotes = [];
    this.playbackMeasures = [];
    this.clearLoopHandler();
    this.stopMetronomeWarmup();
    this.releaseVoices();
    if (!this.runtime) {
      this.setStatus('idle');
      this.onNoteHighlight?.(-1);
      return;
    }
    this.runtime.transport.stop();
    this.runtime.transport.loop = false;
    this.runtime.transport.cancel();
    this.setStatus('idle');
    this.onNoteHighlight?.(-1);
  }

  /**
   * 设置速度（BPM）
   */
  setTempo(bpm: number): void {
    this._tempo = bpm;
    if (this.runtime) {
      this.runtime.transport.bpm = bpm;
    }
  }

  /**
   * 获取当前播放状态
   */
  get status(): PlaybackStatus {
    return this._status;
  }

  /** 播放时间轴上的连续四分音符位置，从当前播放区间起算。 */
  get playbackBeat(): number {
    return Math.max(0, (this.runtime?.transport.beat ?? 0) - this.playbackDelayBeats);
  }

  /** 返回已走过的区间占整曲的比例，停止后保留终点供录音收尾。 */
  getPlaybackProgress(): number | undefined {
    const progress = this.playbackProgress;
    if (!progress || !this.runtime) return this.lastPlaybackProgress;
    const transport = this.runtime.transport;
    const beat = Math.max(0, (transport.presentationBeat ?? transport.beat) - this.playbackDelayBeats);
    const played = progress.completed ? progress.limitBeats : Math.min(beat, progress.limitBeats);
    return Math.min(1, played / progress.totalBeats);
  }

  /** 录音起播时读取当前调度，用于区分休止、反复和循环。 */
  getRecordingTimeline(): { readonly events: readonly ScheduledNote[]; readonly totalBeats: number } | null {
    if (!this.playbackProgress) return null;
    return { events: this.activePlaybackNotes, totalBeats: this.playbackProgress.totalBeats };
  }

  /** 获取与当前播放会话关联的原谱拍点；无播放会话时返回 null。 */
  getPlaybackPosition(): PlaybackPosition | null {
    if (!this.runtime || this._status === 'idle') return null;
    const beat = (this.runtime.transport.presentationBeat ?? this.runtime.transport.beat) - this.playbackDelayBeats;
    if (beat < 0) return null;
    return resolvePlaybackPosition(this.playbackMeasures, beat, this.playbackGeneration);
  }

  get tempo(): number {
    return this._tempo;
  }

  private setStatus(status: PlaybackStatus): void {
    this._status = status;
    this.onStatusChange?.(status);
  }

  private getInstrumentForEvent(event: ScheduledNote): PlaybackInstrument | undefined {
    const id = event.voiceId ?? 'upper';
    let voice = this.voices.get(id);
    const bank = this.playbackInstrumentId === null ? undefined : this.instrumentBanks.get(this.playbackInstrumentId);
    if (!voice && bank) {
      voice = bank.createVoice();
      this.voices.set(id, voice);
    }
    return voice;
  }

  /**
   * 销毁资源
   */
  dispose(): void {
    this.stop();
    this.audioGeneration++;
    this.instrumentGeneration++;
    this.instrumentLoads.clear();
    this.disposeVoices();
    for (const id of [...this.instrumentBanks.keys()]) this.disposeInstrumentBank(id);
    this.instrumentBankRecency = [];
    this.options.onInstrumentProgress?.(null);
    this.runtime?.dispose();
    this.runtime = null;
    this.isInitialized = false;
  }
}
