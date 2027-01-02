import { describe, expect, it, vi } from 'vitest';
import { LAYOUT_PRESETS, parse } from '@hh-jianpu/core';
import {
  BUILTIN_SCORES,
  findMScore,
  getAllMScores,
  isFeaturedCommunityScore,
  toCommunityScoreEntry,
  toLocalScoreEntry,
} from '../catalog';
import { inferMCalibration, matchMCalibrationPitch } from '../calibration';
import { getFingeringDisplay } from '../fingering';
import {
  createDefaultScorePrefs,
  getMInstrument,
  getMScoreLayoutConfig,
  M_DEFAULT_FONT_SIZE,
  M_FONT_SIZE_RANGE,
  M_NEW_SOURCE,
  M_PREFS_STORAGE_KEY,
  M_SAMPLE_SOURCE,
} from '../config';
import { computePracticeStats, formatPracticeMinutes } from '../practiceStats';
import { createDefaultPreferences, findNextSpeed, normalizePreferences, resolveScorePrefs } from '../preferences';
import { firstNoteIndexForMeasure, hideScoreLyrics, sliceScoreFromMeasure, updateSourceMetadata } from '../scoreUtils';
import type { MPracticeRecord, MScorePrefs } from '../types';

const layoutPrefs = (overrides: Partial<MScorePrefs> = {}): MScorePrefs => ({
  ...createDefaultScorePrefs('xiao8', 8),
  ...overrides,
});

function sampleScore() {
  const result = parse([
    '---',
    '标题：测试曲',
    '调号：C',
    '拍号：4/4',
    '速度：80',
    '---',
    '',
    "Q 3 5 6 1' | 5 3 2 - ||",
  ].join('\n'));
  if (!result.score) throw new Error('sample should parse');
  return result.score;
}

describe('M 站曲谱目录', () => {
  it('内置 6 首精选曲谱都来自共享曲库且真实可解析', () => {
    expect(BUILTIN_SCORES).toHaveLength(6);
    expect(BUILTIN_SCORES.map(score => score.title)).toEqual(expect.arrayContaining([
      '茉莉花', '小星星', '沧海一声笑', '圣诞快乐劳伦斯先生', '欢乐颂', '爱尔兰画眉',
    ]));
    for (const entry of BUILTIN_SCORES) {
      expect(entry.builtIn).toBe(true);
      expect(entry.source).toMatch(/标题[：:]/);
      expect(entry.score, entry.title).not.toBeNull();
      expect(entry.errors, entry.title).toHaveLength(0);
    }
  });

  it('社区曲谱区分精选与非精选，并保留解析与分享人信息', () => {
    const featuredTitle = {
      id: 'community-1', short_id: 'c_featured', title: '茉莉花', version: 1,
      updated_at: '2027-01-02T00:00:00Z', nickname: '小茉莉', source: 'Q 1 2 3 4 ||',
    };
    expect(isFeaturedCommunityScore(featuredTitle)).toBe(true);
    expect(toCommunityScoreEntry(featuredTitle).badge).toBeUndefined();

    const featuredSource = {
      ...featuredTitle,
      title: '社区重制版',
      source: BUILTIN_SCORES[0]!.source,
    };
    expect(isFeaturedCommunityScore(featuredSource)).toBe(true);

    const communityOnly = {
      id: 'community-2', short_id: 'c_original', title: '原创小调', version: 2,
      updated_at: '2027-01-01T00:00:00Z', nickname: null, source: 'Q 3 5 6 1 | 5 3 2 - ||',
    };
    expect(isFeaturedCommunityScore(communityOnly)).toBe(false);
    const entry = toCommunityScoreEntry(communityOnly);
    expect(entry.communityShortId).toBe('c_original');
    expect(entry.artist).toBe('匿名分享');
    expect(entry.badge).toBe('社区');
    expect(entry.score?.measures.length).toBeGreaterThan(0);
  });

  it('本地曲谱可合并、按 ID 查询，语法问题会被保留', () => {
    const local = {
      id: 'm_local_test', title: '我的练习', source: 'Q 1 2 3 4 ||', updatedAt: 1000,
    };
    const current = getAllMScores([local]);
    expect(current).toHaveLength(BUILTIN_SCORES.length + 1);
    expect(findMScore('m_local_test', [local])?.title).toBe('我的练习');
    expect(findMScore('not-found', [local])).toBeUndefined();
    const invalid = toLocalScoreEntry({ ...local, source: 'Q 1 2 3' });
    expect(invalid.errors.length).toBeGreaterThan(0);
    expect(invalid.title).toBe('我的练习');
  });
});

