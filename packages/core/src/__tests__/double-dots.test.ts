import { describe, expect, it } from 'vitest';
import { calculateNoteBoundingBox, createLayout, durationInBeats, parse, scoreToSource, transposeScore } from '../index.js';
import type { Note, Rest } from '../types/index.js';

describe('双附点时值', () => {
  const scoreOf = (body: string) => {
    const parsed = parse(['---', '拍号: 4/4', '---', body].join('\n'));
    if (!parsed.score) throw new Error('测试谱面没有生成');
    return parsed;
  };

  it('音符与休止符均可写两个符头附点，时值乘 1.75', () => {
    const { score, errors } = scoreOf('1.. 2 3 4// | 2//.. 3//.. 4//.. 5//.. 6//.. 7//.. 1//.. 2// 3// 4// | 0.. 2 3 |');
    expect(errors.filter(error => error.message.includes('附点'))).toEqual([]);
    expect(score!.measures[0].notes[0]).toMatchObject({ type: 'note', duration: { base: 4, dots: 2 }, dot: true });
    expect(score!.measures[0].notes[0].type === 'note' && durationInBeats(score!.measures[0].notes[0] as Note)).toBeCloseTo(1.75);
    const sixteenth = score!.measures[1].notes[0] as Note;
    expect(sixteenth.duration).toEqual({ base: 16, dots: 2 });
    expect(durationInBeats(sixteenth)).toBeCloseTo(0.4375);
    const rest = score!.measures[2].notes[0] as Rest;
    expect(rest.duration).toEqual({ base: 4, dots: 2 });
    expect(durationInBeats(rest)).toBeCloseTo(1.75);
  });

  it('减时线后的双附点与单附点均可解析和播放时值一致', () => {
    const score = scoreOf('2//.. 3//.. 4//.. 5//.. 6//.. 7//.. 1//.. 2// 3// 4// |').score!;
    expect(score.measures[0].notes[7]).toMatchObject({ type: 'note', duration: { base: 16, dots: 0 } });
    const fromDotted = parse('拍号: 4/4\n1/.. 2 3 4 |');
    expect(fromDotted.score?.measures[0].notes[0]).toMatchObject({ type: 'note', duration: { base: 8, dots: 2 } });
    expect(durationInBeats(fromDotted.score!.measures[0].notes[0])).toBeCloseTo(0.875);
    const third = parse('拍号: 4/4\n1... 2 3 4 |');
    expect(third.errors.some(error => error.message.includes('两个附点'))).toBe(true);
  });

  it('回写源码并移调后保留两个附点，可再次解析', () => {
    const score = scoreOf('1.. 2 3 4// |').score!;
    expect(scoreToSource(score)).toContain('1.. 2 3 4// |');
    const shifted = transposeScore(score, 2);
    const text = scoreToSource(shifted);
    expect(text).toContain('1.. 2 3 4// |');
    expect(parse(text).errors).toEqual([]);
  });

  it('布局为第二个附点留出额外宽度', () => {
    const one = parse('拍号: 4/4\n1. 2 3 4/ |').score!;
    const two = parse('拍号: 4/4\n1.. 2 3 4// |').score!;
    const widthOf = (source: typeof one) => {
      const note = source.measures[0].notes[0];
      const box = calculateNoteBoundingBox(note, 18, 100, 100).horizontal;
      return box.right - box.left;
    };
    expect(widthOf(two)).toBeGreaterThan(widthOf(one));
    expect(createLayout(two).allNotes).toHaveLength(4);
    expect(createLayout(two, { layoutMode: 'time' }).allNotes).toHaveLength(4);
  });
});
