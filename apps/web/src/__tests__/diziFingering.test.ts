import { describe, expect, it } from 'vitest';
import { parse } from '@hh-jianpu/core';
import { findFollowNote, prepareFollowScore } from '../utils/instrumentFollow';
import { TUNING_PRACTICE } from '../utils/instrumentPractice';
import {
  DIZI_EXAMPLE, DIZI_PRACTICE_NOTES, DIZI_PREVIEW_NOTES,
  getDiziFingering,
} from '../utils/diziFingering';

describe('六孔小G调笛子指法', () => {
  it('以全按 D4 为筒音，按顺序打开下手孔升到基础音区', () => {
    expect(getDiziFingering(62)).toEqual({ openHoles: [], halfHoles: [], overblow: false });
    expect(getDiziFingering(64)).toEqual({ openHoles: [1], halfHoles: [], overblow: false });
    expect(getDiziFingering(67)).toEqual({ openHoles: [1, 2, 3], halfHoles: [], overblow: false });
    expect(getDiziFingering(71)).toEqual({ openHoles: [1, 2, 3, 4, 5], halfHoles: [], overblow: false });
  });

  it('标出叉口 4、半开孔变音与超吹音区', () => {
    expect(getDiziFingering(72)).toEqual({ openHoles: [1, 2, 3, 6], halfHoles: [], overblow: false });
    expect(getDiziFingering(70)).toEqual({ openHoles: [1, 2, 3, 4], halfHoles: [5], overblow: false });
    expect(getDiziFingering(68)).toEqual({ openHoles: [1, 2, 3], halfHoles: [4], overblow: false });
    expect(getDiziFingering(69)?.halfHoles).toEqual([]);
    expect(getDiziFingering(74)).toEqual({ openHoles: [], halfHoles: [], overblow: true });
    expect(getDiziFingering(76)).toEqual({ openHoles: [1], halfHoles: [], overblow: true });
    expect(getDiziFingering(79)).toEqual({ openHoles: [1, 2, 3], halfHoles: [], overblow: true });
    expect(getDiziFingering(86)).toEqual({ openHoles: [6], halfHoles: [], overblow: true });
  });

  it('覆盖 D4–D6 每个半音，音域外的音不套用近似指法', () => {
    expect(DIZI_PRACTICE_NOTES).toEqual(Array.from({ length: 25 }, (_, index) => 62 + index));
    expect(DIZI_PREVIEW_NOTES).toEqual(DIZI_PRACTICE_NOTES);
    expect(DIZI_PRACTICE_NOTES.every(midi => getDiziFingering(midi) !== null)).toBe(true);
    for (const midi of [60, 61, 87, 90]) {
      expect(getDiziFingering(midi)).toBeNull();
      expect(DIZI_PREVIEW_NOTES).not.toContain(midi);
    }
  });

  it('练习音沿用 1=G 的简谱八度与降音拼写', () => {
    const notes = TUNING_PRACTICE['dizi-small-g'].notes;
    expect(notes.map(note => note.midi)).toEqual(DIZI_PRACTICE_NOTES);
    expect(notes[0].notation).toEqual({ pitch: 5, octave: -1 });
    expect(notes.find(note => note.midi === 70)?.notation).toEqual({ pitch: 3, accidental: 'flat', octave: 0 });
    expect(notes[notes.length - 1].notation).toEqual({ pitch: 5, octave: 1 });
    expect(TUNING_PRACTICE['dizi-small-g'].groups.some(group => group.extended)).toBe(false);
  });

  it('示例从实际 D4 起，能演示半开孔、叉口、超吹与休止', () => {
    const parsed = parse(DIZI_EXAMPLE);
    expect(parsed.errors).toEqual([]);
    expect(parsed.score).not.toBeNull();
    const { frames } = prepareFollowScore(DIZI_EXAMPLE);
    expect([0.2, 4.2, 5.2, 6.2, 7.2, 8.2, 11.2].map(beat => findFollowNote(frames, beat)?.midi ?? null))
      .toEqual([62, 69, 70, 72, 74, 76, null]);
  });
});
