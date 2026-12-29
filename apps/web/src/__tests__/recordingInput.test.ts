import { parse } from '@hh-jianpu/core';
import { scoreRecording } from '../services/recordingScore';
import { describe, expect, it, vi, afterEach } from 'vitest';
import { KEY_OPTIONS } from '../services/recordingKeyPrompt';
import { extraInstruments } from '../services/recordingInstruments';
import { fitRecordingInput, instrumentSettings, recordingConstraints, recordingRange, readRecordingInput, saveRecordingInput, relativePitch } from '../services/recordingInput';
import { basePitch, describePitch } from '../utils/followOctave';

describe('录音设置', () => {
  afterEach(() => { vi.unstubAllGlobals(); });
  it.each(extraInstruments)('$label 的默认音高、调号切换和八度校准都在练习音域内', profile => {
    const input = { instrument: profile.id, octave: profile.octave, noiseSuppression: true };
    expect(instrumentSettings(profile.id)).toEqual({ key: profile.key, octave: profile.octave });
    expect(fitRecordingInput(input, profile.key)).toEqual(input);
    for (const key of KEY_OPTIONS) {
      const { octave } = fitRecordingInput(input, key);
      const pitch = basePitch(key) + octave * 12;
      expect(pitch).toBeGreaterThanOrEqual(profile.min);
      expect(pitch).toBeLessThanOrEqual(profile.max);
      expect(relativePitch(pitch, octave)).toBe(basePitch(key));
    }
  });
  it('降调乐器使用与调号一致的中音名称', () => {
    expect(describePitch(51, 'alto-sax', 0, 'Eb')).toBe('E♭3');
    expect(describePitch(46, 'tenor-sax', 0, 'Bb')).toBe('B♭2');
  });
  it('记住每件乐器单独确认的调号和八度', () => {
    const storage = new Map<string, string>();
    vi.stubGlobal('localStorage', { getItem: storage.get.bind(storage), setItem: storage.set.bind(storage) });
    saveRecordingInput({ instrument: 'guitar', octave: 0, noiseSuppression: true }, 'D');
    saveRecordingInput({ instrument: 'tenor-sax', octave: -2, noiseSuppression: false }, 'Bb');
    expect(readRecordingInput().octave).toBe(-2);
    expect(instrumentSettings('guitar')).toEqual({ key: 'D', octave: 0 });
  });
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