describe('M 站偏好与持久化规范化', () => {
  it('首次访问使用默认偏好，未知值与旧收藏字段不会破坏偏好', () => {
    const defaults = createDefaultPreferences();
    expect(defaults.darkMode).toBe(false);
    expect(defaults.countIn).toBe(true);
    const normalized = normalizePreferences({
      instrumentId: 'unknown',
      fontSize: 999,
      darkMode: 'yes',
      favoriteIds: ['a', 'a', 42],
      perScore: {
        x: {
          speed: 999,
          fontSize: 5,
          lineGapPercent: 999,
          transpose: 100,
          timbreId: 'unknown',
          instrumentId: 'xiao8',
        },
      },
    });
    expect(normalized.instrumentId).toBe('xiao8');
    expect(normalized.darkMode).toBe(false);
    expect(normalized).not.toHaveProperty('favoriteIds');
    expect(normalized.perScore.x?.speed).toBe(2);
    expect(normalized.perScore.x?.fontSize).toBe(16);
    expect(normalized.perScore.x?.lineGapPercent).toBe(160);
    expect(normalized.perScore.x).not.toHaveProperty('transpose');
    expect(normalized.perScore.x?.timbreId).toBe('xiao');
  });

  it('默认乐器调与校准属性可持久化，旧偏好和失效校准会安全回退', () => {
    const defaults = createDefaultPreferences();
    expect(defaults.instrumentKey).toBe('G');
    expect(defaults.instrumentCalibration).toBeNull();
    const calibration = {
      instrumentId: 'dizi6',
      key: 'D',
      offsetCents: -12,
      stabilityCents: 8,
      consistencyCents: 5,
      calibratedAt: 123,
      steps: [
        { degree: '1', pitchLabel: 'D4', deviationCents: -10, spreadCents: 6 },
        { degree: '3', pitchLabel: 'F♯4', deviationCents: -12, spreadCents: 8 },
        { degree: '5', pitchLabel: 'A4', deviationCents: -14, spreadCents: 4 },
      ],
    };
    const normalized = normalizePreferences({
      instrumentId: 'dizi6',
      instrumentKey: 'D',
      instrumentCalibration: calibration,
    });
    expect(normalized.instrumentKey).toBe('D');
    expect(normalized.instrumentCalibration).toEqual(calibration);

    const legacy = normalizePreferences({ instrumentId: 'harmonica12' });
    expect(legacy.instrumentKey).toBe('C');
    expect(legacy.instrumentCalibration).toBeNull();

    const stale = normalizePreferences({
      instrumentId: 'xiao8',
      instrumentKey: 'X',
      instrumentCalibration: calibration,
    });
    expect(stale.instrumentKey).toBe('G');
    expect(stale.instrumentCalibration).toBeNull();
  });

  it('保留旧版选段循环和范围，优先读取新版循环方式', () => {
    const preferences = normalizePreferences({
      perScore: {
        legacyOn: { loopEnabled: true, loopStart: 2, loopEnd: 4 },
        legacyOff: { loopEnabled: false, loopStart: 1, loopEnd: 5 },
        full: { loopMode: 'full', loopStart: 3, loopEnd: 6 },
        off: { loopMode: 'off', loopEnabled: true },
      },
    });
    expect(resolveScorePrefs(preferences, 'legacyOn', 8)).toMatchObject({ loopMode: 'segment', loopStart: 2, loopEnd: 4 });
    expect(resolveScorePrefs(preferences, 'legacyOff', 8)).toMatchObject({ loopMode: 'off', loopStart: 1, loopEnd: 5 });
    expect(resolveScorePrefs(preferences, 'full', 8)).toMatchObject({ loopMode: 'full', loopStart: 3, loopEnd: 6 });
    expect(resolveScorePrefs(preferences, 'off', 8).loopMode).toBe('off');
  });

  it('单曲偏好按真实小节数夹紧循环范围，倍速循环顺序稳定', () => {
    const base = createDefaultPreferences();
    const prefs = resolveScorePrefs({
      ...base,
      perScore: {
        short: { ...resolveScorePrefs(base, 'short', 8), loopStart: 6, loopEnd: 9 },
      },
    }, 'short', 3);
    expect(prefs.loopStart).toBe(2);
    expect(prefs.loopEnd).toBe(2);
    expect(findNextSpeed(0.75, [0.5, 0.75, 1, 1.25])).toBe(1);
    expect(findNextSpeed(1.25, [0.5, 0.75, 1, 1.25])).toBe(0.5);
  });
});

