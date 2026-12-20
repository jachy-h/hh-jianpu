import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TestStorage } from './test-storage';
import {
  loadFollowMode, saveFollowMode, loadScoreFontSize, saveScoreFontSize, loadTimeScoreAnnotations, saveTimeScoreAnnotations,
} from '../services/playbackPreferences';

let storage: TestStorage;

beforeEach(() => {
  storage = new TestStorage();
  vi.stubGlobal('localStorage', storage);
});

describe('时值排版显示偏好', () => {
  it('默认关闭标注，分别记住唱名与节奏线选择', () => {
    expect(loadTimeScoreAnnotations()).toEqual({ solfege: false, rhythm: false });
    saveTimeScoreAnnotations({ solfege: true, rhythm: false });
    expect(loadTimeScoreAnnotations()).toEqual({ solfege: true, rhythm: false });
    saveTimeScoreAnnotations({ solfege: false, rhythm: true });
    expect(loadTimeScoreAnnotations()).toEqual({ solfege: false, rhythm: true });
    saveTimeScoreAnnotations({ solfege: true, rhythm: true });
    expect(loadTimeScoreAnnotations()).toEqual({ solfege: true, rhythm: true });
  });

  it('区分自动字号与用户选定的演奏字号', () => {
    expect(loadScoreFontSize()).toBeNull();
    saveScoreFontSize(27);
    expect(loadScoreFontSize()).toBe(27);
    saveScoreFontSize(36);
    expect(loadScoreFontSize()).toBe(36);
    storage.setItem('hh-jianpu:score-font-size', '旧值');
    expect(loadScoreFontSize()).toBeNull();
  });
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
