import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as Tone from 'tone';
import { createSampleInstrument } from '../adapters/audio/instruments.js';
import { createPlaybackOutput, limitOutputSample } from '../adapters/audio/audio-output.js';

const audio = vi.hoisted(() => ({
  loads: [] as { url: string; onload: () => void; onerror: (error: Error) => void }[],
  decoded: [] as { note: string; buffer: { duration: number; note: string } }[],
  decode: vi.fn(async () => ({ duration: 1, note: 'decoded' })),
  sources: [] as { stop: ReturnType<typeof vi.fn>; dispose: ReturnType<typeof vi.fn>; fadeOut: number;
    start: ReturnType<typeof vi.fn>; options: { playbackRate: number; loop: boolean; loopStart: number; loopEnd: number;
      onended: () => void; url: { duration: number; note: string } } }[],
  disposeBuffers: vi.fn(), disposeGain: vi.fn(), connections: [] as unknown[], curves: [] as unknown[],
}));

vi.mock('tone', () => ({
  ToneAudioBuffers: class {
    add(_note: string, url: string | { duration: number; note: string }, onload?: () => void, onerror?: (error: Error) => void) {
      if (typeof url === 'string') {
        audio.loads.push({ url, onload: onload!, onerror: onerror! });
      } else {
        audio.decoded.push({ note: _note, buffer: url });
      }
    }
    get(note: string) {
      const decoded = audio.decoded.find(item => item.note === note);
      return { get: () => decoded?.buffer ?? { duration: 1, note } };
    }
    dispose = audio.disposeBuffers;
  },
  getContext: () => ({ decodeAudioData: audio.decode }),
  Gain: class {
    toDestination() { return this; }
    connect(destination: unknown) { audio.connections.push(destination); return this; }
    now() { return 1; }
    dispose = audio.disposeGain;
  },
  WaveShaper: class {
    dispose = vi.fn();
    constructor(public mapping: (value: number) => number) { audio.curves.push(this); }
    toDestination() { return this; }
  },
  ToneBufferSource: class {
    fadeOut = 0;
    stop = vi.fn(); dispose = vi.fn(); start = vi.fn();
    constructor(public options: { playbackRate: number; loop: boolean; loopStart: number; loopEnd: number;
      onended: () => void; url: { duration: number; note: string } }) { audio.sources.push(this); }
    connect() { return this; }
  },
  Frequency: (note: string) => ({ toMidi: () => note === 'C4' ? 60 : 72 }),
  dbToGain: (decibels: number) => 10 ** (decibels / 20),
}));

const definition = () => createSampleInstrument({ id: 'piano', label: '钢琴', baseUrl: '/audio/',
  urls: { C4: { url: 'C4.wav', loopStart: 0.3, loopEnd: 0.54 }, C5: { url: 'C5.wav', loopStart: 0.2, loopEnd: 0.44 } } });
const output = () => new Tone.Gain(1);

