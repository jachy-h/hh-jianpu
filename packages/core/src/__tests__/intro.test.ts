import { describe, expect, it } from 'vitest';
import { parse } from '../parser/parser.js';
import { tokenize } from '../parser/tokenizer.js';
import { scoreToSource } from '../parser/transpose.js';
import { createLayout } from '../renderer/layout.js';
import { isLyricNote } from '../music.js';
import type { NoteElement } from '../types/index.js';

const header = `---\n拍号：4/4\n---\n`;

describe('前奏方括号', () => {
  it('把方括号识别为独立的前奏 token', () => {
    const tokens = tokenize(`${header}Q [1 2] 3 4 |`);
    expect(tokens.filter(token => token.type === 'INTRO_START')).toHaveLength(1);
    expect(tokens.filter(token => token.type === 'INTRO_END')).toHaveLength(1);
  });

  it('单个小节内的前奏共享组号，组外音符不受影响', () => {
    const { score, errors } = parse(`${header}Q [3 4] 5 6 |`);
    expect(errors).toEqual([]);
    const notes = score!.measures[0].notes.filter(note => note.type === 'note');
    expect(notes.map(note => note.introGroup)).toEqual([1, 1, undefined, undefined]);
  });

  it('前奏可以跨小节，并给每个前奏组分配独立编号', () => {
    const { score, errors } = parse(`${header}Q [1 2 3 4 | 5 6] 0 0 | [7 1' 2 3] |`);
    expect(errors).toEqual([]);
    const first = score!.measures[0].notes.filter(note => note.type === 'note');
    const second = score!.measures[1].notes.filter(note => note.type === 'note');
    const third = score!.measures[2].notes.filter(note => note.type === 'note');
    expect(first.map(note => note.introGroup)).toEqual([1, 1, 1, 1]);
    expect(second.map(note => note.introGroup)).toEqual([1, 1]);
    expect(third.map(note => note.introGroup)).toEqual([2, 2, 2, 2]);
  });

  it('前奏边界断开减时线分组', () => {
    const { score, errors } = parse(`${header}Q [1/2/3/4/]5/6/7/1'/ |`);
    expect(errors).toEqual([]);
    const beams = score!.measures[0].notes
      .filter(note => note.type === 'note')
      .map(note => (note as { beamGroup?: number }).beamGroup);
    expect(beams.slice(0, 4).every(group => group !== undefined && group === beams[0])).toBe(true);
    expect(beams.slice(4).every(group => group !== undefined && group === beams[4])).toBe(true);
    expect(beams[3]).not.toBe(beams[4]);
  });

  it('延长线和休止符也归入括号组，回写时保持原位', () => {
    const source = `${header}Q [3 - 1 - | 3 - 1 - | 5, 1 3 1 | 3 - 1 -] |`;
    const { score, errors } = parse(source);
    expect(errors).toEqual([]);
    const lastMeasure = score!.measures[3];
    expect(lastMeasure.notes.map(note => note.type)).toEqual(['note', 'tie', 'note', 'tie']);
    expect(lastMeasure.notes.every(element => element.introGroup === 1)).toBe(true);
    expect(scoreToSource(score!)).toContain('Q [3 - 1 - | 3 - 1 - | 5, 1 3 1 | 3 - 1 -] |');
  });

  it('区分括号内外的休止符并原样回写', () => {
    const outside = parse(`${header}Q 1 2 3 4 | [5 6] 0 0 |`).score!;
    expect(outside.measures[1].notes.map(element => element.introGroup ?? null)).toEqual([1, 1, null, null]);
    expect(scoreToSource(outside)).toContain('Q 1 2 3 4 | [5 6] 0 0 |');

    const inside = parse(`${header}Q 1 2 3 4 | [5 6 0 0] |`).score!;
    expect(inside.measures[1].notes.map(element => element.introGroup ?? null)).toEqual([1, 1, 1, 1]);
    expect(scoreToSource(inside)).toContain('Q 1 2 3 4 | [5 6 0 0] |');
  });

  it('前奏内可以嵌套圆滑线，两者互不影响', () => {
    const { score, errors } = parse(`${header}Q [(5 3) 2 1] |`);
    expect(errors).toEqual([]);
    const notes = score!.measures[0].notes.filter(note => note.type === 'note');
    expect(notes.map(note => note.introGroup)).toEqual([1, 1, 1, 1]);
    expect(notes.map(note => note.slurGroup)).toEqual([1, 1, undefined, undefined]);
  });

  it('报告未配对的前奏方括号', () => {
    expect(parse(`${header}Q [1 2 3 4 |`).errors.map(error => error.message))
      .toContain('前奏左方括号未闭合');
    expect(parse(`${header}Q 1 2 3 4] |`).errors.map(error => error.message))
      .toContain('前奏右方括号没有对应的左方括号');
  });
});

