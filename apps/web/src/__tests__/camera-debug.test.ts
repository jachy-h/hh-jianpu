import { describe, expect, it } from 'vitest';
import {
  CAMERA_DEBUG_RULE_TEXT,
  CAMERA_DEBUG_TAP_COUNT,
  registerCameraDebugTap,
} from '../features/beat-visualizer-lab/scene3d/cameraDebug';

describe('cameraDebug', () => {
  it('5 秒内连续点击 5 次后触发并清空记录', () => {
    let timestamps: number[] = [];
    for (let index = 0; index < CAMERA_DEBUG_TAP_COUNT - 1; index += 1) {
      const result = registerCameraDebugTap(timestamps, index * 1000);
      timestamps = result.timestamps;
      expect(result.triggered).toBe(false);
    }

    const result = registerCameraDebugTap(timestamps, 4000);
    expect(result.triggered).toBe(true);
    expect(result.timestamps).toEqual([]);
  });

  it('点击间隔超过 5 秒时不会累计', () => {
    let timestamps: number[] = [];
    for (let index = 0; index < CAMERA_DEBUG_TAP_COUNT; index += 1) {
      const result = registerCameraDebugTap(timestamps, index * 6000);
      timestamps = result.timestamps;
      expect(result.triggered).toBe(false);
    }
  });

  it('规则文本包含次数与时间窗口', () => {
    expect(CAMERA_DEBUG_RULE_TEXT).toContain(`${CAMERA_DEBUG_TAP_COUNT} 次`);
    expect(CAMERA_DEBUG_RULE_TEXT).toContain('5 秒');
    expect(CAMERA_DEBUG_RULE_TEXT).toContain('已练习 / 历史练习');
  });
});
