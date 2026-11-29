import { describe, expect, it } from 'vitest';
import {
  DIY_SAMPLE_RATE,
  createRecordedAudio,
  decodeWavDataUrl,
  encodeWavDataUrl,
  findLeadingSilenceSamples,
  findSoundBounds,
  trimDiyAudio,
  waveformPeaks,
} from '../features/beat-visualizer-lab/scene3d/diyAudio';

const sine = (sampleRate: number, duration: number, amplitude = 0.25): Float32Array => {
  const length = Math.floor(sampleRate * duration);
  const samples = new Float32Array(length);
  for (let index = 0; index < length; index += 1) {
    samples[index] = amplitude * Math.sin((2 * Math.PI * 440 * index) / sampleRate);
  }
  return samples;
};

const peakOf = (samples: Float32Array): number => {
  let peak = 0;
  for (const sample of samples) peak = Math.max(peak, Math.abs(sample));
  return peak;
};

describe('diyAudio', () => {
  it('截取并重采样到 44.1k，再做峰值归一化与首尾淡入淡出', () => {
    const recording = createRecordedAudio(sine(44100, 1), 44100);
    const trimmed = trimDiyAudio(recording, 0.2, 0.4);
    expect(trimmed.length).toBe(Math.round(DIY_SAMPLE_RATE * 0.4));
    expect(peakOf(trimmed)).toBeCloseTo(Math.pow(10, -3 / 20), 1);
    expect(Math.abs(trimmed[0])).toBeLessThan(0.001);
    expect(Math.abs(trimmed[trimmed.length - 1])).toBeLessThan(0.001);
  });

  it('48k 录音也会重采样到约 0.4 秒的 44.1k 数据', () => {
    const recording = createRecordedAudio(sine(48000, 0.5), 48000);
    const trimmed = trimDiyAudio(recording, 0.1, 0.4);
    expect(trimmed.length).toBe(Math.round(DIY_SAMPLE_RATE * 0.4));
    expect(peakOf(trimmed)).toBeGreaterThan(0.6);
  });

  it('用户截取后会自动裁掉开头的静音，避免播放延迟', () => {
    const silence = new Float32Array(Math.floor(44100 * 0.25));
    const tone = sine(44100, 0.1, 0.25);
    const combined = new Float32Array(silence.length + tone.length);
    combined.set(silence, 0);
    combined.set(tone, silence.length);
    const recording = createRecordedAudio(combined, 44100);
    const lead = findLeadingSilenceSamples(combined.slice(0, 44100 * 0.3), 44100);
    expect(lead).toBeGreaterThan(44100 * 0.2);

    const trimmed = trimDiyAudio(recording, 0, 0.3);
    expect(trimmed.length).toBeLessThan(DIY_SAMPLE_RATE * 0.15);
    expect(trimmed.length).toBeGreaterThan(DIY_SAMPLE_RATE * 0.03);
    expect(peakOf(trimmed)).toBeGreaterThan(0.6);
  });

  it('自动收敛到声音前后位置，保留起音前摇和尾音余量', () => {
    const silence = new Float32Array(Math.floor(44100 * 0.25));
    const tone = sine(44100, 0.1, 0.25);
    const tail = new Float32Array(Math.floor(44100 * 0.25));
    const combined = new Float32Array(silence.length + tone.length + tail.length);
    combined.set(silence, 0);
    combined.set(tone, silence.length);
    combined.set(tail, silence.length + tone.length);
    const bounds = findSoundBounds(combined, 44100);
    expect(bounds.start).toBeGreaterThan(44100 * 0.22);
    expect(bounds.start).toBeLessThan(44100 * 0.25);
    expect(bounds.end).toBeGreaterThan(44100 * 0.35);
    expect(bounds.end).toBeLessThan(44100 * 0.4);
  });

  it('WAV data URL 可以完整往返', () => {
    const samples = trimDiyAudio(createRecordedAudio(sine(44100, 0.8), 44100), 0.1, 0.3);
    const dataUrl = encodeWavDataUrl(samples);
    expect(dataUrl.startsWith('data:audio/wav;base64,')).toBe(true);
    expect(dataUrl.length).toBeLessThan(64 * 1024);
    const accent = trimDiyAudio(createRecordedAudio(sine(44100, 0.8), 44100), 0.1, 0.4);
    expect(encodeWavDataUrl(accent).length).toBeLessThan(64 * 1024);
    const decoded = decodeWavDataUrl(dataUrl);
    expect(decoded).not.toBeNull();
    if (!decoded) return;
    expect(decoded.sampleRate).toBe(DIY_SAMPLE_RATE);
    expect(decoded.samples.length).toBe(samples.length);
    expect(Math.abs(decoded.samples[200] - samples[200])).toBeLessThan(0.001);
  });

  it('空录音和非法 WAV 不会抛异常', () => {
    const empty = trimDiyAudio(createRecordedAudio(new Float32Array(0), 44100), 0, 0.4);
    expect(empty.length).toBe(0);
    expect(waveformPeaks(empty, 8)).toEqual(new Float32Array(8));
    expect(decodeWavDataUrl('data:audio/wav;base64,AAAA')).toBeNull();
  });
});
