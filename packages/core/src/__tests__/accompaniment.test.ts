import { describe, expect, it } from 'vitest';
import { createPlaybackMeasures, generateAccompaniment, parse } from '../index.js';

const styles = ['guzheng', 'guqin', 'piano', 'guitar'] as const;
const jasmine = parse("3 3 5 6 | 1' 1' 6 5 | 5 6 5 3 | 5 3 2 - |").score!;

describe('自动伴奏', () => {
  it('同一谱面有四种独立音型，古琴比古筝稀疏，第一小节即可进入', () => {
    const original = JSON.stringify(jasmine);
    const [zheng, qin, piano, guitar] = styles.map(style => generateAccompaniment(jasmine, style));
    expect(qin.length).toBeGreaterThanOrEqual(6);
    expect(qin.length).toBeLessThanOrEqual(10);
    expect(zheng.length).toBeGreaterThanOrEqual(12);
    expect(zheng.length).toBeLessThanOrEqual(18);
    expect(qin.slice(0, 2).map(n => n.startBeat)).toEqual([0, 2]);
    expect(qin[0].velocity).toBeGreaterThan(qin[1].velocity);
    expect(qin[0].midi).toBeLessThan(qin[1].midi);
    expect(zheng[0].startBeat).toBe(0);
    const ending = zheng.filter(n => n.startBeat >= 14);
    expect(ending).toHaveLength(3);
    for (let i = 1; i < ending.length; i++) {
      expect(ending[i].midi).toBeLessThan(ending[i - 1].midi);
      expect(ending[i].velocity).toBeLessThan(ending[i - 1].velocity);
    }
    expect(piano.length).toBeGreaterThan(guitar.length);
    expect(guitar.length).toBeGreaterThan(zheng.length);
    expect(generateAccompaniment(jasmine, 'guqin')).toEqual(qin);
    expect(JSON.stringify(jasmine)).toBe(original);
  });

  it.each(styles)('%s 反复、变拍、换气和延音遵守边界', style => {
    const score = parse('||: 1 3 v 5 - | 6 5 3 2 :|| @3/4@ 1 - - | @6/8@ 1/ 2/ 3/ 5/ 3/ 1/ |').score!;
    const bars = createPlaybackMeasures(score, null);
    expect(bars.map(bar => bar.startBeat)).toEqual([0, 4, 8, 12, 16, 19]);
    const notes = generateAccompaniment(score, style);
    expect(notes.some(n => n.occurrence >= 2)).toBe(true);
    for (const note of notes) {
      const bar = bars[note.occurrence];
      expect(note.startBeat).toBeGreaterThanOrEqual(bar.startBeat);
      expect(note.durationBeats).toBeGreaterThan(0);
      expect(note.startBeat).toBeLessThan(bar.endBeat);
      const end = note.startBeat + note.durationBeats;
      expect(end).toBeLessThanOrEqual(bars[bars.length - 1].endBeat);
      if (style === 'guitar' || style === 'piano') expect(end).toBeLessThanOrEqual(bar.endBeat);
      for (const boundary of [2, 8, 10]) {
        if (note.startBeat < boundary) expect(end).toBeLessThanOrEqual(boundary);
      }
      expect(Number.isInteger(note.midi)).toBe(true);
    }
  });

  it('倚音不改变和声或拍点，延长线跨小节时保留前一个音高', () => {
    const plain = parse('5 - - - | - 3 2 1 |').score!;
    const grace = parse('^4// 5 - - - | - 3 2 1 |').score!;
    const held = parse('5 - - - | 5 3 2 1 |').score!;
    for (const style of styles) {
      expect(generateAccompaniment(grace, style)).toEqual(generateAccompaniment(plain, style));
      expect(generateAccompaniment(held, style)).toEqual(generateAccompaniment(plain, style));
    }
  });

  it('重拍遇到临时变化音时避开与主旋律的半音和三全音冲突', () => {
    const melody = parse('#4 - - - | b7 - - - |').score!;
    for (const style of styles) {
      for (const n of generateAccompaniment(melody, style)) {
        const pitch = n.measureNumber === 1 ? 66 : 70;
        expect([1, 6, 11]).not.toContain((pitch - n.midi) % 12);
      }
    }
  });

  it('民乐可以在句末整拍组休止中回应，反复时保持相同的进入拍点', () => {
    const score = parse('||: 1 3 0 0 :|| 0 0 0 0 |').score!;
    for (const style of ['guqin', 'guzheng'] as const) {
      const notes = generateAccompaniment(score, style);
      expect(notes.every(n => n.measureNumber === 1 && n.startBeat + n.durationBeats <= 8)).toBe(true);
      expect(notes.some(n => n.startBeat % 4 >= 2)).toBe(true);
      const first = notes.filter(n => n.occurrence === 0);
      expect(first.length).toBeGreaterThan(0);
      expect(notes.filter(n => n.occurrence === 1).map(n => n.startBeat)).toEqual(first.map(n => n.startBeat + 4));
    }
  });

  it('移调后和声跟随音级，节奏不跟随速度改变', () => {
    const base = parse('1 3 5 - |').score!;
    const notes = generateAccompaniment(base, 'piano');
    const higher = generateAccompaniment({ ...base, metadata: { ...base.metadata, key: 'D', tempo: 70 } }, 'piano');
    expect(higher.map(n => n.startBeat)).toEqual(notes.map(n => n.startBeat));
    expect(higher.map(n => n.midi % 12)).toEqual(notes.map(n => (n.midi + 2) % 12));
  });

  it('整小节休止与双声部不增加伴奏，民乐避开密集跑动', () => {
    const rests = parse('0 0 0 0 |').score!;
    const busy = parse('1/ 2/ 3/ 4/ 5/ 6/ 7/ 6/ |').score!;
    for (const style of styles) {
      expect(generateAccompaniment(rests, style)).toEqual([]);
      expect(generateAccompaniment({ ...jasmine, secondaryVoice: { id: 'lower', measures: jasmine.measures } }, style)).toEqual([]);
    }
    for (const style of ['guzheng', 'guqin'] as const) {
      expect(generateAccompaniment(busy, style).map(n => n.startBeat)).toEqual([0]);
    }
  });

  it.each(['guzheng', 'guqin'] as const)('%s 共同音可过小节线，同弦不叠音，最多三弦同时持续', style => {
    const score = parse('1 - - - | 1 - - - | 0 0 0 0 | 0 0 5 - |').score!;
    const notes = generateAccompaniment(score, style);
    expect(notes.some(n => n.startBeat < 4 && n.startBeat + n.durationBeats > 4)).toBe(true);
    expect(notes.some(n => n.startBeat >= 8 && n.startBeat < 14)).toBe(false);
    for (const note of notes) {
      const playing = notes.filter(n => n.startBeat <= note.startBeat && n.startBeat + n.durationBeats > note.startBeat);
      expect(playing.length).toBeLessThanOrEqual(3);
      expect(new Set(playing.map(n => n.midi)).size).toBe(playing.length);
    }
  });

  it.each(['guzheng', 'guqin'] as const)('%s 二拍短句保留重拍，冲突音前收声', style => {
    const score = parse('@2/4@ 1 1 | 1 1 | #1 - |').score!;
    const notes = generateAccompaniment(score, style);
    expect(notes.map(n => n.startBeat)).toEqual(expect.arrayContaining([0, 2, 3]));
    for (const note of notes.filter(n => n.startBeat < 4 && n.midi % 12 === 0)) {
      expect(note.startBeat + note.durationBeats).toBeLessThanOrEqual(4);
    }
  });

  it.each(['guzheng', 'guqin'] as const)('%s 区分三拍和复二拍的分组，节奏不随速度改变', style => {
    const score = parse('@3/4@ 1 1 1 | @6/8@ 1 - - |').score!;
    const notes = generateAccompaniment(score, style);
    expect(notes.map(n => n.startBeat)).toEqual(expect.arrayContaining([0, 2, 3, 4.5]));
    expect(generateAccompaniment({ ...score, metadata: { ...score.metadata, tempo: 60 } }, style)).toEqual(notes);
  });
});
