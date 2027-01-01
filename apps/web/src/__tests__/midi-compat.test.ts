import { durationInBeats, parse, scheduleNotes } from '@hh-jianpu/core';
import { describe, expect, it } from 'vitest';
import { convertMidiToScore } from '../services/midiImport';

function standardMidi(track: readonly number[], key?: readonly [number, number], meters: readonly number[] = []): ArrayBuffer {
  const u32 = (value: number) => [value >>> 24, (value >>> 16) & 255, (value >>> 8) & 255, value & 255];
  const conductor = [0, 0xff, 0x51, 3, 0x07, 0xa1, 0x20, ...meters, ...(key === undefined ? [] : [0, 0xff, 0x59, 2, ...key]), 0, 0xff, 0x2f, 0];
  const tracks = [conductor, [...track, 0, 0xff, 0x2f, 0]];
  return Uint8Array.from([0x4d, 0x54, 0x68, 0x64, 0, 0, 0, 6, 0, 1, 0, tracks.length, 1, 0xe0, ...tracks.flatMap(events => [0x4d, 0x54, 0x72, 0x6b, ...u32(events.length), ...events])]).buffer;
}
function noteEvents(pitch: number, start: number, end: number, channel = 0): number[] {
  // 明确固定绝对值编码，避免使用错误运行状态掩盖通道问题。
  const vlq = (delay: number) => { const bytes = [delay & 127]; for (let d = delay >>> 7; d; d >>>= 7) bytes.unshift((d & 127) | 128); return bytes; };
  if (channel === 0 && start === 0 && end === 480) return [0, 0x90, pitch, 80, 0x83, 0x60, 0x80, pitch, 0];
  return [...vlq(start), 0x90 | channel, pitch, 80, ...vlq(end - start), 0x80 | channel, pitch, 0];
}
function imported(buffer: ArrayBuffer, key?: 'C' | 'D' | 'A') {
  const result = convertMidiToScore(buffer, 'standard.mid', key ? { key } : {});
  if (result.keySelectionRequired) return result;
  expect(parse(result.source).errors).toEqual([]);
  return { ...result, pitches: scheduleNotes(result.score).filter(note => note.frequency !== null).map(note => Math.round(69 + 12 * Math.log2(note.frequency! / 440))) };
}

describe('普通 MIDI（无项目扩展）兼容', () => {
  it('缺标准调号返回显式选择，选调后保留 MIDI 实际音高', () => {
    const buffer = standardMidi([...noteEvents(69, 0, 480), ...noteEvents(73, 480, 960)]);
    const pending = convertMidiToScore(buffer, 'no-key.mid');
    expect(pending.keySelectionRequired).toBe(true);
    if (pending.keySelectionRequired) expect(pending.buffer).toBe(buffer);
    const asA = imported(buffer, 'A');
    const asC = imported(buffer, 'C');
    expect(asA.keySelectionRequired).toBe(false);
    expect(asC.keySelectionRequired).toBe(false);
    if (asA.keySelectionRequired || asC.keySelectionRequired) return;
    expect(asA.score.metadata.key).toBe('A');
    expect(asC.score.metadata.key).toBe('C');
    expect(asA.pitches).toEqual([69, 73]);
    expect(asC.pitches).toEqual([69, 73]);
    expect(asC.score.measures[0].notes[0]).toMatchObject({ pitch: 6, octave: 0 });
  });

  it('有标准调号时按调号读取，不从绝对音高猜 C 调', () => {
    const result = imported(standardMidi([...noteEvents(61, 0, 480)], [-1, 0]));
    expect(result.keySelectionRequired).toBe(false);
    if (result.keySelectionRequired) return;
    expect(result.score.metadata.key).toBe('F');
    expect(result.pitches).toEqual([61]);
    // F 大调中 6 是 D，C# 是降六度音级（♭6），绝对音高仍是 MIDI 61。
    expect(result.score.measures[0].notes[0]).toMatchObject({ pitch: 6, accidental: 'flat' });
  });

  it('尊重 3/8，普通时值正确回读而不是擅自补入四拍', () => {
    const result = imported(standardMidi([...noteEvents(62, 0, 240), ...noteEvents(64, 240, 480), ...noteEvents(65, 480, 720), ...noteEvents(67, 720, 960)], [0, 1], [0, 0xff, 0x58, 4, 3, 3, 24, 8]));
    expect(result.keySelectionRequired).toBe(false);
    if (result.keySelectionRequired) return;
    expect(result.score.metadata.timeSignature).toEqual({ beats: 3, beatValue: 8 });
    expect(result.pitches).toEqual([62, 64, 65, 67]);
    expect(result.score.measures[0].notes.every(note => note.type === 'rest' || durationInBeats(note) === 0.5)).toBe(true);
  });

  it('没有源谱扩展时复杂切分或和弦会提示近似，不假装还原', () => {
    const result = imported(standardMidi([...noteEvents(64, 0, 160), ...noteEvents(65, 160, 480), ...noteEvents(67, 480, 960)], [0, 0]));
    expect(result.keySelectionRequired).toBe(false);
    if (result.keySelectionRequired) return;
    expect(result.score.metadata.key).toBe('C');
    expect(result.warnings.some(warning => warning.includes('近似'))).toBe(true);
  });
});
