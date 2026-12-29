import type { LayeredClock } from './clock';
import { midiToFrequency } from './model';
import { buildMelodyPlan, buildMetronomePlan, type MelodyNotePlan, type MetronomeClickPlan } from './schedule';
import type { LayeredEvent } from './types';

export interface LayeredAudioChannels {
  readonly melody: boolean;
  readonly metronome: boolean;
}

interface ScheduledVoice {
  readonly osc: OscillatorNode;
  readonly gain: GainNode;
}

type AudioContextConstructor = new () => AudioContext;

function getAudioContextConstructor(): AudioContextConstructor | null {
  if (typeof window === 'undefined') return null;
  const scope = window as typeof window & { readonly webkitAudioContext?: AudioContextConstructor };
  return scope.AudioContext ?? scope.webkitAudioContext ?? null;
}

/**
 * 分层排版 Web Audio 执行层。
 * 所有节点的 when 都来自 schedule.ts 的同一时钟锚点；rAF 不参与发声计时。
 */
export class LayeredAudioEngine {
  private context: AudioContext | null = null;
  private master: GainNode | null = null;
  private melodyVoices = new Set<ScheduledVoice>();
  private clickVoices = new Set<ScheduledVoice>();

  constructor(
    private readonly events: readonly LayeredEvent[],
    private readonly totalBeats: number,
    private readonly beatsPerBar: number,
  ) {}

  /** 时钟取值域：上下文存在时返回音频时间，否则返回 null 由调用方回退。 */
  now(): number | null {
    return this.context ? this.context.currentTime : null;
  }

  get isReady(): boolean {
    return this.context !== null;
  }

  /** 首次播放时在用户手势内创建并恢复 AudioContext。 */
  async ensureStarted(): Promise<boolean> {
    try {
      if (!this.context) {
        const Constructor = getAudioContextConstructor();
        if (!Constructor) return false;
        const context = new Constructor();
        const master = context.createGain();
        master.gain.value = 0.62;
        master.connect(context.destination);
        this.context = context;
        this.master = master;
      }
      if (this.context.state === 'suspended') await this.context.resume();
      return this.context.state === 'running';
    } catch {
      this.dispose();
      return false;
    }
  }

  /** 按当前时钟锚点重排旋律与节拍器，用于播放、跳转与改速。 */
  reschedule(clock: LayeredClock, channels: LayeredAudioChannels): void {
    this.cancelMelody();
    this.cancelClicks();
    if (!this.context || !this.master) return;
    const anchor = clock.captureAnchor();
    if (anchor.status !== 'playing') return;
    if (channels.metronome) this.scheduleClicks(anchor);
    if (channels.melody) this.scheduleMelody(anchor);
  }

  /** 只重排旋律通道；切换节拍器开关时不会打断旋律。 */
  rescheduleMelody(clock: LayeredClock, enabled: boolean): void {
    this.cancelMelody();
    if (!enabled || !this.context || !this.master) return;
    const anchor = clock.captureAnchor();
    if (anchor.status !== 'playing') return;
    this.scheduleMelody(anchor);
  }

  /** 只重排节拍器通道。 */
  rescheduleMetronome(clock: LayeredClock, enabled: boolean): void {
    this.cancelClicks();
    if (!enabled || !this.context || !this.master) return;
    const anchor = clock.captureAnchor();
    if (anchor.status !== 'playing') return;
    this.scheduleClicks(anchor);
  }

  cancelAll(): void {
    this.cancelMelody();
    this.cancelClicks();
  }

  dispose(): void {
    this.cancelAll();
    const context = this.context;
    this.context = null;
    this.master?.disconnect();
    this.master = null;
    if (context && context.state !== 'closed') {
      void context.close().catch(() => undefined);
    }
  }

  private scheduleMelody(anchor: ReturnType<LayeredClock['captureAnchor']>): void {
    buildMelodyPlan(this.events, anchor).forEach(plan => this.scheduleTone(plan));
  }

  private scheduleClicks(anchor: ReturnType<LayeredClock['captureAnchor']>): void {
    buildMetronomePlan(anchor, this.totalBeats, this.beatsPerBar)
      .forEach(plan => this.scheduleClick(plan));
  }

  private scheduleTone(plan: MelodyNotePlan): void {
    const context = this.context;
    const master = this.master;
    if (!context || !master) return;
    const startAt = Math.max(plan.when, context.currentTime + 0.004);
    const duration = Math.max(0.04, plan.durationSeconds * 0.9);
    const attackEnd = startAt + Math.min(0.02, duration * 0.25);
    const sustainPoint = startAt + duration * 0.6;
    const releaseAt = startAt + duration;

    const osc = context.createOscillator();
    const gain = context.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(midiToFrequency(plan.midi), startAt);
    gain.gain.setValueAtTime(0.0001, startAt);
    gain.gain.exponentialRampToValueAtTime(0.2, attackEnd);
    gain.gain.exponentialRampToValueAtTime(0.09, Math.max(sustainPoint, attackEnd + 0.001));
    gain.gain.exponentialRampToValueAtTime(0.0001, Math.max(releaseAt, sustainPoint + 0.001));
    osc.connect(gain);
    gain.connect(master);
    this.trackVoice(this.melodyVoices, { osc, gain }, startAt, Math.max(releaseAt, sustainPoint + 0.001) + 0.02);
  }

  private scheduleClick(plan: MetronomeClickPlan): void {
    const context = this.context;
    const master = this.master;
    if (!context || !master) return;
    const startAt = Math.max(plan.when, context.currentTime + 0.003);
    const osc = context.createOscillator();
    const gain = context.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(plan.downbeat ? 1568 : 988, startAt);
    gain.gain.setValueAtTime(0.0001, startAt);
    gain.gain.exponentialRampToValueAtTime(plan.downbeat ? 0.16 : 0.09, startAt + 0.004);
    gain.gain.exponentialRampToValueAtTime(0.0001, startAt + 0.055);
    osc.connect(gain);
    gain.connect(master);
    this.trackVoice(this.clickVoices, { osc, gain }, startAt, startAt + 0.07);
  }

  private trackVoice(bucket: Set<ScheduledVoice>, voice: ScheduledVoice, startAt: number, stopAt: number): void {
    const { osc, gain } = voice;
    bucket.add(voice);
    osc.onended = () => {
      bucket.delete(voice);
      try {
        osc.disconnect();
        gain.disconnect();
      } catch {
        // 节点已断开时无需处理。
      }
    };
    osc.start(startAt);
    osc.stop(stopAt);
  }

  private cancelVoices(bucket: Set<ScheduledVoice>): void {
    bucket.forEach(({ osc, gain }) => {
      osc.onended = null;
      try {
        osc.stop();
      } catch {
        // 尚未开始或已停止的节点调用 stop 可能抛错，忽略即可。
      }
      try {
        osc.disconnect();
        gain.disconnect();
      } catch {
        // 已断开时忽略。
      }
    });
    bucket.clear();
  }

  private cancelMelody(): void {
    this.cancelVoices(this.melodyVoices);
  }

  private cancelClicks(): void {
    this.cancelVoices(this.clickVoices);
  }
}
