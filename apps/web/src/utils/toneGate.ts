import type { PitchDetection } from '../services/pitch';

export const noiseLevels = {
  off: { label: '关', correlation: 0.55, floorRatio: 0, minimum: 0 },
  light: { label: '弱', correlation: 0.65, floorRatio: 1.3, minimum: 0.008 },
  normal: { label: '中', correlation: 0.78, floorRatio: 1.8, minimum: 0.009 },
  strong: { label: '强', correlation: 0.88, floorRatio: 2.5, minimum: 0.014 },
};
export type NoiseLevel = keyof typeof noiseLevels;
export type MonitorMode = 'practice' | 'follow';

export function savedNoise(mode: MonitorMode): NoiseLevel {
  try {
    const value = localStorage.getItem('follow.noise.' + mode);
    if (value && Object.prototype.hasOwnProperty.call(noiseLevels, value)) return value as NoiseLevel;
  } catch { /* Private browsing may block storage. */ }
  return 'normal';
}

// No lookahead. The sampler checks periodicity within the current analysis window.
export function createToneGate() {
  let floor = 0.004;
  let held: number | null = null;
  return {
    reset() { floor = 0.004; held = null; },
    accept({midi, rms}: PitchDetection, level: NoiseLevel = 'normal') {
      if (midi === null) {
        floor += 0.08 * (Math.min(rms, 0.03) - floor);
        return null;
      }
      const {minimum, floorRatio} = noiseLevels[level];
      if (!Number.isFinite(midi) || rms < Math.max(minimum, floor * floorRatio)) return null;
      held = midi;
      return held;
    },
    get last() { return held; },
  };
}
