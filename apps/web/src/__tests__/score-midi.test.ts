import { describe, expect, it } from 'vitest';
import { parse } from '@hh-jianpu/core';
import { encodeScoreMidi } from '../services/scoreMidi';

function scoreFrom(source: string) {
  const { score, errors } = parse(source);
  expect(errors).toEqual([]);
  if (!score) throw new Error('测试谱文解析失败');
  return score;
}

function readTracks(midi: Uint8Array) {
  const data = new DataView(midi.buffer, midi.byteOffset, midi.byteLength);
  const count = data.getUint16(10);
  const tracks: number[][] = [];
  let offset = 14;
  for (let i = 0; i < count; i++) {
    expect(Array.from(midi.subarray(offset, offset + 4))).toEqual([0x4d, 0x54, 0x72, 0x6b]);
    const size = data.getUint32(offset + 4);
    tracks.push(Array.from(midi.subarray(offset + 8, offset + 8 + size)));
    offset += 8 + size;
  }
  expect(offset).toBe(midi.length);
  return tracks;
}

describe('曲谱 MIDI 导出', () => {
  it('写入标准 MIDI 文件、速度、拍号、调号对应的音高和延音时值', () => {
    const midi = encodeScoreMidi(scoreFrom('---\n调号：D\n拍号：4/4\n---\n1 - 0 0 |'), 120);
    expect(Array.from(midi!.subarray(0, 14))).toEqual([
      0x4d, 0x54, 0x68, 0x64, 0, 0, 0, 6, 0, 1, 0, 2, 1, 0xe0,
    ]);
    const [conductor, melody] = readTracks(midi!);
    expect(conductor).toEqual([
      0, 0xff, 0x51, 3, 0x07, 0xa1, 0x20,
      0, 0xff, 0x58, 4, 4, 2, 24, 8,
      0, 0xff, 0x59, 2, 2, 0,
      0x8f, 0, 0xff, 0x2f, 0,
    ]);
    expect(melody).toEqual([
      0, 0x90, 62, 90,
      0x87, 0x40, 0x80, 62, 0,
      0x87, 0x40, 0xff, 0x2f, 0,
    ]);
  });

  it('展开谱面反复并把两个记谱声部写入各自的音轨', () => {
    const score = scoreFrom('Q[upper] ||: 1 - - - :||\nQ[lower] ||: 5 - - - :||');
    const [, upper, lower] = readTracks(encodeScoreMidi(score, 120)!);

    expect(upper).toEqual([
      0, 0x90, 60, 90, 0x8f, 0, 0x80, 60, 0,
      0, 0x90, 60, 90, 0x8f, 0, 0x80, 60, 0,
      0, 0xff, 0x2f, 0,
    ]);
    expect(lower).toEqual([
      0, 0x91, 67, 90, 0x8f, 0, 0x81, 67, 0,
      0, 0x91, 67, 90, 0x8f, 0, 0x81, 67, 0,
      0, 0xff, 0x2f, 0,
    ]);
  });

  it('全是休止符时不生成空文件', () => {
    expect(encodeScoreMidi(scoreFrom('0 0 0 0 |'), 120)).toBeNull();
  });
});
