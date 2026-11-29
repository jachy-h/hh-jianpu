import { describe, expect, it } from 'vitest';
import {
  CAMERA_TUNING_LIMITS,
  COMPACT_CAMERA_TUNING,
  DEFAULT_CAMERA_TUNING,
  cameraPitchDegrees,
  defaultCameraTuningFor,
  isCompactViewport,
  normalizeCameraTuning,
} from '../features/beat-visualizer-lab/scene3d/camera';

describe('cameraTuning', () => {
  it('默认桌面镜头约 23° 俯角，压低高度后俯角随之减小', () => {
    expect(cameraPitchDegrees(DEFAULT_CAMERA_TUNING)).toBeCloseTo(23.05, 1);
    expect(cameraPitchDegrees({ ...DEFAULT_CAMERA_TUNING, height: 0.6 })).toBeCloseTo(0, 5);
    expect(cameraPitchDegrees({ ...DEFAULT_CAMERA_TUNING, height: 4 })).toBeLessThan(
      cameraPitchDegrees(DEFAULT_CAMERA_TUNING),
    );
  });

  it('归一化会把镜头偏移限制在可调范围内', () => {
    const normalized = normalizeCameraTuning({
      follow: 3,
      lambda: 0,
      maxLag: 99,
      lateral: 0,
      height: 99,
      back: 0,
    });
    expect(normalized.follow).toBe(1);
    expect(normalized.lambda).toBe(1);
    expect(normalized.maxLag).toBe(12);
    expect(normalized.lateral).toBe(CAMERA_TUNING_LIMITS.lateral.min);
    expect(normalized.height).toBe(CAMERA_TUNING_LIMITS.height.max);
    expect(normalized.back).toBe(CAMERA_TUNING_LIMITS.back.min);
  });

  it('窄屏返回紧凑默认值，宽屏返回桌面默认值', () => {
    expect(isCompactViewport(600)).toBe(true);
    expect(isCompactViewport(1280)).toBe(false);
    expect(defaultCameraTuningFor(true)).toEqual(COMPACT_CAMERA_TUNING);
    expect(defaultCameraTuningFor(false)).toEqual(DEFAULT_CAMERA_TUNING);
  });
});
