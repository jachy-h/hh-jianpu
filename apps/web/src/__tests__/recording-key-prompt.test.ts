import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { parse } from '@hh-jianpu/core';
import {
  buildPracticeTitle,
  createPracticeVersion,
  forgetKeyPromptSkip,
  localDateKey,
  needsKeyChange,
  readLastInstrumentKey,
  readTodayKeyPromptSkip,
  rememberInstrumentKey,
  rememberKeyPromptSkip,
  replaceSourceKey,
  replaceSourceTitle,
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
  it('调号不同时只改调号并生成练习版标题，音符和原曲谱不变', () => {
    const original = source('小星星');
    const score = parse(original).score!;
    const practice = createPracticeVersion(score, original, 'G')!;

    expect(practice.title).toBe('小星星-G调练习版');
    expect(practice.source).toContain('标题：小星星-G调练习版');
    expect(practice.source).toContain('调号：G');
    expect(practice.source).toContain('Q 1 2 3 1 |');
    // 只改调号与标题，其余源码逐字保留。
    expect(practice.source.replace('标题：小星星-G调练习版', '标题：小星星').replace('调号：G', '调号：C'))
      .toBe(original);

    const reparsed = parse(practice.source).score!;
    expect(reparsed.metadata.key).toBe('G');
    expect(reparsed.metadata.title).toBe('小星星-G调练习版');
    expect(score.metadata.key).toBe('C');
  });

  it('调号名称不同才生成练习版，调号相同直接录音', () => {
    const original = source('小星星');
    const score = parse(original).score!;
    expect(createPracticeVersion(score, original, 'C')).toBeNull();
    expect(needsKeyChange('C', 'C')).toBe(false);
    expect(needsKeyChange('C#', 'Db')).toBe(true);
    expect(needsKeyChange('C', 'G')).toBe(true);
  });

  it('练习版标题不会重复叠加，缺少标题时使用默认名', () => {
    expect(buildPracticeTitle('小星星', 'G')).toBe('小星星-G调练习版');
    expect(buildPracticeTitle('小星星-C调练习版', 'G')).toBe('小星星-G调练习版');
    expect(buildPracticeTitle('  ', 'D')).toBe('未命名曲谱-D调练习版');
    expect(replaceSourceTitle(source('旧标题'), '新标题')).toContain('标题：新标题');
    expect(replaceSourceTitle('---\n调号：C\n---\nQ 1 2 3 1 |', '新标题'))
      .toBe('---\n标题：新标题\n调号：C\n---\nQ 1 2 3 1 |');
    expect(replaceSourceKey(source('旧标题'), 'G')).toContain('调号：G');
    expect(replaceSourceKey('---\n标题：旧标题\n---\nQ 1 2 3 1 |', 'G'))
      .toBe('---\n调号：G\n标题：旧标题\n---\nQ 1 2 3 1 |');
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
});