describe('M 站曲谱工具', () => {
  it('编辑器内置的新建模板与粘贴示例都符合 core 真实语法', () => {
    for (const source of [M_NEW_SOURCE, M_SAMPLE_SOURCE]) {
      const result = parse(source);
      expect(result.errors).toEqual([]);
      expect(result.score).not.toBeNull();
      expect(result.score?.measures.length).toBeGreaterThan(0);
    }
  });

  it('隐藏歌词和后段切片都保留真实曲谱结构', () => {
    const score = sampleScore();
    const noLyrics = hideScoreLyrics(score);
    expect(noLyrics.measures.every(measure => !('lyrics' in measure))).toBe(true);
    const sliced = sliceScoreFromMeasure(score, 2);
    expect(sliced?.measures.map(measure => measure.number)).toEqual([2]);
    expect(sliced?.secondaryVoice).toBeUndefined();
  });

  it('元信息输入会同步回真实源码，新建头信息时保留正文', () => {
    const withHeader = updateSourceMetadata('---\n标题：旧名\n调号：C\n---\n\nQ 1 2 3 4 ||', 'title', '新名');
    expect(withHeader).toContain('标题：新名');
    expect(withHeader).toContain('调号：C');
    expect(parse(withHeader).score?.metadata.title).toBe('新名');
    const fromBodyOnly = updateSourceMetadata('Q 1 2 3 4 ||', 'tempo', '96');
    expect(fromBodyOnly).toMatch(/^---\n速度：96\n---/);
    expect(parse(fromBodyOnly).score?.metadata.tempo).toBe(96);
  });

  it('不同乐器给出真实可读的指法 / 唱名提示', () => {
    const score = sampleScore();
    const note = score.measures[0]?.notes[0];
    const xiao = getFingeringDisplay('xiao8', note, score);
    expect(xiao.kind).toBe('pipe');
    expect(xiao.holes).toHaveLength(8);
    expect(xiao.holes.filter(hole => hole === 'open')).toHaveLength(1);
    const vocal = getFingeringDisplay('vocal', note, score);
    expect(vocal.hint).toContain('mi');
    const harmonica = getFingeringDisplay('harmonica12', note, score);
    expect(harmonica.kind).toBe('harmonica');
    expect(getFingeringDisplay('xiao8', null, score).hint).toBe('已到曲末');
  });
});

