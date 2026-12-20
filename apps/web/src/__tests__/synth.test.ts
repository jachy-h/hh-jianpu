import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Player, type PlayerOptions } from '../adapters/audio/synth.js';
import { parse } from '@hh-jianpu/core';
import type { InstrumentBank, InstrumentDefinition } from '../adapters/audio/instruments.js';

const audio = vi.hoisted(() => {
  const events: { callback: (time: number) => void; time: string }[] = [];
  const draw: (() => void)[] = [];
  const transport = {
    PPQ: 192, ticks: 0, bpm: { value: 120 }, loop: false,
    start: vi.fn(), stop: vi.fn(), pause: vi.fn(), cancel: vi.fn(() => { events.length = 0; }),
    setLoopPoints: vi.fn(), on: vi.fn(), off: vi.fn(),
    schedule: vi.fn((callback: (time: number) => void, time: string) => { events.push({ callback, time }); }),
  };
  return { events, draw, transport, start: vi.fn(async () => {}), attack: vi.fn(), release: vi.fn(), voices: vi.fn() };
});
vi.mock('tone', () => {
  class Voice {
    volume = { value: 0 };
    gain = { value: 1 };
    constructor() { audio.voices(); }
    envelope = { release: 0.4 };
    toDestination() { return this; }
    connect() { return this; }
    now() { return 0; }
    triggerAttack = audio.attack;
    triggerRelease = audio.release;
    triggerAttackRelease = audio.attack;
    releaseAll = audio.release;
    dispose = vi.fn();
  }
  return {
    Gain: Voice, WaveShaper: Voice, Synth: Voice, PolySynth: Voice, start: audio.start, now: () => 0,
    getTransport: () => audio.transport,
    getDraw: () => ({ schedule: (callback: () => void) => audio.draw.push(callback) }),
  };
});

const makePlayer = () => {
  const player = new Player();
  player.loadScore(parse('Q | 1 2 3 4 | 5 6 7 1 |').score!);
  return player;
};

const makeBank = (): InstrumentBank => ({
  createVoice: vi.fn(() => ({ noteOn: vi.fn(), noteOff: vi.fn(), releaseAll: vi.fn(), dispose: vi.fn() })),
  dispose: vi.fn(),
});

const makePlayerWithFallback = (
  load: InstrumentDefinition['load'],
  fallbackBank: InstrumentBank,
  timeoutMs: NonNullable<PlayerOptions['instrumentFallback']>['timeoutMs'] = 2000,
) => {
  const player = new Player({
    instruments: [
      { id: 'sample', label: '采样', load },
      { id: 'fallback', label: '合成音', load: async () => fallbackBank },
    ],
    instrumentFallback: { id: 'fallback', timeoutMs },
  });
  player.loadScore(parse('1 - - - |').score!);
  player.setMetronomeEnabled(false);
  return player;
};

