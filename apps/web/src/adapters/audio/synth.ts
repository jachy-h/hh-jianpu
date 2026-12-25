import type * as Tone from 'tone';
import { Player as SharedPlayer } from '@hh-jianpu/core';
import type { BeatTransport, PlaybackRuntime, PlayerOptions as SharedPlayerOptions } from '@hh-jianpu/core';
import { createPlaybackOutput } from './audio-output';
import { TRIANGLE_INSTRUMENT } from './triangle-instrument';
import type { InstrumentDefinition } from './instrument';
export type { InstrumentDefinition, InstrumentBank, PlaybackInstrument } from './instrument';

export interface PlayerOptions {
  readonly instruments?: readonly InstrumentDefinition[];
  readonly instrumentId?: string;
  readonly instrumentFallback?: SharedPlayerOptions['instrumentFallback'];
  readonly onInstrumentProgress?: (progress: number | null) => void;
  readonly maxResidentInstrumentBanks?: SharedPlayerOptions['maxResidentInstrumentBanks'];
}

interface OutputState {
  gain: Tone.Gain | null;
  muted: boolean;
}

function applyOutputMute(state: OutputState): void {
  const param = state.gain?.gain;
  if (param) param.value = state.muted ? 0 : 1;
}

/** Web 音频门面：音乐编排仍由 core Player 负责，Tone 只负责执行。 */
export class Player extends SharedPlayer {
  private outputState: OutputState;

  constructor(options: PlayerOptions = {}) {
    const instruments = options.instruments ?? [TRIANGLE_INSTRUMENT];
    // 运行时在首次播放时才创建，用闭包持有混音增益，避免把静音能力泄漏进 core。
    const outputState: OutputState = { gain: null, muted: false };
    super({ instruments, instrumentId: options.instrumentId, instrumentFallback: options.instrumentFallback,
      onInstrumentProgress: options.onInstrumentProgress,
      maxResidentInstrumentBanks: options.maxResidentInstrumentBanks,
      runtime: () => createToneRuntime(instruments, {
        onOutputReady: gain => { outputState.gain = gain; applyOutputMute(outputState); },
        onOutputDisposed: () => { outputState.gain = null; },
      }) });
    this.outputState = outputState;
  }

  /** 录音时静音扬声器输出，但保留 Transport 时间轴、高亮与节拍动画。 */
  setOutputMuted(muted: boolean): void {
    this.outputState.muted = muted;
    applyOutputMute(this.outputState);
  }
}

let transportOwner: symbol | null = null;

interface OutputHooks {
  readonly onOutputReady?: (gain: Tone.Gain) => void;
  readonly onOutputDisposed?: () => void;
}

/** 提供共享播放时钟与混音保护，供独立实验室使用。 */
export async function createToneRuntime(instruments: readonly InstrumentDefinition[], hooks: OutputHooks = {}): Promise<PlaybackRuntime> {
  const tone = await import('tone');
  const source = tone.getTransport();
  const token = Symbol('web-playback');
  const ownsTransport = () => transportOwner === token;
  const output = createPlaybackOutput(tone);
  hooks.onOutputReady?.(output.input);
  const click = new tone.Synth({ oscillator: { type: 'triangle' }, envelope: {
    attack: 0.001, decay: 0.04, sustain: 0, release: 0.04,
  } }).connect(output.input);
  const ticks = (beat: number): string => `${Math.max(0, Math.round(beat * source.PPQ))}i`;
  const transport: BeatTransport = {
    get beat() { return Number(source.ticks) / source.PPQ; },
    get presentationBeat() {
      return typeof source.getTicksAtTime === 'function' && typeof tone.getContext === 'function'
        ? source.getTicksAtTime(tone.getContext().immediate()) / source.PPQ : Number(source.ticks) / source.PPQ;
    },
    set beat(value) { if (ownsTransport()) source.ticks = value * source.PPQ; },
    get bpm() { return source.bpm.value; }, set bpm(value) { if (ownsTransport()) source.bpm.value = value; },
    get loop() { return source.loop; }, set loop(value) { if (ownsTransport()) source.loop = value; },
    schedule: (callback, beat) => { if (ownsTransport()) source.schedule(callback, ticks(beat)); },
    setLoopPoints: (start, end) => { if (ownsTransport()) source.setLoopPoints(ticks(start), ticks(end)); },
    onLoop: callback => { if (ownsTransport()) source.on('loopEnd', callback); },
    offLoop: callback => { source.off('loopEnd', callback); },
    start: () => { if (ownsTransport()) source.start(); }, pause: () => { if (ownsTransport()) source.pause(); },
    stop: () => { if (ownsTransport()) { source.stop(); source.cancel(); transportOwner = null; } },
    cancel: () => { if (ownsTransport()) source.cancel(); },
  };
  return {
    delay: (callback, seconds) => { const timer = setTimeout(callback, seconds * 1000); return () => clearTimeout(timer); },
    transport, draw: tone.getDraw(), start: async () => {
      if (transportOwner && !ownsTransport()) throw new Error('另一个播放器正在使用音频，请先停止它');
      transportOwner = token;
      try { await tone.start(); } catch (error) { if (ownsTransport()) transportOwner = null; throw error; }
    }, now: () => tone.now(),
    click: (frequency, time, strong = false) => {
      click.volume.value = strong ? -4 : -12;
      click.triggerAttackRelease(frequency, '64n', time);
    },
    loadInstrument: async (id, onProgress) => {
      const definition = instruments.find(item => item.id === id);
      if (!definition) throw new Error('未知播放音色');
      return definition.load(tone, output.input, onProgress);
    },
    dispose: () => { transport.stop(); click.dispose(); output.dispose(); hooks.onOutputDisposed?.(); },
  };
}
