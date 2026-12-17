import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { parse } from '@hh-jianpu/core';
import {
  forgetKeyPromptSkip,
  localDateKey,
  needsKeyChange,
  readEffectiveInstrumentKey,
  readLastInstrumentKey,
  readTodayKeyPromptSkip,
  rememberInstrumentKey,
  rememberKeyPromptSkip,
  saveInstrumentKeyChoice,
  withScoreKey,
} from '../services/recordingKeyPrompt';
import { TestStorage } from './test-storage';

const source = (title: string) => `---\n标题：${title}\n调号：C\n拍号：4/4\n速度：120\n---\nQ 1 2 3 1 |`;

beforeEach(() => {
  vi.stubGlobal('localStorage', new TestStorage());
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('录音调号确认', () => {
  it('调号不同时只影响录音曲谱，原曲谱源码和标题保持不变', () => {
    const original = source('小星星');
    const score = parse(original).score!;
    const recordingScore = withScoreKey(score, 'G');

    expect(recordingScore).not.toBe(score);
    expect(recordingScore.metadata.key).toBe('G');
    expect(recordingScore.metadata.title).toBe('小星星');
    expect(score.metadata.key).toBe('C');
    // 只克隆曲谱，不改源码，也不会生成新曲谱。
    expect(original).toContain('调号：C');
    expect(original).toContain('标题：小星星');
    expect(original).not.toContain('练习版');
  });

  it('调号相同直接复用原曲谱，调号名称不同才临时改调', () => {
    const score = parse(source('小星星')).score!;
    expect(withScoreKey(score, 'C')).toBe(score);
    expect(withScoreKey(score, undefined)).toBe(score);
    expect(needsKeyChange('C', 'C')).toBe(false);
    expect(needsKeyChange('C#', 'Db')).toBe(true);
    expect(needsKeyChange('C', 'G')).toBe(true);
  });

  it('“本曲谱今天不再提示”按曲谱和本地日期保存，过期后重新提示', () => {
    const today = new Date(2026, 11, 8, 10);
    rememberKeyPromptSkip('score-a', 'G', 'C', today);

    expect(readTodayKeyPromptSkip('score-a', today)).toEqual({ date: '2026-12-08', instrumentKey: 'G', scoreKey: 'C' });
    expect(readTodayKeyPromptSkip('score-b', today)).toBeNull();
    expect(readTodayKeyPromptSkip('score-a', new Date(2026, 11, 9, 10))).toBeNull();

    rememberKeyPromptSkip('score-b', 'C', 'C', new Date(2026, 11, 9, 10));
    // 写入新一天时清理过期记录。
    expect(readTodayKeyPromptSkip('score-a', new Date(2026, 11, 9, 10))).toBeNull();
  });

  it('取消勾选后清除记录，最近乐器调号会持久化', () => {
    const today = new Date(2026, 11, 8, 10);
    rememberKeyPromptSkip('score-a', 'G', 'C', today);
    forgetKeyPromptSkip('score-a');
    expect(readTodayKeyPromptSkip('score-a', today)).toBeNull();

    rememberInstrumentKey('G');
    expect(readLastInstrumentKey()).toBe('G');
    expect(localDateKey(today)).toBe('2026-12-08');
  });

  it('当前乐器调号优先取当天匹配的跳过记录，其次最近调号，最后回退曲谱调号', () => {
    const today = new Date(2026, 11, 8, 10);
    expect(readEffectiveInstrumentKey('C', 'score-a', today)).toBe('C');
    expect(readEffectiveInstrumentKey(undefined, null, today)).toBe('C');

    rememberInstrumentKey('G');
    expect(readEffectiveInstrumentKey('C', 'score-a', today)).toBe('G');

    rememberKeyPromptSkip('score-a', 'D', 'C', today);
    expect(readEffectiveInstrumentKey('C', 'score-a', today)).toBe('D');
    // 曲谱调号变化后旧的跳过记录不再匹配，回退到最近确认的乐器调号。
    expect(readEffectiveInstrumentKey('F', 'score-a', today)).toBe('G');
    expect(readEffectiveInstrumentKey('C', 'score-b', today)).toBe('G');
    expect(readEffectiveInstrumentKey('C', 'score-a', new Date(2026, 11, 9, 10))).toBe('G');
  });

  it('保存调号选择时同步最近调号，并按勾选状态写入或清除当天跳过记录', () => {
    const today = new Date(2026, 11, 8, 10);
    saveInstrumentKeyChoice(null, 'C', 'D', true, today);
    expect(readLastInstrumentKey()).toBe('D');

    // 不勾选“今天不再提示”：只记住最近调号，不写跳过记录。
    saveInstrumentKeyChoice('score-a', 'C', 'G', false, today);
    expect(readLastInstrumentKey()).toBe('G');
    expect(readTodayKeyPromptSkip('score-a', today)).toBeNull();

    // 勾选后写入跳过记录；再次确认新调号会更新其中的乐器调号。
    saveInstrumentKeyChoice('score-a', 'C', 'G', true, today);
    expect(readTodayKeyPromptSkip('score-a', today)).toEqual({ date: '2026-12-08', instrumentKey: 'G', scoreKey: 'C' });
    saveInstrumentKeyChoice('score-a', 'C', 'A', true, today);
    expect(readEffectiveInstrumentKey('C', 'score-a', today)).toBe('A');
    expect(readTodayKeyPromptSkip('score-a', today)?.instrumentKey).toBe('A');

    // 取消勾选后清除当天跳过记录，但保留刚选择的乐器调号。
    saveInstrumentKeyChoice('score-a', 'C', 'F', false, today);
    expect(readTodayKeyPromptSkip('score-a', today)).toBeNull();
    expect(readLastInstrumentKey()).toBe('F');
    expect(readEffectiveInstrumentKey('C', 'score-a', today)).toBe('F');
  });
});
