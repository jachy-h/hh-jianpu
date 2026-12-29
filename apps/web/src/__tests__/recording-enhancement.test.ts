import { describe, expect, it } from 'vitest';
import { cleanChannel, renderRecording } from '../features/recording-enhancement/recordingEnhancement';

const rate = 48000;
const tone = (i: number) => Math.sin(2 * Math.PI * 440 * i / rate);
const rms = (x: Float32Array) => Math.sqrt(x.reduce((sum, v) => sum + v * v, 0) / x.length);

describe('通用录音美化', () => {
  it('降低与长音重叠的宽带噪声并保护基音', () => {
    let seed = 42;
    const source = Float32Array.from({ length: rate }, (_, i) => {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      return tone(i) * 0.3 + (seed / 2 ** 32 - 0.5) * 0.12;
    });
    const original = source.slice();
    const out = cleanChannel(source, rate);
    const error = (x: Float32Array) => rms(x.map((v, i) => v - tone(i) * 0.3));
    expect(error(out)).toBeLessThan(error(source) * 0.75);
    expect(2 * out.reduce((sum, v, i) => sum + v * tone(i), 0) / rate).toBeCloseTo(0.3, 2);
    expect(source.every((v, i) => v === original[i])).toBe(true);
  });

  it('保留弱音与不满一帧的尾部，静音不会产生噪声', () => {
    const weak = Float32Array.from({ length: 13117 }, (_, i) => tone(i) * 0.003);
    const result = cleanChannel(weak, rate);
    expect(result.length).toBe(weak.length);
    expect(rms(result.slice(-500))).toBeGreaterThan(rms(weak.slice(-500)) * 0.9);
    expect(rms(cleanChannel(new Float32Array(123), rate))).toBe(0);
  });

  it('WAV 记录正确时长、采样率与交错声道', () => {
    const left = Float32Array.from({ length: 4101 }, (_, i) => tone(i) * 0.5);
    const file = renderRecording([left, new Float32Array(left.length)], rate);
    const data = new DataView(file);
    expect(new TextDecoder().decode(file.slice(0, 4))).toBe('RIFF');
    expect(data.getUint16(22, true)).toBe(2);
    expect(data.getUint32(24, true)).toBe(rate);
    expect(data.getUint32(40, true)).toBe(left.length * 4);
    expect(file.byteLength).toBe(44 + left.length * 4);
    expect(data.getInt16(44 + 24 * 4, true)).toBeGreaterThan(15000);
    expect(data.getInt16(46 + 24 * 4, true)).toBe(0);
  });
});
