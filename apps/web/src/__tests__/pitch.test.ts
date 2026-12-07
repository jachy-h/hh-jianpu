import { describe, expect, it } from 'vitest';
import { detectPitchMidi } from '../services/pitch';

const midiOf = (frequency: number): number => 69 + 12 * Math.log2(frequency / 440);

const sine = (frequency: number, sampleRate: number, length = 4096): Float32Array => {
  const samples = new Float32Array(length);
  for (let index = 0; index < length; index += 1) {
    samples[index] = 0.35 * Math.sin((2 * Math.PI * frequency * index) / sampleRate);
  }
  return samples;
};

describe('实时音高检测', () => {
  it('识别常见音区内的纯音并转换为 MIDI', () => {
    expect(detectPitchMidi(sine(220, 44100), 44100)).toBeCloseTo(midiOf(220), 1);
    expect(detectPitchMidi(sine(440, 44100), 44100)).toBeCloseTo(midiOf(440), 1);
    expect(detectPitchMidi(sine(660, 48000), 48000)).toBeCloseTo(midiOf(660), 1);
  });

  it('静音返回 null', () => {
    expect(detectPitchMidi(new Float32Array(4096), 44100)).toBeNull();
  });

  it('含二次谐波的信号仍以基频为准', () => {
    const samples = sine(196, 44100);
    for (let index = 0; index < samples.length; index += 1) {
      samples[index] += 0.18 * Math.sin((2 * Math.PI * 392 * index) / 44100);
    }
    expect(detectPitchMidi(samples, 44100)).toBeCloseTo(midiOf(196), 1);
  });

  it('过短或非法采样率返回 null', () => {
    expect(detectPitchMidi(new Float32Array(16), 44100)).toBeNull();
    expect(detectPitchMidi(sine(440, 44100), 0)).toBeNull();
  });
});
