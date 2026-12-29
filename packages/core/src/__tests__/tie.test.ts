import { describe, expect, it } from 'vitest';
import { parse } from '../parser/parser.js';
import { scoreToSource, transposeScore } from '../parser/transpose.js';
import { createLayout } from '../renderer/layout.js';
import { selectMeasureSegment, scheduleNotes } from '../player/scheduler.js';
import type { Note } from '../types/index.js';

const header = `---\n拍号：4/4\n---\n`;
const notes = (source: string): Note[] =>
  parse(`${header}${source}`).score!.measures.flatMap(measure =>
    measure.notes.filter((note): note is Note => note.type === 'note'));
const tieGroups = (source: string) => notes(source).map(note => note.tieGroup ?? null);

describe('括号同音连线识别', () => {
  it('整组同音标记为同音连线并保留括号源码分组', () => {
    expect(tieGroups('Q (1 1) 2 3 |')).toEqual([1, 1, null, null]);
    expect(tieGroups('Q (1 - 1) 2 |')).toEqual([1, 1, null]);
    expect(tieGroups('Q (1 - - - | 1 - - -) |')).toEqual([1, 1]);
    expect(notes('Q (1 1) 2 3 |').slice(0, 2).map(note => note.slurGroup)).toEqual([1, 1]);
  });

  it('单个括号音延续紧邻的同音前音，可跨延长线与小节', () => {
    expect(tieGroups('Q 1 (1) 2 3 |')).toEqual([1, 1, null, null]);
    expect(tieGroups('Q 1 - (1) 2 |')).toEqual([1, 1, null]);
    expect(tieGroups('Q 1 - - - | (1) 2 3 4 |')).toEqual([1, 1, null, null, null]);
    expect(notes('Q 1 (1) 2 3 |')[1].slurGroup).toBe(1);
  });

  it('同音组前的同音前音并入同一连线组', () => {
    expect(tieGroups('Q 1 (1 1) 2 |')).toEqual([1, 1, 1, null]);
    expect(tieGroups('Q 1 (1) (1) 2 |')).toEqual([1, 1, 1, null]);
  });

  it('不同音高、休止、变音或倚音保持圆滑线', () => {
    expect(tieGroups('Q (1 2) 3 4 |')).toEqual([null, null, null, null]);
    expect(tieGroups('Q (1 1 2) 3 |')).toEqual([null, null, null, null]);
    expect(tieGroups('Q (1 0 1) 2 |')).toEqual([null, null, null]);
    expect(tieGroups('Q (1 #1) 2 3 |')).toEqual([null, null, null, null]);
    expect(tieGroups('Q (^2/ 1 1) 2 3 |')).toEqual([null, null, null, null, null]);
    expect(tieGroups('Q 1 | 0 (1) 2 3 |')).toEqual([null, null, null, null]);
  });

  it('没有同音前音的单个括号音保持现状', () => {
    expect(tieGroups('Q (1) 2 3 4 |')).toEqual([null, null, null, null]);
    expect(tieGroups('Q 1 2 (3) 4 |')).toEqual([null, null, null, null]);
  });

  it('短顿音不能与同音连线组合', () => {
    const result = parse(`${header}Q 1! (1) 2 3 |`);
    expect(result.errors.map(error => error.message)).toContain('短顿音暂不支持与同音连线组合');
  });

  it('布局保留同音连线组号并支持往返与移调', () => {
    const source = `${header}Q 1 (1) 2 3 | (1 - 1) 2 |`;
    const score = parse(source).score!;
    const layout = createLayout(score, { width: 800 });
    expect(layout.allNotes.map(position => position.tieGroup ?? null)).toEqual([1, 1, null, null, 2, null, 2, null]);

    const rewritten = scoreToSource(score);
    expect(rewritten).toContain('Q 1 (1) 2 3 |');
    expect(rewritten).toContain('(1 - 1)');
    const reparsed = parse(rewritten).score!;
    expect(reparsed.measures.flatMap(measure => measure.notes)
      .filter((note): note is Note => note.type === 'note')
      .map(note => note.tieGroup ?? null)).toEqual([1, 1, null, null, 2, 2, null]);

    const transposed = transposeScore(score, 2);
    expect(transposed.measures.flatMap(measure => measure.notes)
      .filter((note): note is Note => note.type === 'note')
      .map(note => note.tieGroup ?? null)).toEqual([1, 1, null, null, 2, 2, null]);
  });
});

describe('同音连线播放', () => {
  const schedule = (body: string) => scheduleNotes(parse(`${header}${body}`).score!);

  it('整组同音只起音一次并产生高亮延续事件', () => {
    const events = schedule('Q (1 1) 2 3 |');
    expect(events).toHaveLength(4);
    expect(events[0].durationBeats).toBe(2);
    expect(events[1].frequency).toBeNull();
    expect(events[1].continuationFrequency).toBeCloseTo(events[0].frequency!, 2);
    expect(events[2].frequency).not.toBeNull();
    expect(events[3].frequency).not.toBeNull();
  });

  it('单个括号音延续前音，含跨延长线', () => {
    const events = schedule('Q 1 - (1) 2 |');
    expect(events[0].durationBeats).toBe(3);
    expect(events[1].frequency).toBeNull();
    expect(events[2].frequency).toBeNull();
    expect(events[2].continuationFrequency).toBeCloseTo(events[0].frequency!, 2);
    expect(events[3].frequency).not.toBeNull();

    const withinGroup = schedule('Q (1 - 1) 2 |');
    expect(withinGroup[0].durationBeats).toBe(3);
    expect(withinGroup[2].frequency).toBeNull();
  });

  it('同音连线可跨小节，遇休止保持断开', () => {
    const across = schedule('Q (1 - - - | 1 - - -) |');
    expect(across[0].durationBeats).toBe(8);
    expect(across.filter(event => event.frequency !== null)).toHaveLength(1);

    const separated = schedule('Q (1 1) 2 3 |');
    expect(separated.filter(event => event.frequency !== null)).toHaveLength(3);
  });

  it('从同音连线中间起播时恢复入口发声', () => {
    const events = schedule('Q 1 - - - | (1) 2 3 4 |');
    const selected = selectMeasureSegment(events, { startMeasure: 2, endMeasure: 2 })!;
    expect(selected.events[0].frequency).toBeCloseTo(261.626, 2);
    expect(selected.events[0].durationBeats).toBe(1);
    expect(selected.events[1].frequency).toBeCloseTo(293.665, 2);
  });
});
