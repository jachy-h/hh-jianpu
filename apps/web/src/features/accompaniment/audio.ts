import type { Gain } from 'tone';
import { createPlaybackMeasures, resolvePlaybackPosition, scheduleNotes, sustainingNotes } from '@hh-jianpu/core';
import type { AccompanimentStyle, AccompanimentNote, InstrumentBank, PlaybackInstrument, PlaybackRuntime, Score } from '@hh-jianpu/core';
import { createToneRuntime, type InstrumentDefinition } from '../../adapters/audio/synth';
import { cachedInstrument, HARMONICA, HOME_PRESETS } from '../../services/timbres';
import type { ListenMode } from './config';

type Track = 'melody' | AccompanimentStyle;
const isFolk = (track: Track) => track === 'guzheng' || track === 'guqin';
const INSTRUMENTS: Record<Track, InstrumentDefinition> = {
  melody: HARMONICA,
  guzheng: cachedInstrument('guzheng', '古筝', { release: 0.56 }),
  guqin: cachedInstrument('guqin', '古琴', { release: 0.62 }),
  piano: HOME_PRESETS[0],
  guitar: HOME_PRESETS[1],
};
interface Channel {
  readonly voice: PlaybackInstrument;
  readonly bank: InstrumentBank;
  readonly gain: Gain;
}

export type Parts = Record<AccompanimentStyle, AccompanimentNote[]>;

/** 单一 Transport 驱动所有轨道。音色按需加载，切换时不重启旋律。 */
export class LabAudio {
  private runtime?: PlaybackRuntime;
  private pending?: Promise<PlaybackRuntime>;
  private channels = new Map<Track, Channel>();
  private loading = new Map<Track, Promise<Channel>>();
  private gains = new Map<Track, Gain>();
  private selected: AccompanimentStyle = 'guzheng';
  private mode: ListenMode = 'mix';
  private volume = 0.6;
  private session = 0;
  private change = 0;
  private disposed = false;
  private preview = false;
  private bars: ReturnType<typeof createPlaybackMeasures> = [];
  private notes: ReturnType<typeof scheduleNotes> = [];
  private offLoop?: () => void;
  private sequence = 0;
  private readonly ids = new Map<ReturnType<typeof scheduleNotes>[number], string>();

  constructor(private readonly onEnd: () => void, private readonly onNote: (index: number) => void) {}

  private async init() {
    const instruments = Object.entries(INSTRUMENTS).map(([key, definition]): InstrumentDefinition => ({
      id: key, label: definition.label,
      load: async (tone, output) => {
        const gain = new tone.Gain(0).connect(output);
        try {
          const bank = await definition.load(tone, gain);
          this.gains.set(key as Track, gain);
          return bank;
        } catch (error) { gain.dispose(); throw error; }
      },
    }));
    const runtime = await createToneRuntime(instruments);
    if (this.disposed) { runtime.dispose(); throw new Error('试听已结束'); }
    this.runtime = runtime;
    return runtime;
  }

  private load(track: Track) {
    const ready = this.channels.get(track);
    if (ready) return Promise.resolve(ready);
    const existing = this.loading.get(track);
    if (existing) return existing;
    const promise = this.runtime!.loadInstrument(track).then(bank => {
      const gain = this.gains.get(track)!;
      if (this.disposed) { bank.dispose(); gain.dispose(); throw new Error('试听已结束'); }
      const channel = { voice: bank.createVoice(), bank, gain };
      this.channels.set(track, channel);
      return channel;
    }).finally(() => this.loading.delete(track));
    this.loading.set(track, promise);
    return promise;
  }

  mix(mode: ListenMode, volume: number) {
    this.mode = mode;
    this.volume = volume;
    for (const [track, { gain }] of this.channels) {
      const level = track === 'melody' ? (mode === 'backing' || this.preview ? 0 : 1)
        : track !== this.selected ? 0 : this.preview ? 1 : mode === 'melody' ? 0 : volume;
      // JPW 钢琴与其他三种拨弦音色的实测响度差约 12 dB，仅在 Lab 内补偿。
      gain.gain.rampTo(level * (track === 'piano' ? 4 : 1), 0.015);
    }
  }

  async switchTo(style: AccompanimentStyle) {
    const token = ++this.change;
    await this.load(style);
    if (token !== this.change) return;
    if (style !== this.selected) this.channels.get(this.selected)?.voice.releaseAll();
    this.selected = style;
    this.mix(this.mode, this.volume);
  }

  setSpeed(bpm: number) {
    if (this.runtime) this.runtime.transport.bpm = bpm;
  }