describe('Player lifecycle and musical timing', () => {
  beforeEach(() => { vi.useFakeTimers(); vi.clearAllMocks(); audio.events.length = 0; audio.draw.length = 0; });
  afterEach(() => { vi.useRealTimers(); });

  it('adds the requested silent beats after a practice loop', async () => {
    const player = makePlayer();
    player.setLoopRange({ startMeasure: 1, endMeasure: 1 });
    player.setLoopGapBeats(2);
    await player.play();
    expect(audio.transport.setLoopPoints).toHaveBeenCalledWith('0i', '1152i');
    for (const [beat, remaining] of [[3, 0], [4, 2], [5, 1], [0, 0]]) {
      audio.transport.ticks = 192 * beat;
      expect(player.getLoopCountdown()).toBe(remaining);
    }
    player.dispose();
  });

  it('reports continuous written positions through pause, repeat and selection loops', async () => {
    const player = new Player();
    player.loadScore(parse('Q ||: 1 2 | 3 4 :|| 5 6 |').score!);
    player.setMetronomeEnabled(false);
    audio.transport.ticks = 0;
    await player.play();
    audio.transport.ticks = 192 * 4.5;
    expect(player.getPlaybackPosition()).toMatchObject({ measureNumber: 1, writtenBeat: 0.5, occurrence: 2 });
    player.pause();
    expect(player.getPlaybackPosition()).toMatchObject({ measureNumber: 1, writtenBeat: 0.5 });
    player.setTempo(60);
    await player.play();
    expect(player.getPlaybackPosition()).toMatchObject({ measureNumber: 1, writtenBeat: 0.5 });
    player.stop();
    expect(player.getPlaybackPosition()).toBeNull();
    player.setLoopRange({ startMeasure: 2, endMeasure: 3 });
    audio.transport.ticks = 0;
    await player.play();
    audio.transport.ticks = 192 * 1.5;
    expect(player.getPlaybackPosition()).toMatchObject({ measureNumber: 2, writtenBeat: 3.5 });
    audio.transport.ticks = 0;
    expect(player.getPlaybackPosition()).toMatchObject({ measureNumber: 2, writtenBeat: 2 });
    player.dispose();
  });

  it('hides the position during playback delay and clears it when loading another score', async () => {
    const player = makePlayer();
    player.setMetronomeEnabled(false);
    audio.transport.ticks = 0;
    expect(player.getPlaybackPosition()).toBeNull();
    await player.play(2);
    audio.transport.ticks = 192;
    expect(player.getPlaybackPosition()).toBeNull();
    audio.transport.ticks = 192 * 2.5;
    const position = player.getPlaybackPosition();
    expect(position).toMatchObject({ measureNumber: 1, writtenBeat: 0.5 });
    player.loadScore(parse('Q 5 6 7 1 |').score!);
    expect(player.getPlaybackPosition()).toBeNull();
    audio.transport.ticks = 0;
    await player.play();
    expect(player.getPlaybackPosition()?.session).not.toBe(position?.session);
    player.dispose();
    expect(player.getPlaybackPosition()).toBeNull();
  });

  it('保留停止前的录音进度，按整首演奏拍数计入休止、延音和反复', async () => {
    const player = new Player();
    player.loadScore(parse('Q ||: 1 0 | 3 - :|| 5 6 |').score!);
    player.setMetronomeEnabled(false);
    audio.transport.ticks = 0;
    await player.play(2);
    audio.transport.ticks = 192;
    expect(player.getPlaybackProgress()).toBe(0);
    audio.transport.ticks = 192 * 4;
    player.pause();
    player.setTempo(60);
    expect(player.getPlaybackProgress()).toBe(0.2);
    await player.play();
    audio.transport.ticks = 192 * 7;
    player.stop();
    audio.transport.ticks = 0;
    expect(player.getPlaybackProgress()).toBe(0.5);
    player.stop();
    expect(player.getPlaybackProgress()).toBe(0.5);
    player.dispose();
  });

  it('选中中段时从区间起点计进度，回绕后最多累计一个区间', async () => {
    const player = makePlayer();
    player.setLoopRange({ startMeasure: 2, endMeasure: 2 });
    player.setMetronomeEnabled(false);
    audio.transport.ticks = 0;
    await player.play();
    expect(player.getPlaybackProgress()).toBe(0);
    audio.transport.ticks = 192;
    expect(player.getPlaybackProgress()).toBe(0.125);
    const loopEnd = audio.transport.on.mock.calls[0][1] as (time: number) => void;
    loopEnd(2);
    audio.draw.splice(0).forEach(callback => callback());
    audio.transport.ticks = 0;
    expect(player.getPlaybackProgress()).toBe(0.5);
    loopEnd(4);
    audio.draw.splice(0).forEach(callback => callback());
    audio.transport.ticks = 192;
    player.stop();
    expect(player.getPlaybackProgress()).toBe(0.5);
    player.dispose();
  });

  it('正常播到曲末时保留 100% 进度，即使时钟随后复位', async () => {
    const player = makePlayer();
    player.setMetronomeEnabled(false);
    audio.transport.ticks = 0;
    await player.play();
    const endEvents = audio.events.filter(event => event.time === '1536i');
    endEvents.forEach(event => event.callback(4));
    audio.draw.splice(0).forEach(callback => callback());
    expect(player.status).toBe('idle');
    expect(player.getPlaybackProgress()).toBe(1);
    player.dispose();
  });

  it('does not let a second instance cancel the active Web transport', async () => {
    const first = makePlayer(); const second = makePlayer();
    first.setLoopRange({ startMeasure: 1, endMeasure: 1 });
    await first.play();
    const count = audio.events.length;
    await expect(second.play()).rejects.toThrow('另一个播放器');
    second.dispose();
    expect(audio.events).toHaveLength(count);
    expect(audio.transport.loop).toBe(true);
    expect(audio.transport.stop).not.toHaveBeenCalled();
    first.dispose();
    expect(audio.transport.stop).toHaveBeenCalledOnce();
  });

  it.each([['轻奏', 0.58], ['重音', 1.18], ['推弓', undefined]] as const)('passes %s dynamics to the voice', async (name, velocity) => {
    const voice = { noteOn: vi.fn(), noteOff: vi.fn(), releaseAll: vi.fn(), dispose: vi.fn() };
    const player = new Player({ instruments: [{ id: 'folk', label: '民乐', load: async () => ({
      createVoice: () => voice, dispose: vi.fn(),
    }) }] });
    player.loadScore(parse('1{' + name + '} 2 3 4 |').score!);
    player.setMetronomeEnabled(false);
    await player.play();
    audio.events[0].callback(0);
    expect(voice.noteOn.mock.calls[0][0].velocity).toBe(velocity);
    player.dispose();
  });

  it('sends noteOff at the full prolongation tick and follows a changed tempo instead of fixing seconds at onset', async () => {
    const voice = { noteOn: vi.fn(), noteOff: vi.fn(), releaseAll: vi.fn(), dispose: vi.fn() };
    const player = new Player({ instruments: [{ id: 'event-test', label: '事件测试', load: async () => ({
      createVoice: () => voice, dispose: vi.fn(),
    }) }] });
    player.loadScore(parse('1 - - - |').score!);
    player.setMetronomeEnabled(false);
    await player.play();
    audio.events[0].callback(0);
    const note = voice.noteOn.mock.calls[0][0];
    expect(voice.noteOff).not.toHaveBeenCalled();
    const off = audio.events.find(event => event.time === '768i')!;
    player.setTempo(60);
    off.callback(4);
    expect(voice.noteOff).toHaveBeenCalledWith(note.id, 4);
    player.dispose();
  });

  it('ends a loop boundary note and assigns a new ID for its next occurrence', async () => {
    const voice = { noteOn: vi.fn(), noteOff: vi.fn(), releaseAll: vi.fn(), dispose: vi.fn() };
    const player = new Player({ instruments: [{ id: 'loop-test', label: '循环测试', load: async () => ({
      createVoice: () => voice, dispose: vi.fn(),
    }) }] });
    player.loadScore(parse('1 - - - |').score!);
    player.setLoopRange({ startMeasure: 1, endMeasure: 1 });
    player.setMetronomeEnabled(false);
    await player.play();
    const onset = audio.events[0];
    onset.callback(0);
    const firstId = voice.noteOn.mock.calls[0][0].id;
    const loopEnd = audio.transport.on.mock.calls[0][1] as (time: number) => void;
    loopEnd(2);
    expect(voice.noteOff).toHaveBeenCalledWith(firstId, 2);
    onset.callback(2);
    expect(voice.noteOn.mock.calls[1][0].id).not.toBe(firstId);
    player.dispose();
    expect(audio.transport.off).toHaveBeenCalledWith('loopEnd', loopEnd);
  });

  it('routes a registered instrument through independent voice and articulation channels', async () => {
    const channels: { attack: ReturnType<typeof vi.fn>; release: ReturnType<typeof vi.fn> }[] = [];
    const bank: InstrumentBank = {
      createVoice: () => {
        const channel = { attack: vi.fn(), release: vi.fn() };
        channels.push(channel);
        return { noteOn: channel.attack, noteOff: vi.fn(), releaseAll: channel.release, dispose: vi.fn() };
      },
      dispose: vi.fn(),
    };
    const load = vi.fn(async () => bank);
    const player = new Player({ instruments: [{ id: 'test-piano', label: '测试钢琴', load }] });
    player.loadScore(parse('Q[upper] 1! 2 3 4 |\nQ[lower] 1 - - - |').score!);
    player.setMetronomeEnabled(false);
    await player.play();
    expect(channels).toHaveLength(2);
    audio.events.filter(event => event.time === '0i').forEach(event => event.callback(0));
    expect(channels[0].attack).toHaveBeenCalledWith(expect.objectContaining({ staccato: true }), 0);
    expect(audio.events.some(event => event.time === '48i')).toBe(true);
    expect(channels[1].attack).toHaveBeenCalledTimes(1);
    player.setVoiceMuted('lower', true);
    expect(channels[1].release).toHaveBeenCalledOnce();
    expect(channels[0].release).not.toHaveBeenCalled();
    player.pause();
    await player.play();
    expect(load).toHaveBeenCalledOnce();
    player.dispose();
    expect(bank.dispose).toHaveBeenCalledOnce();
  });

  it('reuses pending and finished banks across instrument switches without reviving old playback', async () => {
    let finish: ((bank: InstrumentBank) => void) | undefined;
    const makeVoice = () => ({ noteOn: vi.fn(), noteOff: vi.fn(), releaseAll: vi.fn(), dispose: vi.fn() });
    const slowBank = { createVoice: vi.fn(makeVoice), dispose: vi.fn() };
    const fastVoice = makeVoice();
    const fastBank = { createVoice: vi.fn(() => fastVoice), dispose: vi.fn() };
    const loadSlow = vi.fn<InstrumentDefinition['load']>((_tone, _output, report) => new Promise(resolve => {
      report?.(1, 2);
      finish = resolve;
    }));
    const loadFast = vi.fn(async () => fastBank);
    const progress = vi.fn();
    const player = new Player({ instruments: [
      { id: 'slow', label: '慢速采样', load: loadSlow },
      { id: 'fast', label: '合成音', load: loadFast },
    ], onInstrumentProgress: progress });
    player.loadScore(parse('1 - - - |').score!);
    const oldPlay = player.play();
    await vi.waitFor(() => expect(finish).toBeDefined());
    player.setInstrument('fast');
    await player.play();
    expect(audio.transport.start).toHaveBeenCalledOnce();
    player.setInstrument('slow');
    expect(fastVoice.dispose).toHaveBeenCalledOnce();
    const preload = player.preloadInstrument();
    await vi.waitFor(() => expect(progress).toHaveBeenLastCalledWith(0.5));
    finish!(slowBank);
    await Promise.all([oldPlay, preload]);
    expect(slowBank.createVoice).not.toHaveBeenCalled();
    expect(audio.transport.start).toHaveBeenCalledOnce();
    await player.play();
    player.setInstrument('fast');
    await player.play();
    player.setInstrument('slow');
    await player.play();
    expect(loadSlow).toHaveBeenCalledOnce();
    expect(loadFast).toHaveBeenCalledOnce();
    expect(audio.transport.start).toHaveBeenCalledTimes(4);
    expect(slowBank.dispose).not.toHaveBeenCalled();
    expect(fastBank.dispose).not.toHaveBeenCalled();
    player.dispose();
    expect(slowBank.dispose).toHaveBeenCalledOnce();
    expect(fastBank.dispose).toHaveBeenCalledOnce();
  });

  it('disposes a pending bank once if the player is disposed before it finishes', async () => {
    let finish: ((bank: InstrumentBank) => void) | undefined;
    const bank = { createVoice: vi.fn(), dispose: vi.fn() };
    const player = new Player({ instruments: [{ id: 'sample', label: '采样',
      load: () => new Promise(resolve => { finish = resolve; }) }] });
    const preload = player.preloadInstrument();
    await vi.waitFor(() => expect(finish).toBeDefined());
    player.dispose();
    finish!(bank);
    await preload;
    expect(bank.dispose).toHaveBeenCalledOnce();
  });

  it('allows retry after sample loading fails and waits for the bank before counting warmup beats', async () => {
    let finish: ((bank: InstrumentBank) => void) | undefined;
    const load = vi.fn<InstrumentDefinition['load']>()
      .mockRejectedValueOnce(new Error('sample unavailable'))
      .mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }));
    const player = new Player({ instruments: [{ id: 'sample', label: '采样', load }] });
    await expect(player.play()).rejects.toThrow('sample unavailable');
    expect(audio.transport.start).not.toHaveBeenCalled();
    const beat = vi.fn();
    const warmup = player.startMetronomeWarmup(4, vi.fn(), beat);
    await vi.waitFor(() => expect(finish).toBeDefined());
    expect(beat).not.toHaveBeenCalled();
    finish!({ createVoice: vi.fn(), dispose: vi.fn() });
    await warmup;
    expect(beat).toHaveBeenCalledWith(4);
    player.dispose();
  });

  it('shares background loading with playback and keeps a stopped request cancelled', async () => {
    let finish: ((bank: InstrumentBank) => void) | undefined;
    const load = vi.fn<InstrumentDefinition['load']>(
      (_tone, _output, onProgress) => new Promise(resolve => {
        onProgress?.(1, 2);
        finish = resolve;
      }),
    );
    const progress = vi.fn();
    const player = new Player({ instruments: [{ id: 'sample', label: '采样', load }], onInstrumentProgress: progress });
    const preloading = player.preloadInstrument();
    await vi.waitFor(() => expect(finish).toBeDefined());
    expect(audio.start).not.toHaveBeenCalled();
    expect(audio.transport.start).not.toHaveBeenCalled();
    expect(progress).toHaveBeenCalledWith(0.5);
    const playing = player.play();
    await vi.waitFor(() => expect(audio.start).toHaveBeenCalledOnce());
    player.stop();
    finish!({ createVoice: vi.fn(), dispose: vi.fn() });
    await Promise.all([preloading, playing]);
    expect(load).toHaveBeenCalledOnce();
    expect(progress).toHaveBeenLastCalledWith(null);
    expect(audio.transport.start).not.toHaveBeenCalled();
    await player.play();
    expect(load).toHaveBeenCalledOnce();
    expect(audio.transport.start).toHaveBeenCalledOnce();
    player.dispose();
  });

  it.each([
    { policy: 'timed fallback', timeoutMs: 2000 },
    { policy: 'wait for the selected instrument', timeoutMs: () => undefined },
  ])('falls back on load failure and retries on the next play ($policy)', async ({ timeoutMs }) => {
    const sample = makeBank();
    const fallback = makeBank();
    const load = vi.fn<InstrumentDefinition['load']>()
      .mockRejectedValueOnce(new Error('sample unavailable')).mockResolvedValueOnce(sample);
    const player = makePlayerWithFallback(load, fallback, timeoutMs);
    await player.play();
    expect(player.instrumentId).toBe('sample');
    expect(player.activeInstrumentId).toBe('fallback');
    expect(fallback.createVoice).toHaveBeenCalledOnce();
    player.stop();
    await player.play();
    expect(player.activeInstrumentId).toBe('sample');
    expect(sample.createVoice).toHaveBeenCalledOnce();
    expect(load).toHaveBeenCalledTimes(2);
    player.dispose();
  });

  it('reuses one pending and decoded bank across idle preloads, slow playback and score changes', async () => {
    const sample = makeBank();
    const fallback = makeBank();
    let finish!: (bank: InstrumentBank) => void;
    const load = vi.fn<InstrumentDefinition['load']>(() => new Promise(resolve => { finish = resolve; }));
    const player = makePlayerWithFallback(load, fallback, id => id === 'sample' ? undefined : 2000);

    const homepagePreload = player.preloadInstrument();
    const scorePreload = player.preloadInstrument();
    const playback = player.play();
    try {
      await vi.waitFor(() => {
        expect(finish).toBeDefined();
        expect(audio.start).toHaveBeenCalledOnce();
      });
      await vi.advanceTimersByTimeAsync(2500);
      expect(load).toHaveBeenCalledOnce();
      expect(audio.transport.start).not.toHaveBeenCalled();
      expect(player.activeInstrumentId).toBeNull();

      finish(sample);
      await Promise.all([homepagePreload, scorePreload, playback]);
      expect(player.activeInstrumentId).toBe('sample');
      expect(fallback.createVoice).not.toHaveBeenCalled();

      player.loadScore(parse('Q 5 6 7 1 |').score!);
      await player.preloadInstrument();
      await player.play();
      expect(load).toHaveBeenCalledOnce();
      expect(player.activeInstrumentId).toBe('sample');
    } finally {
      player.dispose();
    }
  });

  it('keeps only the configured number of decoded instrument banks and evicts the least recently used', async () => {
    const banks = { a: makeBank(), b: makeBank(), c: makeBank() };
    const player = new Player({
      instruments: Object.entries(banks).map(([id, bank]) => ({ id, label: id, load: async () => bank })),
      instrumentId: 'a',
      maxResidentInstrumentBanks: 2,
    });
    player.loadScore(parse('1 - - - |').score!);
    player.setMetronomeEnabled(false);
    await player.preloadInstrument();
    player.setInstrument('b');
    await player.preloadInstrument();
    player.setInstrument('c');
    await player.preloadInstrument();
    expect(banks.a.dispose).toHaveBeenCalledOnce();
    expect(banks.b.dispose).not.toHaveBeenCalled();
    expect(banks.c.dispose).not.toHaveBeenCalled();
    player.dispose();
    expect(banks.b.dispose).toHaveBeenCalledOnce();
    expect(banks.c.dispose).toHaveBeenCalledOnce();
  });

  it('keeps the selected and fallback banks even when they temporarily exceed a limit of one', async () => {
    const sample = makeBank();
    const fallback = makeBank();
    let finish!: (bank: InstrumentBank) => void;
    const load = vi.fn<InstrumentDefinition['load']>(() => new Promise(resolve => { finish = resolve; }));
    const player = new Player({
      instruments: [
        { id: 'sample', label: '采样', load },
        { id: 'fallback', label: '合成音', load: async () => fallback },
      ],
      instrumentId: 'sample',
      instrumentFallback: { id: 'fallback', timeoutMs: 2000 },
      maxResidentInstrumentBanks: 1,
    });
    player.loadScore(parse('1 - - - |').score!);
    player.setMetronomeEnabled(false);
    const preloading = player.preloadInstrument();
    await vi.waitFor(() => expect(finish).toBeDefined());
    const playback = player.play();
    await vi.advanceTimersByTimeAsync(2000);
    await playback;
    expect(player.activeInstrumentId).toBe('fallback');
    finish(sample);
    await preloading;
    expect(sample.dispose).not.toHaveBeenCalled();
    expect(fallback.dispose).not.toHaveBeenCalled();
    player.dispose();
    expect(sample.dispose).toHaveBeenCalledOnce();
    expect(fallback.dispose).toHaveBeenCalledOnce();
  });

  it('uses fallback after two seconds and keeps it across loops and resume when the sample finishes late', async () => {
    const sample = makeBank();
    const fallback = makeBank();
    let finish!: (bank: InstrumentBank) => void;
    const load = vi.fn<InstrumentDefinition['load']>(() => new Promise(resolve => { finish = resolve; }));
    const player = makePlayerWithFallback(load, fallback);
    player.setLoopRange({ startMeasure: 1, endMeasure: 1 });
    const preloading = player.preloadInstrument();
    await vi.waitFor(() => expect(finish).toBeDefined());
    const playback = player.play();
    await vi.advanceTimersByTimeAsync(0);
    await vi.advanceTimersByTimeAsync(1999);
    expect(audio.transport.start).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    await playback;
    expect(player.activeInstrumentId).toBe('fallback');
    finish(sample);
    await preloading;
    const onset = audio.events[0];
    onset.callback(0);
    const loopEnd = audio.transport.on.mock.calls[0][1] as (time: number) => void;
    loopEnd(2);
    onset.callback(2);
    player.pause();
    await player.play();
    expect(player.activeInstrumentId).toBe('fallback');
    expect(fallback.createVoice).toHaveBeenCalledOnce();
    expect(sample.createVoice).not.toHaveBeenCalled();
    player.stop();
    expect(player.activeInstrumentId).toBeNull();
    await player.play();
    expect(player.activeInstrumentId).toBe('sample');
    expect(load).toHaveBeenCalledOnce();
    player.dispose();
  });

  it('does not start the fallback after stopping a slow playback request', async () => {
    const fallback = makeBank();
    const player = makePlayerWithFallback(() => new Promise(() => {}), fallback);
    const playback = player.play();
    await vi.waitFor(() => expect(vi.getTimerCount()).toBe(1));
    await vi.advanceTimersByTimeAsync(1000);
    player.stop();
    await vi.runOnlyPendingTimersAsync();
    await playback;
    expect(fallback.createVoice).not.toHaveBeenCalled();
    expect(audio.transport.start).not.toHaveBeenCalled();
    player.dispose();
  });

  it('uses the warmup fallback decision without another wait after the final count', async () => {
    const fallback = makeBank();
    const load = vi.fn<InstrumentDefinition['load']>().mockRejectedValue(new Error('sample unavailable'));
    const player = makePlayerWithFallback(load, fallback);
    let playback: Promise<void> | undefined;
    await player.startMetronomeWarmup(1, () => { playback = player.play(); });
    expect(audio.transport.start).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(500);
    expect(playback).toBeDefined();
    await playback;
    expect(player.activeInstrumentId).toBe('fallback');
    expect(load).toHaveBeenCalledOnce();
    player.dispose();
  });

  it('waits for all four complete beats before ending warmup and reads changed BPM', async () => {
    const player = makePlayer();
    const complete = vi.fn();
    const beat = vi.fn();
    player.setTempo(120);
    await player.startMetronomeWarmup(4, complete, beat);
    expect(beat.mock.calls.flat()).toEqual([4]);
    await vi.advanceTimersByTimeAsync(500);
    player.setTempo(60);
    await vi.advanceTimersByTimeAsync(500);
    expect(beat.mock.calls.flat()).toEqual([4, 3, 2]);
    await vi.advanceTimersByTimeAsync(1000);
    expect(beat.mock.calls.flat()).toEqual([4, 3, 2, 1]);
    expect(complete).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1000);
    expect(complete).toHaveBeenCalledOnce();
    player.dispose();
  });

  it('does not revive playback when stopped during audio activation', async () => {
    const player = makePlayer();
    let activate: (() => void) | undefined;
    audio.start.mockImplementationOnce(() => new Promise<void>((resolve) => { activate = resolve; }));
    const playing = player.play();
    await vi.waitFor(() => expect(activate).toBeDefined());
    player.stop();
    activate!();
    await playing;
    expect(player.status).toBe('idle');
    expect(audio.transport.start).not.toHaveBeenCalled();
    player.dispose();
  });

  it('resumes paused transport without clearing or rebuilding events', async () => {
    const player = makePlayer();
    await player.play();
    const count = audio.transport.schedule.mock.calls.length;
    player.pause();
    await player.play();
    expect(audio.transport.pause).toHaveBeenCalledOnce();
    expect(audio.transport.schedule).toHaveBeenCalledTimes(count);
    expect(player.status).toBe('playing');
    player.dispose();
  });

  it('keeps loop points and notes on ticks when tempo changes and ignores old UI callbacks after stop', async () => {
    const player = makePlayer();
    const highlight = vi.fn();
    player.setNoteHighlightCallback(highlight);
    player.setLoopRange({ startMeasure: 2, endMeasure: 2 });
    await player.play();
    expect(audio.transport.setLoopPoints).toHaveBeenCalledWith('0i', '768i');
    expect(audio.events.every((event) => event.time.endsWith('i'))).toBe(true);
    const positions = audio.events.map((event) => event.time);
    player.setTempo(80);
    expect(audio.transport.bpm.value).toBe(80);
    expect(audio.events.map((event) => event.time)).toEqual(positions);
    audio.events[0].callback(0);
    player.stop();
    highlight.mockClear();
    audio.draw.forEach((callback) => callback());
    expect(highlight).not.toHaveBeenCalled();
    player.dispose();
  });

  it('highlights concurrent voices together and mutes one channel without changing loop length', async () => {
    const player = new Player();
    player.loadScore(parse('Q[upper] 1/2/ 3 4 5 |\nQ[lower] 1 - - - |').score!);
    player.setMetronomeEnabled(false);
    player.setLoopRange({ startMeasure: 1, endMeasure: 1 });
    player.setVoiceMuted('lower', true);
    const highlight = vi.fn();
    player.setNoteHighlightCallback(highlight);
    await player.play();
    expect(audio.transport.setLoopPoints).toHaveBeenCalledWith('0i', '768i');
    const initial = audio.events.filter(event => event.time === '0i');
    initial.forEach(event => event.callback(0));
    audio.draw.forEach(callback => callback());
    expect(audio.attack).toHaveBeenCalledTimes(1);
    expect(highlight).toHaveBeenCalledWith(0, [0, 5]);
    player.setVoiceMuted('lower', false);
    audio.attack.mockClear();
    initial.forEach(event => event.callback(0));
    expect(audio.attack).toHaveBeenCalledTimes(2);
    player.dispose();
  });

  it('restores sustained notes in both voices when resuming inside a beat', async () => {
    const player = new Player();
    player.loadScore(parse('Q[upper] 1 - - - |\nQ[lower] 3 - - - |').score!);
    player.setMetronomeEnabled(false);
    await player.play();
    player.pause();
    audio.transport.ticks = 192;
    audio.attack.mockClear();
    await player.play();
    expect(audio.attack).toHaveBeenCalledTimes(2);
    expect(audio.attack.mock.calls[0][2]).toBe(0.65);
    player.dispose();
    audio.transport.ticks = 0;
  });

  it('does not carry hidden duet mute settings into an old single-voice score', async () => {
    const player = makePlayer();
    player.setMetronomeEnabled(false);
    player.setVoiceMuted('upper', true);
    await player.play();
    audio.events.filter(event => event.time === '0i').forEach(event => event.callback(0));
    expect(audio.attack).toHaveBeenCalledTimes(1);
    player.dispose();
  });

  it('preserves the second repeat occurrence when paused and restores the original highlight index', async () => {
    const score = parse('1 - - - | 3 - - - |').score!;
    const player = new Player();
    player.loadScore({ ...score, measures: score.measures.map((measure, index) => ({ ...measure,
      repeatStart: index === 0, repeatEnd: index === 0 })) });
    player.setMetronomeEnabled(false);
    const highlight = vi.fn();
    player.setNoteHighlightCallback(highlight);
    await player.play();
    audio.events.filter(event => event.time === '768i').forEach(event => event.callback(2));
    audio.draw.forEach(callback => callback());
    expect(highlight).toHaveBeenCalledWith(0, [0]);
    const positions = audio.events.map(event => event.time);
    player.pause();
    audio.transport.ticks = 192 * 5;
    player.setTempo(60);
    audio.attack.mockClear();
    await player.play();
    expect(audio.attack).toHaveBeenCalledTimes(1);
    expect(audio.attack.mock.calls[0][2]).toBe(0.65);
    expect(audio.events.map(event => event.time)).toEqual(positions);
    expect(audio.transport.bpm.value).toBe(60);
    player.dispose();
    audio.transport.ticks = 0;
  });

  it('ignores internal repeats in an A/B range and resumes written repeats after clearing it', async () => {
    const score = parse('1 2 3 4 | 5 6 7 1 |').score!;
    const player = new Player();
    player.loadScore({ ...score, measures: score.measures.map((measure, index) => ({ ...measure,
      repeatStart: index === 0, repeatEnd: index === 1 })) });
    player.setMetronomeEnabled(false);
    player.setLoopRange({ startMeasure: 1, endMeasure: 2 });
    await player.play();
    expect(audio.transport.setLoopPoints).toHaveBeenCalledWith('0i', '1536i');
    player.stop();
    player.setLoopRange(null);
    await player.play();
    expect(audio.transport.loop).toBe(false);
    expect(audio.events.some(event => event.time === '3072i')).toBe(true);
    player.dispose();
  });

  it('cancels pending warmup on stop before it can start playback', async () => {
    const player = makePlayer();
    const complete = vi.fn();
    await player.startMetronomeWarmup(4, complete);
    player.stop();
    await vi.advanceTimersByTimeAsync(5000);
    expect(complete).not.toHaveBeenCalled();
    player.dispose();
  });
});
