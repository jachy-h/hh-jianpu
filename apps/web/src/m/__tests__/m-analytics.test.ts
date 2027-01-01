import { afterEach, describe, expect, it, vi } from 'vitest';
import { TestStorage } from '../../__tests__/test-storage';
import { mPracticeSecondsForDay, toMAnalyticsPath } from '../analytics';
import { M_PREFS_STORAGE_KEY } from '../config';

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('M 站统计路径与练习摘要', () => {
  it('为 M 站路由补回 /m 前缀并保持站内路径不变', () => {
    expect(toMAnalyticsPath('/')).toBe('/m/');
    expect(toMAnalyticsPath('/score/m_001')).toBe('/m/score/m_001');
    expect(toMAnalyticsPath('/tools/ocr')).toBe('/m/tools/ocr');
    expect(toMAnalyticsPath('/m/score/m_001')).toBe('/m/score/m_001');
  });

  it('只统计指定自然日的 M 站本地练习秒数', () => {
    const storage = new TestStorage();
    vi.stubGlobal('localStorage', storage);
    vi.stubGlobal('window', { localStorage: storage });
    const today = new Date(2026, 11, 30, 10, 0, 0).getTime();
    const yesterday = new Date(2026, 11, 29, 10, 0, 0).getTime();
    storage.setItem(M_PREFS_STORAGE_KEY, JSON.stringify({
      version: 1,
      practiceHistory: [
        { id: 'a', scoreId: 's1', scoreTitle: '曲谱', instrumentId: 'xiao8', at: today, seconds: 400, accuracy: null },
        { id: 'b', scoreId: 's2', scoreTitle: '曲谱', instrumentId: 'xiao8', at: today + 60_000, seconds: 300, accuracy: 80 },
        { id: 'c', scoreId: 's3', scoreTitle: '曲谱', instrumentId: 'xiao8', at: yesterday, seconds: 900, accuracy: null },
      ],
    }));
    expect(mPracticeSecondsForDay(today)).toBe(700);
  });
});