describe('前奏与歌词', () => {
  const source = `${header}Q [5 6 7 1'] | 1 2 3 4 |
C 春 风 吹 过
C2 明 月 照 我`;

  it('前奏音符不消费歌词，歌词从第一个非前奏音符开始', () => {
    const { score, errors } = parse(source);
    expect(errors).toEqual([]);
    expect(score!.measures[0].lyrics).toBeUndefined();
    expect(score!.measures[1].lyrics!.syllables.map(syllable => syllable.text))
      .toEqual(['春', '风', '吹', '过']);
    expect(score!.measures[1].lyricLines!.map(row => row.syllables.map(syllable => syllable.text)))
      .toEqual([['春', '风', '吹', '过'], ['明', '月', '照', '我']]);
  });

  it('布局把歌词对齐到非前奏音符', () => {
    const layout = createLayout(parse(source).score!, { width: 800 });
    const lyricNoteIndices = layout.lines[0].measures.flatMap(measure =>
      (measure.lyrics ?? []).map(lyric => lyric.noteIndex));
    // 两段歌词都从第 5 个音符（索引 4）开始，跳过前奏。
    expect(lyricNoteIndices).toEqual([4, 5, 6, 7, 4, 5, 6, 7]);
  });

  it('只有普通发声音符消费歌词', () => {
    const note: NoteElement = { type: 'note', pitch: 1, octave: 0, duration: { base: 4, dots: 0 }, dot: false };
    expect(isLyricNote(note)).toBe(true);
    expect(isLyricNote({ ...note, introGroup: 1 })).toBe(false);
    expect(isLyricNote({ ...note, isGrace: true })).toBe(false);
    expect(isLyricNote({ type: 'rest', duration: { base: 4, dots: 0 } })).toBe(false);
  });

  it('回写保留前奏方括号，并且不为前奏补歌词占位', () => {
    const { score } = parse(source);
    const rewritten = scoreToSource(score!);
    expect(rewritten).toContain("Q [5 6 7 1'] | 1 2 3 4 |");
    const lyricLine = rewritten.split('\n').find(line => line.startsWith('C '));
    expect(lyricLine).toBe('C 春 风 吹 过');

    const reparsed = parse(rewritten);
    expect(reparsed.errors).toEqual([]);
    expect(reparsed.score!.measures[1].lyrics!.syllables.map(syllable => syllable.text))
      .toEqual(['春', '风', '吹', '过']);
  });

  it('双声部各自跳过本声部的前奏', () => {
    const { score, errors } = parse(`---
拍号：4/4
---
Q[upper] [1 2 3 4] | 5 6 7 1' |
C[upper] 春 风 吹 过
Q[lower] 1 0 0 1 | 6, 0 0 2 |
C[lower] 低 音`);
    expect(errors).toEqual([]);
    const upperIntros = score!.measures.flatMap(measure =>
      measure.notes.filter(note => note.type === 'note').map(note => note.introGroup));
    const lowerIntros = score!.secondaryVoice!.measures.flatMap(measure =>
      measure.notes.filter(note => note.type === 'note').map(note => note.introGroup));
    expect(upperIntros).toEqual([1, 1, 1, 1, undefined, undefined, undefined, undefined]);
    // 下声部每小节含休止符，只有 4 个普通音符，且都不属于前奏。
    expect(lowerIntros).toEqual([undefined, undefined, undefined, undefined]);
  });
});
