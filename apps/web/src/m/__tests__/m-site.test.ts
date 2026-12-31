import { describe, expect, it } from 'vitest';
import { parse } from '@hh-jianpu/core';
import {
  BUILTIN_SCORES,
  findMScore,
  getAllMScores,
  toLocalScoreEntry,
} from '../catalog';
import { getFingeringDisplay } from '../fingering';
import { M_NEW_SOURCE, M_SAMPLE_SOURCE } from '../config';
import { computePracticeStats, formatPracticeMinutes } from '../practiceStats';
import { createDefaultPreferences, findNextSpeed, normalizePreferences, resolveScorePrefs } from '../preferences';
import { effectiveScore, hideScoreLyrics, sliceScoreFromMeasure, updateSourceMetadata } from '../scoreUtils';
import type { MPracticeRecord } from '../types';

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
  it('内置 7 首精选曲谱都来自共享曲库且真实可解析', () => {
    expect(BUILTIN_SCORES).toHaveLength(7);
    expect(BUILTIN_SCORES.map(score => score.title)).toEqual(expect.arrayContaining([
      '茉莉花', '小星星', '沧海一声笑', '圣诞快乐劳伦斯先生', '竹笛入门 · 练习(1)', '欢乐颂', '爱尔兰画眉',
    ]));
    for (const entry of BUILTIN_SCORES) {
      expect(entry.builtIn).toBe(true);
      expect(entry.source).toMatch(/标题[：:]/);
      expect(entry.score, entry.title).not.toBeNull();
      expect(entry.errors, entry.title).toHaveLength(0);
    }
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
  it('首次访问预置 3 首收藏，未知值不会破坏偏好', () => {
    const defaults = createDefaultPreferences();
    expect(defaults.favoriteIds).toHaveLength(3);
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
          transpose: 100,
          timbreId: 'unknown',
          instrumentId: 'xiao8',
        },
      },
    });
    expect(normalized.instrumentId).toBe('xiao8');
    expect(normalized.darkMode).toBe(false);
    expect(normalized.favoriteIds).toEqual(['a']);
    expect(normalized.perScore.x?.speed).toBe(2);
    expect(normalized.perScore.x?.fontSize).toBe(18);
    expect(normalized.perScore.x?.transpose).toBe(11);
    expect(normalized.perScore.x?.timbreId).toBe('xiao');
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

  it('移调、隐藏歌词和后段切片都保留真实曲谱结构', () => {
    const score = sampleScore();
    const transposed = effectiveScore(score, 2);
    expect(transposed.metadata.key).toBe('D');
    expect(score.metadata.key).toBe('C');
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
