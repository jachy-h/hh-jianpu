import { parse } from '@hh-jianpu/core';
import { scoreRecording } from '../services/recordingScore';
import { describe, expect, it, vi, afterEach } from 'vitest';
import { recordingConstraints, recordingRange, readRecordingInput, saveRecordingInput, relativePitch } from '../services/recordingInput';
import { describePitch } from '../utils/followOctave';

describe('录音设置', () => {
  afterEach(() => { vi.unstubAllGlobals(); });
  it('默认开启降噪，允许保留原音', () => {
    expect(recordingConstraints().noiseSuppression).toBe(true);
    expect(recordingConstraints({ ...readRecordingInput(), noiseSuppression: false }))
      .toEqual({ noiseSuppression: false, channelCount: 1, echoCancellation: false, autoGainControl: false });
  });
  it('按乐器调号换算音域和孔位', () => {
    const input = readRecordingInput();
    expect(recordingRange(input, 'C')).toMatchObject({ min: 60, max: 96 });
    const range = recordingRange(input, 'D');
    expect(range).toMatchObject({ min: 62, max: 98 });
    expect(describePitch(62, 'harmonica', range.shift)).toContain('第 1 孔吹气');
  });
  it('按确认的八度将演奏音高映射到谱面并保留音偏', () => {
    expect(relativePitch(72.23, 1)).toBe(60.2);
    expect(relativePitch(47.9, -1)).toBe(59.9);
  });
  it('C5 中音 1 略高 10 音分时，按所选八度评分', () => {
    const score = parse('---\n调号：C\n拍号：4/4\n---\nQ 1 1 1 1 |').score;
    const rate = (octave: number) => scoreRecording(score, [0, 1, 2, 3].map(n => ({
      n, t: n * 0.5, b: n, m: relativePitch(72.1, octave),
    })));
    expect(rate(0)?.wrongPercent).toBe(100);
    expect(rate(1)?.excellentPercent).toBe(100);
  });
  it('跳过提示时能恢复设置，损坏数据回退默认值', () => {
    const storage = new Map<string, string>();
    vi.stubGlobal('localStorage', { getItem: storage.get.bind(storage), setItem: storage.set.bind(storage) });
    const input = { ...readRecordingInput(), noiseSuppression: false, octave: 1 };
    saveRecordingInput(input);
    expect(readRecordingInput()).toEqual(input);
    saveRecordingInput({ ...input, octave: -1 });
    expect(readRecordingInput().octave).toBe(0);
  });
});
