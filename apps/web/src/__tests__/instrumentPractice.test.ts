import { describe, expect, it } from 'vitest';
import { detectPitchMidi } from '../services/pitch';
import { findFollowNote, followNotation, prepareFollowScore } from '../utils/instrumentFollow';
import { TUNING_PRACTICE, getPracticeFeedback, getPracticeHint, getPracticeMeterLimit, getPracticeTileDeviation, stablePracticePitch } from '../utils/instrumentPractice';

describe('乐器跟谱音准练习', () => {
  const target = (source: string) => {
    const { frames } = prepareFollowScore(source);
    const note = findFollowNote(frames, 0.1);
    if (!note) throw new Error('需要一个发声的目标音');
    return note;
  };

  it('用曲谱调号和变音记号显示目标与实测简谱', () => {
    const note = target('调号：G\nQ b3 - |');
    expect(note).toMatchObject({ midi: 70, notation: { pitch: 3, accidental: 'flat', octave: 0 } });
    expect(getPracticeFeedback(82, note, 'G').notation).toEqual({ pitch: 3, accidental: 'flat', octave: 1 });
    expect(followNotation(62, 'G')).toMatchObject({ pitch: 5, octave: -1 });
    expect(followNotation(62, 'D')).toMatchObject({ pitch: 1, octave: 0 });
  });

  it('保留正负音分偏差，辨别音准和错音', () => {
    const note = target('Q 1 - |');
    expect(getPracticeFeedback(60.12, note, 'C')).toMatchObject({ cents: 12, status: '音准' });
    expect(getPracticeFeedback(60.28, note, 'C')).toMatchObject({ cents: 28, status: '偏高' });
    expect(getPracticeFeedback(59.75, note, 'C')).toMatchObject({ cents: -25, status: '偏低' });
    expect(getPracticeFeedback(59, note, 'C')).toMatchObject({ cents: -100, status: '吹成了其他音' });
  });

  it('保留一到两个八度的完整偏差', () => {
    const note = target('调号：G\nQ 6, - |');
    expect(getPracticeFeedback(76.08, note, 'G')).toMatchObject({ cents: 1208, octaveShift: 1, status: '错八度' });
    expect(getPracticeFeedback(88, note, 'G')).toMatchObject({ cents: 2400, octaveShift: 2, notation: { pitch: 6, octave: 1 } });
    expect(getPracticeHint('xiao', 64, 76, 1)).toContain('超吹');
  });

  it('从目标指法推导要打开或按严的孔位', () => {
    expect(getPracticeHint('xiao', 71, 69, 0)).toContain('第 7 孔是否完全打开');
    expect(getPracticeHint('xiao', 69, 71, 0)).toContain('第 7 孔是否按严');
    expect(getPracticeHint('xiao', 71, 68, 0)).toBeNull();
    expect(getPracticeHint('harmonica', 75, 74, 0)).toContain('按下推键');
  });

  it('笛子按开孔、按严、半开孔与气息音区提示', () => {
    expect(getPracticeHint('dizi', 69, 67, 0)).toContain('第 4 孔是否完全打开');
    expect(getPracticeHint('dizi', 67, 69, 0)).toContain('第 4 孔是否按严');
    expect(getPracticeHint('dizi', 71, 72, 0)).toContain('第 6 孔是否按严');
    expect(getPracticeHint('dizi', 71, 72, 0)).toContain('第 4、5 孔是否完全打开');
    expect(getPracticeHint('dizi', 68, 67, 0)).toContain('第 4 孔是否开半孔');
    expect(getPracticeHint('dizi', 70, 69, 0)).toContain('第 5 孔是否开半孔');
    expect(getPracticeHint('dizi', 62, 74, 1)).toContain('超吹');
    expect(getPracticeHint('dizi', 74, 62, -1)).toContain('基础音区');
    expect(getPracticeHint('dizi', 64, 62, 0)).toContain('第 1 孔是否完全打开');
    expect(getPracticeHint('dizi', 60, 62, 0)).toBeNull();
  });

  it('收到稳定音高后才判断，对静音和频率跳动不评级', () => {
    expect(stablePracticePitch([null, 69.04, 69.1, 69.08])).toBe(69.08);
    expect(stablePracticePitch([69, 69, null])).toBeNull();
    expect(stablePracticePitch([69, 81, 69])).toBeNull();
  });

  it('按乐器调性覆盖练习目标，标出洞箫扩展高音', () => {
    const lists = TUNING_PRACTICE;
    expect(lists['harmonica-c'].notes.map(note => note.midi)).toEqual(Array.from({ length: 37 }, (_, i) => 60 + i).filter(n => [0,2,4,5,7,9,11].includes(n%12)));
    expect(lists['xiao-g'].notes.map(note => note.midi)).toEqual(Array.from({ length: 37 }, (_, index) => 62 + index));
    expect(lists['dizi-small-g'].notes.map(note => note.midi)).toEqual(Array.from({ length: 25 }, (_, index) => 62 + index));
    expect(lists['xiao-g'].groups.filter(group => group.extended).flatMap(group => group.notes.map(note => note.midi)))
      .toEqual([92, 93, 94, 95, 96, 97, 98]);
    expect(lists['xiao-g'].notes[0].notation).toMatchObject({ octave: -1, pitch: 5 });
    expect(lists['harmonica-c'].notes[21].notation).toMatchObject({ octave: 3, pitch: 1 });
  });

  it('口哨练习音表使用参考音域，错音时不套用其他乐器的孔位提示', () => {
    expect(TUNING_PRACTICE['whistle-c'].notes.map(note => note.midi))
      .toEqual(Array.from({ length: 25 }, (_, index) => 60 + index));
    expect(getPracticeHint('whistle', 60, 72, 1)).toBeNull();
    expect(getPracticeHint('whistle', 60, 61, 0)).toBeNull();
  });

  it('根据最近半音判定成绩，并将大偏差纳入可视范围', () => {
    const note = target('Q 1 - |');
    expect(getPracticeFeedback(60.2, note, 'C').grade).toBe('accurate');
    expect(getPracticeFeedback(59.79, note, 'C').grade).toBe('detuned');
    expect(getPracticeFeedback(60.5, note, 'C').grade).toBe('wrong');
    expect(getPracticeFeedback(72, note, 'C').grade).toBe('wrong');
    expect([0, 50, -51, -200, 1200, 2400, 5001].map(getPracticeMeterLimit))
      .toEqual([50, 50, 200, 200, 1200, 2400, 6000]);
  });

  it('卡片共用固定音分刻度，超量程仍显示精确偏差', () => {
    expect(getPracticeTileDeviation(-25)).toEqual({ position: 25, overflow: undefined, value: '−25', label: '偏低 25 音分' });
    expect(getPracticeTileDeviation(28)).toEqual({ position: 78, overflow: undefined, value: '+28', label: '偏高 28 音分' });
    expect(getPracticeTileDeviation(0)).toEqual({ position: 50, overflow: undefined, value: '0', label: '0 音分' });
    expect(getPracticeTileDeviation(-2400)).toMatchObject({ position: 0, overflow: 'low', value: '−2400' });
    expect(getPracticeTileDeviation(1200)).toMatchObject({ position: 100, overflow: 'high', value: '+1200' });
    expect(getPracticeTileDeviation(-50).overflow).toBeUndefined();
    expect(getPracticeTileDeviation(50).overflow).toBeUndefined();
  });

  it('随机噪声不生成可评分音高', () => {
    let seed = 17;
    const noise = Float32Array.from({ length: 2048 }, () => {
      seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
      return (seed / 2 ** 32 - .5) * .4;
    });
    expect(detectPitchMidi(noise, 24000, { maxFrequency: 2500, checkHarmonics: true })).toBeNull();
  });

  it('覆盖口琴最高音，并在响亮的二次谐波下保留基频', () => {
    const sampleRate = 24000;
    const signal = (f: number, a: number, b: number) => Float32Array.from({ length: 2048 }, (_, i) => {
      const phase = 2 * Math.PI * f * i / sampleRate;
      return a * Math.sin(phase) + b * Math.sin(phase * 2);
    });
    const options = { maxFrequency: 2500, checkHarmonics: true };
    for (const midi of [60, 62, 98]) {
      expect(detectPitchMidi(signal(440 * 2 ** ((midi - 69) / 12), .3, 0), sampleRate, options)).toBeCloseTo(midi, 1);
    }
    expect(detectPitchMidi(signal(392, .12, .3), sampleRate, options)).toBeCloseTo(67, 1);
  });
});
