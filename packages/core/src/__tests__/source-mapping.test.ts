import { describe, expect, it } from 'vitest';
import { parse } from '../parser/parser.js';
import { getScoreVoices } from '../music.js';

describe('音符源码映射', () => {
  it('包含修饰符、倚音、休止、延长及线后换气，排除相邻音符', () => {
    const source = "Q ^#4// 3,/5,/ ~.6' 0/. - |v\nQ 1 2 3 4 ||";
    const notes = parse(source).score!.measures.flatMap(measure => measure.notes);
    expect(notes.map(note => source.slice(note.sourceRange!.from, note.sourceRange!.to)))
      .toEqual(['^#4//', '3,/', '5,/', "~.6'", '0/.', '-', 'v', '1', '2', '3', '4']);
  });

  it('双声部与 Unicode 标题保持原文 UTF-16 位置', () => {
    const source = "---\r\n标题：春🌸\r\n---\r\nQ[upper] 3/5/ 7/1'/ 1' - ||\r\nQ[lower] 1 0 0 1 ||";
    const score = parse(source).score!;
    const voices = getScoreVoices(score);
    expect(voices.map(voice => voice.measures.flatMap(measure => measure.notes)
      .map(note => source.slice(note.sourceRange!.from, note.sourceRange!.to))))
      .toEqual([['3/', '5/', '7/', "1'/", "1'", '-'], ['1', '0', '0', '1']]);
    expect(voices[1].measures[0].notes[0].sourceRange!.from).toBe(source.indexOf('1 0 0 1'));
  });
});
