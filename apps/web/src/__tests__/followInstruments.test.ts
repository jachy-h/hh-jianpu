import { describe, expect, it } from 'vitest';
import {
  FOLLOW_INSTRUMENTS, FOLLOW_TUNINGS, formatFollowTuningDetail, getDefaultFollowTuning,
  getFollowInstrument, getFollowTuning, getFollowTunings,
} from '../utils/followInstruments';
import { TUNING_PRACTICE } from '../utils/instrumentPractice';

describe('跟谱乐器与调性分离', () => {
  it('乐器选项只显示乐器名，调性在独立条目中列出', () => {
    expect(FOLLOW_INSTRUMENTS.map(item => item.label)).toEqual(['十二孔口琴', '八孔洞箫', '六孔笛子', '口哨']);
    expect(FOLLOW_INSTRUMENTS.every(item => !/[CG]\s*调/.test(item.label))).toBe(true);
    expect(FOLLOW_TUNINGS.map(item => item.label)).toEqual(['C 调', 'G 调', '小G调', '自由调']);
    expect(FOLLOW_INSTRUMENTS.map(item => item.cardTitle)).toEqual(['口琴吹吸', '洞箫指法', '笛子指法', '口哨']);
  });

  it('笛子明确为小G调，并注明大G调低音笛暂未收录', () => {
    const tuning = getDefaultFollowTuning('dizi');
    expect(tuning).toMatchObject({ id: 'dizi-small-g', key: 'G', label: '小G调', diagramName: '六孔小G调笛子' });
    expect(tuning.detail).toContain('D4');
    expect(tuning.note).toContain('大G调');
    expect(tuning.note).toContain('暂未收录');
    expect(formatFollowTuningDetail(tuning)).toContain('1=G');
    expect(formatFollowTuningDetail(tuning)).toContain('大G调低音笛（七孔）暂未收录');
    expect(getFollowTuning('dizi-small-g')).toBe(tuning);
  });

  it('每件乐器都有默认调，调性按乐器过滤', () => {
    expect(getFollowTunings('harmonica').map(item => item.id)).toEqual(['harmonica-c']);
    expect(getFollowTunings('xiao').map(item => item.id)).toEqual(['xiao-g']);
    expect(getFollowTunings('dizi').map(item => item.id)).toEqual(['dizi-small-g']);
    expect(getFollowTunings('whistle').map(item => item.id)).toEqual(['whistle-c']);
    expect(getDefaultFollowTuning('whistle')).toMatchObject({ label: '自由调', detail: expect.stringContaining('没有固定调') });
    for (const instrument of FOLLOW_INSTRUMENTS) {
      const tuning = getDefaultFollowTuning(instrument.id);
      expect(tuning.instrument).toBe(instrument.id);
      expect(getFollowInstrument(tuning.instrument)).toBe(instrument);
    }
  });

  it('每个调性有独立练习数据，音域与原调性一致', () => {
    expect(Object.keys(TUNING_PRACTICE).sort()).toEqual(FOLLOW_TUNINGS.map(item => item.id).sort());
    expect(TUNING_PRACTICE['harmonica-c'].key).toBe('C');
    expect(TUNING_PRACTICE['xiao-g'].key).toBe('G');
    expect(TUNING_PRACTICE['dizi-small-g'].key).toBe('G');
    expect(TUNING_PRACTICE['harmonica-c'].notes.map(note => note.midi))
      .toEqual([60,62,64,65,67,69,71,72,74,76,77,79,81,83,84,86,88,89,91,93,95,96]);
    expect(TUNING_PRACTICE['xiao-g'].notes.map(note => note.midi))
      .toEqual(Array.from({ length: 37 }, (_, index) => 62 + index));
    expect(TUNING_PRACTICE['xiao-g'].groups.filter(group => group.extended).flatMap(group => group.notes.map(note => note.midi)))
      .toEqual([92, 93, 94, 95, 96, 97, 98]);
    expect(TUNING_PRACTICE['dizi-small-g'].notes.map(note => note.midi))
      .toEqual(Array.from({ length: 25 }, (_, index) => 62 + index));
    expect(TUNING_PRACTICE['whistle-c'].key).toBe('C');
    expect(TUNING_PRACTICE['whistle-c'].notes.map(note => note.midi))
      .toEqual(Array.from({ length: 25 }, (_, index) => 60 + index));
  });
});
