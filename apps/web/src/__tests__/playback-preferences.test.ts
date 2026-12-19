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

describe('谱面偏好', () => {
  it('默认显示简谱', async () => {
    const { loadSheetMode } = await import('../services/playbackPreferences');
    expect(loadSheetMode()).toBe('jianpu');
  });

  it('记住用户选择的五线谱与五线谱+简谱', async () => {
    const { loadSheetMode, saveSheetMode } = await import('../services/playbackPreferences');
    saveSheetMode('staff');
    expect(loadSheetMode()).toBe('staff');
    saveSheetMode('both');
    expect(loadSheetMode()).toBe('both');
    saveSheetMode('jianpu');
    expect(loadSheetMode()).toBe('jianpu');
  });

  it('忽略无法识别的历史值', async () => {
    storage.setItem('hh-jianpu:sheet-mode', 'unknown');
    const { loadSheetMode } = await import('../services/playbackPreferences');
    expect(loadSheetMode()).toBe('jianpu');
  });
});