describe('M 站音准校准', () => {
  it('按所选调验证 1、3、5 并计算整体偏差与稳定度', () => {
    const result = inferMCalibration('G', [
      { stepIndex: 0, midi: 67.1, spreadCents: 8 },
      { stepIndex: 1, midi: 71.1, spreadCents: 6 },
      { stepIndex: 2, midi: 74.1, spreadCents: 10 },
    ]);
    expect(result.status).toBe('complete');
    if (result.status !== 'complete') throw new Error('应该完成校准');
    expect(result.result.offsetCents).toBe(10);
    expect(result.result.stabilityCents).toBe(10);
    expect(result.result.consistencyCents).toBe(0);
    expect(result.result.steps.map(step => [step.degree, step.pitchLabel])).toEqual([
      ['1', 'G4'], ['3', 'B4'], ['5', 'D5'],
    ]);
  });

  it('不同八度仍可校准，错误音高会拒绝并指出应奏音级', () => {
    expect(matchMCalibrationPitch('G', 0, 55.02)).toMatchObject({ ok: true, deviationCents: 2, pitchLabel: 'G3' });
    expect(matchMCalibrationPitch('G', 0, 69)).toEqual({ ok: false, expectedDegree: '1', detectedPitch: 'A4' });
    expect(matchMCalibrationPitch('C', 2, 79.03)).toMatchObject({ ok: true, deviationCents: 3, pitchLabel: 'G5' });
  });

  it('音准不一致或波动过大时要求重奏对应步骤', () => {
    const interval = inferMCalibration('C', [
      { stepIndex: 0, midi: 60, spreadCents: 5 },
      { stepIndex: 1, midi: 64, spreadCents: 5 },
      { stepIndex: 2, midi: 67.4, spreadCents: 5 },
    ]);
    expect(interval).toEqual({ status: 'retry', stepIndex: 2, reason: 'interval', residualCents: 40 });
    const unstable = inferMCalibration('C', [
      { stepIndex: 0, midi: 60, spreadCents: 30 },
      { stepIndex: 1, midi: 64, spreadCents: 5 },
      { stepIndex: 2, midi: 67, spreadCents: 5 },
    ]);
    expect(unstable).toEqual({ status: 'retry', stepIndex: 0, reason: 'unstable', spreadCents: 30 });
  });

  it('默认乐器名称跟随校准后的调', () => {
    expect(getMInstrument('xiao8', 'D').short).toBe('八孔 D 调洞箫');
    expect(getMInstrument('dizi6', 'F').short).toBe('六孔 F 调竹笛');
    expect(getMInstrument('harmonica12', 'A').short).toBe('12 孔 A 调口琴');
  });
});