describe('sample instrument note lifecycle', () => {
  beforeEach(() => {
    vi.useFakeTimers(); vi.clearAllMocks();
    audio.loads.length = 0; audio.decoded.length = 0; audio.sources.length = 0;
    audio.connections.length = 0; audio.curves.length = 0;
  });
  afterEach(() => { vi.useRealTimers(); });

  it('fills at most the configured number of sample slots and requests each sample once', async () => {
    const instrument = createSampleInstrument({
      id: 'piano', label: '钢琴', baseUrl: '/audio/', maxConcurrentSamples: 2,
      urls: { C4: 'C4.wav', D4: 'D4.wav', E4: 'E4.wav', F4: 'F4.wav' },
    });
    const loading = instrument.load(Tone, output());
    expect(audio.loads.map(sample => sample.url)).toEqual(['C4.wav', 'D4.wav']);
    audio.loads[1].onload();
    expect(audio.loads.map(sample => sample.url)).toEqual(['C4.wav', 'D4.wav', 'E4.wav']);
    audio.loads[0].onload();
    expect(audio.loads.map(sample => sample.url)).toEqual(['C4.wav', 'D4.wav', 'E4.wav', 'F4.wav']);
    audio.loads[2].onload();
    audio.loads[3].onload();
    (await loading).dispose();
    expect(audio.loads).toHaveLength(4);
  });

  it('loops until an explicit noteOff, shares buffers, and isolates same-pitch note IDs and voices', async () => {
    const bus = output();
    const progress = vi.fn();
    const loading = definition().load(Tone, bus, progress);
    expect(audio.loads).toHaveLength(2);
    await vi.advanceTimersByTimeAsync(20000);
    audio.loads[0].onload();
    await vi.advanceTimersByTimeAsync(20000);
    audio.loads[1].onload();
    const bank = await loading;
    const upper = bank.createVoice(), lower = bank.createVoice();
    upper.noteOn({ id: 'first', frequency: 440 }, 0);
    upper.noteOn({ id: 'second', frequency: 440 }, 0.5);
    lower.noteOn({ id: 'lower', frequency: 440, staccato: true }, 0);
    expect(progress.mock.calls).toEqual([[0, 2], [1, 2], [2, 2]]);
    expect(audio.sources[0].options).toMatchObject({ loop: true, loopStart: 0.2, loopEnd: 0.44 });
    expect(audio.sources[0].options.url.note).toBe('C5');
    expect(audio.sources[0].options.playbackRate).toBeCloseTo(2 ** (-3 / 12));
    expect(audio.sources[0].stop).not.toHaveBeenCalled();
    upper.noteOff('first', 8);
    expect(audio.sources[0].stop).toHaveBeenCalledWith(8);
    expect(audio.sources[1].stop).not.toHaveBeenCalled();
    expect(audio.sources[2].stop).not.toHaveBeenCalled();
    upper.releaseAll();
    expect(audio.sources[0].stop).toHaveBeenLastCalledWith(1);
    expect(audio.sources[1].stop).toHaveBeenLastCalledWith(1);
    expect(audio.sources[2].stop).not.toHaveBeenCalled();
    lower.noteOff('lower', 2);
    expect(audio.sources[2].fadeOut).toBe(0.04);
    upper.dispose(); lower.dispose(); bank.dispose();
    expect(audio.disposeBuffers).toHaveBeenCalledOnce();
    expect(audio.connections).toEqual([bus, bus]);
    expect(audio.curves).toHaveLength(0);
  });

  it('loads cached bytes, decodes with concurrency, reports progress and marks the instrument loaded', async () => {
    const loadSampleBytes = vi.fn(async (url: string) => new TextEncoder().encode(url).buffer);
    const onLoaded = vi.fn();
    const progress = vi.fn();
    const instrument = createSampleInstrument({
      id: 'cached', label: '缓存音色', baseUrl: '/audio/',
      urls: { C4: 'C4.wav', D4: 'D4.wav' },
      maxConcurrentSamples: 1,
      loadSampleBytes,
      onLoaded,
    });
    const bank = await instrument.load(Tone, output(), progress);
    expect(loadSampleBytes.mock.calls.map(call => call[0])).toEqual(['C4.wav', 'D4.wav']);
    expect(audio.decode).toHaveBeenCalledTimes(2);
    expect(progress.mock.calls).toEqual([[0, 2], [1, 2], [2, 2]]);
    expect(onLoaded).toHaveBeenCalledOnce();
    expect(audio.loads).toHaveLength(0);
    bank.dispose();
    expect(audio.disposeBuffers).toHaveBeenCalledOnce();
  });

  it('cleans up when cached bytes cannot be decoded and keeps loading recoverable', async () => {
    audio.decode.mockRejectedValueOnce(new Error('decode failed'));
    const instrument = createSampleInstrument({
      id: 'cached', label: '缓存音色', baseUrl: '/audio/',
      urls: { C4: 'C4.wav' },
      loadSampleBytes: async () => new ArrayBuffer(1),
    });
    await expect(instrument.load(Tone, output())).rejects.toThrow('decode failed');
    expect(audio.disposeBuffers).toHaveBeenCalledOnce();
  });

  it('restores a paused sample from the sustain loop rather than repeating its attack', async () => {
    const loading = definition().load(Tone, output());
    audio.loads[0].onload();
    audio.loads[1].onload();
    const bank = await loading;
    const voice = bank.createVoice();
    voice.noteOn({ id: 'resume', frequency: 440, resumed: true }, 3);
    expect(audio.sources[0].start).toHaveBeenCalledWith(3, 0.2, undefined, 1);
    expect(audio.sources[0].stop).not.toHaveBeenCalled();
    voice.dispose(); bank.dispose();
  });

  it('cleans up failed, invalid, or timed out samples and permits retry', async () => {
    const failed = definition().load(Tone, output());
    const rejection = expect(failed).rejects.toThrow('404');
    audio.loads[0].onerror(new Error('404'));
    await rejection;
    const timedOut = definition().load(Tone, output());
    const timeoutRejection = expect(timedOut).rejects.toThrow('采样加载超时');
    await vi.advanceTimersByTimeAsync(30000);
    await timeoutRejection;
    const invalid = createSampleInstrument({ id: 'invalid', label: '错误', baseUrl: '/',
      urls: { C4: { url: 'C4.wav', loopStart: 1, loopEnd: 2 } } }).load(Tone, output());
    audio.loads[4].onload();
    await expect(invalid).rejects.toThrow('无效的采样循环点');
    expect(audio.disposeBuffers).toHaveBeenCalledTimes(3);
    const retry = definition().load(Tone, output());
    audio.loads[5].onload();
    audio.loads[6].onload();
    (await retry).dispose();
    expect(audio.disposeBuffers).toHaveBeenCalledTimes(4);
  });

  it('keeps normal mix levels transparent and provides one independent output bus', () => {
    for (const value of [-0.5, 0, 0.5]) expect(limitOutputSample(value)).toBe(value);
    expect(limitOutputSample(1)).toBeLessThan(1);
    expect(limitOutputSample(-1)).toBe(-limitOutputSample(1));
    const bus = createPlaybackOutput(Tone);
    expect(audio.curves).toHaveLength(1);
    bus.dispose();
    expect(audio.disposeGain).toHaveBeenCalledOnce();
  });
});
