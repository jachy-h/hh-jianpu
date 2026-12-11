import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TestStorage } from './test-storage';
import { loadFollowMode, saveFollowMode } from '../services/playbackPreferences';

let storage: TestStorage;

beforeEach(() => {
  storage = new TestStorage();
  vi.stubGlobal('localStorage', storage);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('跟谱偏好', () => {
  it('默认使用平滑跟随', () => {
    expect(loadFollowMode()).toBe('smooth');
  });

  it('保存整行翻页和手动模式', () => {
    saveFollowMode('line');
    expect(loadFollowMode()).toBe('line');
    saveFollowMode('manual');
    expect(loadFollowMode()).toBe('manual');
  });

  it('忽略无法识别的历史值', () => {
    storage.setItem('hh-jianpu:follow-mode', 'unknown');
    expect(loadFollowMode()).toBe('smooth');
  });
});