describe('M 站谱面排版', () => {
  it('详情页使用 core 紧凑预设，默认字号 28px 且可上下调整', () => {
    const defaults = layoutPrefs();
    expect(getMScoreLayoutConfig(defaults).tuning).toEqual(LAYOUT_PRESETS.compact);
    expect(M_DEFAULT_FONT_SIZE).toBe(28);
    expect(M_FONT_SIZE_RANGE).toEqual({ min: 16, max: 40 });
    const prefs = resolveScorePrefs(createDefaultPreferences(), 'any-score', 8);
    expect(prefs.fontSize).toBe(28);
    expect(prefs.lineGapPercent).toBe(100);
    expect(prefs.pageMargin).toBe(10);
    expect(prefs.fillLines).toBe(true);
    expect(prefs.measuresPerLine).toBe(0);
    expect(prefs.noteSpacingPercent).toBe(100);
    expect(prefs.measurePaddingPx).toBe(3);
    expect(prefs.lyricsFontSizePercent).toBe(85);
    expect(prefs.lyricOffsetPercent).toBe(100);
    expect(prefs.lyricRowGapPercent).toBe(100);
    expect(prefs.headerMode).toBe('full');
    expect(prefs.headerGapPercent).toBe(100);
    expect(prefs.repeatPaddingPercent).toBe(100);
  });

  it('行距设置可放大或收紧歌词与下一行的距离', () => {
    const base = getMScoreLayoutConfig(layoutPrefs()).tuning!;
    const loose = getMScoreLayoutConfig(layoutPrefs({ lineGapPercent: 130 })).tuning!;
    const tight = getMScoreLayoutConfig(layoutPrefs({ lineGapPercent: 70 })).tuning!;
    expect(loose.natural.lineGapRatio).toBeCloseTo(base.natural.lineGapRatio * 1.3);
    expect(loose.natural.minLineGap).toBeCloseTo(base.natural.minLineGap * 1.3);
    expect(loose.natural.lyricClearanceRatio).toBeCloseTo(base.natural.lyricClearanceRatio * 1.3);
    expect(tight.natural.lyricClearanceRatio).toBeCloseTo(base.natural.lyricClearanceRatio * 0.7);
  });

  it('字号放大时上下左右边距轻微增加', () => {
    const base = getMScoreLayoutConfig(layoutPrefs()).tuning!;
    const large = getMScoreLayoutConfig(layoutPrefs({ fontSize: 40 })).tuning!;
    expect(large.shared.marginLeft).toBeGreaterThan(base.shared.marginLeft);
    expect(large.shared.marginTop).toBeGreaterThan(base.shared.marginTop);
    expect(large.shared.marginLeft - base.shared.marginLeft).toBeLessThanOrEqual(6);
    expect(getMScoreLayoutConfig(layoutPrefs({ fontSize: 16 })).tuning).toEqual(LAYOUT_PRESETS.compact);
  });

  it('全部谱面参数可调节并映射到布局配置', () => {
    const base = getMScoreLayoutConfig(layoutPrefs()).tuning!;
    const tuned = getMScoreLayoutConfig(layoutPrefs({
      fontSize: 40,
      pageMargin: 20,
      fillLines: false,
      measuresPerLine: 2,
      noteSpacingPercent: 120,
      measurePaddingPx: 6,
      lyricsFontSizePercent: 95,
      lyricOffsetPercent: 120,
      lyricRowGapPercent: 130,
      headerMode: 'minimal',
      headerGapPercent: 120,
      repeatPaddingPercent: 130,
    }));
    expect(tuned.measuresPerLine).toBe(2);
    expect(tuned.marginTop).toBeGreaterThan(48);
    expect(tuned.tuning!.natural.fillLines).toBe(false);
    expect(tuned.tuning!.natural.measurePaddingRatio).toBeCloseTo(6 / 18);
    expect(tuned.tuning!.natural.noteSpacingFactor).toBeCloseTo(base.natural.noteSpacingFactor * 1.2);
    expect(tuned.tuning!.natural.lyricRowGapRatio).toBeCloseTo(base.natural.lyricRowGapRatio * 1.3);
    expect(tuned.tuning!.natural.repeatPaddingRatio).toBeCloseTo(base.natural.repeatPaddingRatio * 1.3);
    expect(tuned.tuning!.shared.marginLeft).toBe(24);
    expect(tuned.tuning!.shared.lyricsFontSizeRatio).toBeCloseTo(0.95);
    expect(tuned.tuning!.shared.lyricOffsetRatio).toBeCloseTo(base.shared.lyricOffsetRatio * 1.2);
  });

  it('新谱面偏好越界值会被归一化夹取', () => {
    const normalized = normalizePreferences({
      perScore: {
        x: {
          pageMargin: 999,
          fillLines: false,
          measuresPerLine: 99,
          noteSpacingPercent: 1,
          measurePaddingPx: 99,
          lyricsFontSizePercent: 200,
          lyricOffsetPercent: 1,
          lyricRowGapPercent: 999,
          headerMode: 'unknown',
          headerGapPercent: 999,
          repeatPaddingPercent: 1,
        },
      },
    });
    const prefs = normalized.perScore.x!;
    expect(prefs.pageMargin).toBe(24);
    expect(prefs.fillLines).toBe(false);
    expect(prefs.measuresPerLine).toBe(4);
    expect(prefs.noteSpacingPercent).toBe(80);
    expect(prefs.measurePaddingPx).toBe(8);
    expect(prefs.lyricsFontSizePercent).toBe(100);
    expect(prefs.lyricOffsetPercent).toBe(60);
    expect(prefs.lyricRowGapPercent).toBe(140);
    expect(prefs.headerMode).toBe('full');
    expect(prefs.headerGapPercent).toBe(160);
    expect(prefs.repeatPaddingPercent).toBe(60);
  });

  it('谱面设置修改后自动写入 localStorage，重新加载后恢复', async () => {
    const storage = new Map<string, string>();
    const localStorage = {
      getItem: (key: string) => storage.get(key) ?? null,
      setItem: (key: string, value: string) => { storage.set(key, value); },
      removeItem: (key: string) => { storage.delete(key); },
    };
    vi.stubGlobal('window', { localStorage });
    try {
      const { useMStore } = await import('../store');
      const patch = {
        fontSize: 34,
        lineGapPercent: 120,
        pageMargin: 16,
        fillLines: false,
        measuresPerLine: 2,
        noteSpacingPercent: 110,
        measurePaddingPx: 5,
        lyricsFontSizePercent: 90,
        lyricOffsetPercent: 110,
        lyricRowGapPercent: 120,
        headerMode: 'compact' as const,
        headerGapPercent: 120,
        repeatPaddingPercent: 120,
      };
      useMStore.getState().patchScorePrefs('score-storage', patch, 8);
      const raw = localStorage.getItem(M_PREFS_STORAGE_KEY);
      expect(raw).toBeTruthy();
      const stored = JSON.parse(raw!) as { perScore: Record<string, unknown> };
      expect(stored.perScore['score-storage']).toMatchObject(patch);
      const reloaded = normalizePreferences(JSON.parse(raw!));
      expect(resolveScorePrefs(reloaded, 'score-storage', 8)).toMatchObject(patch);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('小节首音索引直接由曲谱结构计算，不依赖参考布局', () => {
    const score = parse('Q 1 2 3 4 | 5 6 7 1 ||').score!;
    expect(firstNoteIndexForMeasure(score, 1)).toBe(0);
    expect(firstNoteIndexForMeasure(score, 2)).toBe(4);
    expect(firstNoteIndexForMeasure(score, 99)).toBe(0);
  });
});

describe('M 站练琴统计', () => {
  it('统计本周分钟、连续打卡和平均音准', () => {
    const now = new Date(2026, 11, 30, 12, 0, 0).getTime();
    const records: MPracticeRecord[] = [
      { id: 'a', scoreId: 'x', scoreTitle: '测试', instrumentId: 'xiao8', at: now - 60_000, seconds: 120, accuracy: 90 },
      { id: 'b', scoreId: 'x', scoreTitle: '测试', instrumentId: 'xiao8', at: now - 24 * 60 * 60_000, seconds: 60, accuracy: 70 },
      { id: 'c', scoreId: 'x', scoreTitle: '测试', instrumentId: 'xiao8', at: now - 10 * 24 * 60 * 60_000, seconds: 600, accuracy: 50 },
    ];
    const stats = computePracticeStats(records, now);
    expect(stats.weekMinutes).toBe(3);
    expect(stats.activeDays).toBe(2);
    expect(stats.streakDays).toBe(2);
    expect(stats.accuracy).toBe(70);
    expect(formatPracticeMinutes(4)).toBe(1);
  });

  it('不足一分钟的真实练习也显示为 1 分钟', () => {
    const now = new Date(2026, 11, 30, 12, 0, 0).getTime();
    const stats = computePracticeStats([
      { id: 'short', scoreId: 'x', scoreTitle: '测试', instrumentId: 'xiao8', at: now, seconds: 4, accuracy: null },
    ], now);
    expect(stats.weekMinutes).toBe(1);
    expect(stats.accuracy).toBeNull();
  });
});
