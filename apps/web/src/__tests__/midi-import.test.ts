import { parse, scheduleNotes } from '@hh-jianpu/core';
import { describe, expect, it } from 'vitest';
import { convertMidiToScore, isMidiScoreFile } from '../services/midiImport';
import { encodeScoreMidi } from '../services/scoreMidi';

function trackFile(format: number, ...tracks: number[][]) {
  const header = [0x4d, 0x54, 0x68, 0x64, 0, 0, 0, 6, 0, format, 0, tracks.length, 1, 0xe0];
  return Uint8Array.from(header.concat(...tracks.map(events =>
    [0x4d, 0x54, 0x72, 0x6b, 0, 0, 0, events.length + 4, ...events, 0, 0xff, 0x2f, 0],
  ))).buffer;
}

function parseImported(data: ArrayBuffer, filename = '导入测试.MIDI') {
  let imported = convertMidiToScore(data, filename);
  // 未携带 MIDI 调号的文件现在先要求选调；旧用例模拟用户选 C。
  if (imported.keySelectionRequired) imported = convertMidiToScore(data, filename, { key: 'C' });
  if (imported.keySelectionRequired) throw new Error('选调后仍要求选择调号');
  const { score, errors } = parse(imported.source);
  expect(errors).toEqual([]);
  if (!score) throw new Error('导入后的谱文解析失败');
  return { ...imported, score, notes: scheduleNotes(score).filter(note => note.frequency !== null) };
}

describe('MIDI 曲谱导入', () => {
  it('识别扩展名并将格式 0 的运行状态与零力度音符转换为曲谱', () => {
    expect(['song.MID', 'song.midi', 'song.midi.json'].map(isMidiScoreFile)).toEqual([true, true, false]);
    const { title, notes } = parseImported(trackFile(0, [
      0, 0x90, 60, 80,
      0x83, 0x60, 60, 0,
      0, 62, 80,
      0x83, 0x60, 62, 0,
    ]));
    expect(title).toBe('导入测试');
    expect(notes.map(note => [note.startBeat, note.durationBeats])).toEqual([[0, 1], [1, 1]]);
  });

  it('可重新导入导出的双声部 MIDI，并保持速度、拍号及长音', () => {
    const { score } = parse([
      '---', '拍号：3/4', '---',
      'Q[upper] (1 - - | 1) 2 3 | @4/4@ 4 - - - |',
      'Q[lower] 6, - - | 5, - - | @4/4@ 4, - - - |',
    ].join('\n'));
    const midi = encodeScoreMidi(score!, 100)!;
    const imported = parseImported(midi.buffer);
    expect(imported.score.metadata.tempo).toBe(100);
    expect(imported.score.metadata.timeSignature).toEqual({ beats: 3, beatValue: 4 });
    expect(imported.score.measures[2].timeSignatureChange).toEqual({ beats: 4, beatValue: 4 });
    expect(imported.notes.filter(note => note.voiceId === 'upper')[0].durationBeats).toBe(4);
    expect(imported.notes.filter(note => note.voiceId === 'lower')).toHaveLength(3);
  });

  it('将三音和弦简化为可播放的双声部，并保留导入提示', () => {
    const { notes, warnings } = parseImported(trackFile(0, [
      0, 0x90, 60, 80, 0, 64, 80, 0, 67, 80,
      0x83, 0x60, 60, 0, 0, 64, 0, 0, 67, 0,
    ]));
    expect(notes).toHaveLength(2);
    expect(warnings).toEqual(['已省略超出双声部容量的 1 个音符']);
  });

  it('拒绝截断的数据和纯打击乐文件', () => {
    const drums = trackFile(0, [0, 0x99, 36, 80, 0x83, 0x60, 36, 0]);
    expect(() => convertMidiToScore(drums, 'drums.mid')).toThrow('没有可导入的旋律音符');
    expect(() => convertMidiToScore(drums.slice(0, -1), 'broken.mid')).toThrow('数据不完整');
  });

  it('相邻的同音 MIDI 音符各自起音', () => {
    const { notes } = parseImported(trackFile(0, [
      0, 0x90, 60, 80, 0x83, 0x60, 60, 0,
      0, 60, 80, 0x83, 0x60, 60, 0,
    ]));
    expect(notes).toHaveLength(2);
  });
});
