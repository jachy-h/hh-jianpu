import { describe, expect, it } from 'vitest';
import {
  estimateRecognitionMs,
  fallbackRecognitionMs,
  formatDuration,
  parseTimingSamples,
  readTimingSamples,
  recordTimingSample,
  refineEstimate,
  TIMING_SAMPLES_KEY,
  type RecognitionTimingSample,
  type TimingStorage,
} from '../features/recognition-lab/progress';

function memoryStorage(): TimingStorage & { readonly value: () => string | null } {
  let value: string | null = null;
  return {
    getItem: (key: string) => (key === TIMING_SAMPLES_KEY ? value : null),
    setItem: (key: string, next: string) => { if (key === TIMING_SAMPLES_KEY) value = next; },
    value: () => value,
  };
}

const sample = (pixels: number, totalMs: number): RecognitionTimingSample => ({ pixels, totalMs, at: pixels + totalMs });

describe('recognition timing samples', () => {
  it('ignores malformed history instead of throwing', () => {
    expect(parseTimingSamples('not json')).toEqual([]);
    expect(parseTimingSamples(JSON.stringify({ pixels: 1 }))).toEqual([]);
    expect(parseTimingSamples(JSON.stringify([sample(1_000_000, 5000), { nope: true }])))
      .toEqual([sample(1_000_000, 5000)]);
  });

  it('keeps only the latest 12 successful runs', () => {
    const storage = memoryStorage();
    for (let index = 0; index < 15; index += 1) {
      recordTimingSample({ pixels: 1_000_000 + index, totalMs: 4000 + index, at: index + 1 }, storage);
    }
    const stored = readTimingSamples(storage);
    expect(stored).toHaveLength(12);
    expect(stored[0]?.at).toBe(4);
    expect(stored[stored.length - 1]?.at).toBe(15);
  });

  it('falls back to a conservative estimate when no history exists', () => {
    expect(fallbackRecognitionMs(1_000_000)).toBeGreaterThanOrEqual(2600);
    expect(fallbackRecognitionMs(20_000_000)).toBeLessThanOrEqual(30000);
    expect(fallbackRecognitionMs(6_000_000)).toBeGreaterThan(fallbackRecognitionMs(1_000_000));
  });

  it('prefers runs with a similar pixel count and scales gently', () => {
    const history = [sample(1_000_000, 4000), sample(2_000_000, 6000), sample(8_000_000, 18000)];
    const twoMegapixel = estimateRecognitionMs(2_000_000, history);
    const halfMegapixel = estimateRecognitionMs(500_000, history);
    expect(twoMegapixel).toBeGreaterThan(5000);
    expect(twoMegapixel).toBeLessThan(8000);
    expect(twoMegapixel).toBeGreaterThan(halfMegapixel);
  });
});

describe('recognition ETA', () => {
  it('keeps the prior estimate before progress reaches ten percent', () => {
    expect(refineEstimate(8000, 1000, 0.05)).toBe(8000);
  });

  it('blends observed speed with the prior estimate', () => {
    expect(refineEstimate(8000, 2000, 0.5)).toBe(6000);
  });

  it('never returns an estimate shorter than the elapsed time', () => {
    expect(refineEstimate(3000, 7000, 0.2)).toBeGreaterThanOrEqual(7400);
  });
});

describe('formatDuration', () => {
  it('formats seconds and minutes for the waiting copy', () => {
    expect(formatDuration(0)).toBe('少于 1 秒');
    expect(formatDuration(999)).toBe('1 秒');
    expect(formatDuration(1500)).toBe('2 秒');
    expect(formatDuration(60000)).toBe('1 分钟');
    expect(formatDuration(65000)).toBe('1 分 05 秒');
  });
});