  setLoop(loop: boolean) {
    if (this.runtime) this.runtime.transport.loop = loop && !this.preview;
  }

  position = () => {
    const clock = this.runtime?.transport;
    return clock && !this.preview ? resolvePlaybackPosition(this.bars, clock.presentationBeat ?? clock.beat, this.session) : null;
  };

  private schedule(track: Track, beat: number, end: number, frequency: number, velocity: number) {
    const clock = this.runtime!.transport;
    const id = String(++this.sequence);
    clock.schedule(time => {
      if (track === 'melody' || track === this.selected) this.channels.get(track)?.voice.noteOn({ id, frequency, velocity }, time);
    }, Math.max(0, beat));
    clock.schedule(time => this.channels.get(track)?.voice.noteOff(id, time), end);
    return id;
  }

  async play(score: Score | null, parts: Parts, style: AccompanimentStyle, bpm: number, loop: boolean) {
    this.stop();
    const token = this.session;
    this.preview = !score;
    const runtime = await (this.pending ??= this.init().catch(error => { this.pending = undefined; throw error; }));
    if (token !== this.session) return;
    await runtime.start();
    if (token !== this.session) return;
    await Promise.all([this.switchTo(style), score && this.load('melody')]);
    if (token !== this.session) return;
    const clock = runtime.transport;
    this.mix(this.mode, this.volume);
    clock.cancel();
    clock.beat = 0;
    clock.bpm = score ? bpm : 60;
    this.bars = score ? createPlaybackMeasures(score, null) : [];
    const end = this.bars[this.bars.length - 1]?.endBeat ?? 2;
    clock.setLoopPoints(0, end);
    this.setLoop(loop);
    // Transport 在循环点先跳回开头，末拍的 noteOff 不会触发，需在此补发。
    const finalStrings: { track: Track; id: string }[] = [];
    const release = (time: number) => {
      this.release(time, true);
      for (const { track, id } of finalStrings) this.channels.get(track)?.voice.noteOff(id, time);
    };
    clock.onLoop(release);
    this.offLoop = () => clock.offLoop(release);
    if (score) {
      this.notes = scheduleNotes(score);
      for (const note of this.notes) {
        const { startBeat, frequency, index } = note;
        if (frequency) this.ids.set(note, this.schedule('melody', startBeat,
          startBeat + (note.soundingDurationBeats ?? note.durationBeats), frequency, 0.8));
        clock.schedule(time => runtime.draw.schedule(() => {
          if (token === this.session && !this.paused) this.onNote(index);
        }, time), Math.max(0, startBeat));
      }
      for (const [key, events] of Object.entries(parts)) {
        for (const event of events) {
          const track = key as Track;
          const off = event.startBeat + event.durationBeats;
          const id = this.schedule(track, event.startBeat, off, 440 * 2 ** ((event.midi - 69) / 12), event.velocity);
          if (isFolk(track) && off >= end - 1e-6) finalStrings.push({ track, id });
        }
      }
    } else {
      this.schedule(style, 0, 1.85, style === 'guqin' ? 98 : 261.63, 0.85);
    }
    clock.schedule(time => runtime.draw.schedule(() => {
      if (token === this.session && !clock.loop && !this.paused) { this.finish(true); this.onEnd(); }
    }, time), end);
    clock.start();
  }

  private paused = false;
  pause() {
    this.paused = true;
    this.runtime?.transport.pause();
    this.release();
  }

  resume() {
    const runtime = this.runtime!;
    this.paused = false;
    for (const note of sustainingNotes(this.notes, runtime.transport.beat)) {
      if (!note.frequency) continue;
      const id = this.ids.get(note)!;
      const channel = this.channels.get('melody')!;
      channel.voice.noteOn({ id, frequency: note.frequency, resumed: true, velocity: 0.8 }, runtime.now());
    }
    runtime.transport.start();
  }

  private release(time?: number, keepTails = false) {
    for (const [track, { voice }] of this.channels) {
      // 让已经安排好的民乐淡出自然完成，手动中断时仍须立即止音。
      if (!keepTails || !isFolk(track)) voice.releaseAll(time);
    }
  }

  stop() {
    this.finish(false);
  }

  private finish(natural: boolean) {
    this.ids.clear();
    this.session++;
    this.change++;
    this.paused = false;
    this.offLoop?.();
    this.offLoop = undefined;
    this.runtime?.transport.stop();
    this.release(undefined, natural);
  }

  dispose() {
    this.disposed = true;
    this.stop();
    for (const { voice, bank, gain } of this.channels.values()) {
      voice.dispose();
      bank.dispose();
      gain.dispose();
    }
    this.channels.clear();
    this.runtime?.dispose();
  }
}
