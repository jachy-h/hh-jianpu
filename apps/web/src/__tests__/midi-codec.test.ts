import { describe, expect, it } from 'vitest';
import { parse } from '@hh-jianpu/core';
import { readMidi, remapMidiKey } from '../services/midiImport/readMidi';
import {
  decodeMidiRoundtripRecord, encodeMidiFile, encodeMidiRoundtripRecord, encodeScoreMidi, selectMidiKey,
} from '../services/scoreMidi';

function vlq(value: number): number[] {
  const result = [value & 0x7f];
  for (let rest = value >>> 7; rest; rest >>>= 7) result.unshift((rest & 0x7f) | 0x80);
  return result;
}

function u32(value: number): number[] {
  return [value >>> 24, (value >>> 16) & 255, (value >>> 8) & 255, value & 255];
}

function midi(format: number, ...tracks: number[][]): ArrayBuffer {
  const chunks = tracks.flatMap(events => [0x4d, 0x54, 0x72, 0x6b, ...u32(events.length), ...events]);
  return Uint8Array.from([0x4d, 0x54, 0x68, 0x64, ...u32(6), 0, format, 0, tracks.length, 1, 0xe0, ...chunks]).buffer;
}

function text(type: number, content: readonly number[] = []): number[] {
  return [0xff, type, ...vlq(content.length), ...content];
}

function phrase(content: string): number[] {
  return [0, ...text(1, [...new TextEncoder().encode('hh-jianpu-midi-1\0'), ...Array.from(new TextEncoder().encode(content))])];
}

function noteOn(pitch = 62, channel = 0, delay = 0): number[] { return [...vlq(delay), 0x90 | channel, pitch, 80]; }
function noteOff(pitch = 62, channel = 0, delay = 480): number[] { return [...vlq(delay), 0x80 | channel, pitch, 0]; }
function end(): number[] { return [0, ...text(0x2f)]; }

describe('MIDI 调号与扩展码流', () => {
  it('标准调号保留两个原始字节，并以实际音高索引拼写表', () => {
    const file = readMidi(midi(0, [0, ...text(0x59, [0xfb, 1]), ...noteOn(), ...noteOff(), ...end()]));
    const key = file.keys.resolve();
    expect(key.key).toBe('Db');
    expect(key.warnings).toEqual([]);
    expect(key.notation).toHaveLength(128);
    expect(key.notation[62]).toMatchObject({ key: 'Db', keyIndex: 2, accidental: 'flat' });
    expect(file.notes[0]).toMatchObject({ pitch: 62, start: 0, end: 480, keySlot: 0 });
    expect(key.signatures).toEqual([{ sf: -5, mode: 1, track: 0, tick: 0 }]);
    const exported = parse('---\n调号：C\n---\n3 |').score!;
    const data = encodeScoreMidi(exported, 120)!;
    const c = readMidi(data.buffer).keys.resolve();
    expect(c.key).toBe('C');
    expect(c.signatures[0]).toMatchObject({ sf: 0, mode: 0 });
  });

  it('缺失、非标准模式、不同轨声明和超限调号均拒绝确定调性', () => {
    const missing = readMidi(midi(0, [...noteOn(), ...noteOff(), ...end()])).keys.resolve();
    expect(missing.warnings).toContain('MIDI 有音符未声明调号，未猜测调性；请手动选择调号。');
    const mode = readMidi(midi(0, [0, ...text(0x59, [3, 7]), ...noteOn(), ...noteOff(), ...end()]));
    expect(mode.keys.resolve().warnings).toContain('MIDI 包含非标准调号模式，未能确定调性；请手动选择调号。');
    expect(mode.keys.resolve().signatures[0].mode).toBe(7);
    const conflict = readMidi(midi(1, [0, ...text(0x59, [2, 0]), ...end()], [0, ...text(0x59, [3, 0]), ...noteOn(), ...noteOff(), ...end()]));
    expect(conflict.keys.resolve().warnings).toContain('MIDI 中多个时刻或声部声明了不同调号，无法统一读取；请手动选择调号。');
    const oversize = readMidi(midi(0, [0, ...text(0x59, [127, 0]), ...noteOn(), ...noteOff(), ...end()]));
    expect(oversize.keys.resolve().warnings).not.toEqual([]);
  });

  it('手选调号保留原 notes 记录、拍点、音轨通道和未知扩展字节', () => {
    const raw = [0, ...text(0x59, [2, 0]), ...phrase('{"unrecognized":"原始"}'), ...noteOn(62), ...noteOff(62), ...end()];
    const original = readMidi(midi(0, raw));
    const target = selectMidiKey(midi(0, raw), 'A', pitch => pitch);
    const mapped = readMidi(target);
    expect(mapped.keys.resolve().warnings).toEqual([]);
    expect(mapped.keys.resolve().key).toBe('A');
    expect(mapped.keys.signatures.filter(key => key.sf === 3)).toHaveLength(1);
    expect(mapped.keys.noteKeySlots).toHaveLength(1);
    expect(mapped.notes).toEqual(original.notes);
    expect(mapped.extensions).toEqual([]);
    expect(original.extensions.map(extension => extension.phrase?.payload)).toEqual(['{"unrecognized":"原始"}']);
    const direct = remapMidiKey(original, 'C', pitch => pitch + 12);
    expect(direct.notes[0].pitch).toBe(74);
    expect(encodeMidiFile(direct)).toBeInstanceOf(Uint8Array);
  });

  it('原样源扩展 JSON 中文字与表情在包内和回写后均不被重塑', () => {
    const record = JSON.stringify({ version: 1, source: '调号：F\n1 3 5 🎵', harmony: { unknown: [2, 3] }, phraseFaithful: { triples: [1, 2] } });
    const data = midi(0, [...phrase(record), ...noteOn(), ...noteOff(), ...end()]);
    const parsed = readMidi(data);
    expect(parsed.phrase?.payload).toBe(record);
    expect(decodeMidiRoundtripRecord(parsed.phrase!.payload)).toEqual(JSON.parse(record));
    const returned = encodeMidiFile(parsed);
    const reparsed = readMidi(returned.buffer);
    expect(reparsed.phrase?.payload).toBe(record);
    expect(Array.from(reparsed.extensions[0].raw)).toEqual(Array.from(parsed.extensions[0].raw));
  });

  it('非指定 FF01 正文不会成为歌词、速度、调号或短语', () => {
    const ordinary = [0, ...text(3, Array.from(new TextEncoder().encode('标题'))), 0, ...text(1, Array.from(new TextEncoder().encode('hh-jianpu-midi-1-not'))), ...noteOn(), ...noteOff(), ...end()];
    const parsed = readMidi(midi(0, ordinary));
    expect(parsed.title).toBe('标题');
    expect(parsed.extensions).toEqual([]);
    expect(parsed.phrase).toBeUndefined();
    expect(parsed.notes).toHaveLength(1);
  });

  it('破坏 UTF8 扩展不作为短语；可保留原始正文字节与告警', () => {
    const prefix = Array.from(new TextEncoder().encode('hh-jianpu-midi-1\0'));
    const file = readMidi(midi(0, [0, ...text(1, [...prefix, 0xff]), ...noteOn(), ...noteOff(), ...end()]));
    expect(file.phrase).toBeUndefined();
    expect(file.extensions[0].hint?.warning).toBeDefined();
    expect(Array.from(file.extensions[0].raw)).toEqual([...prefix, 0xff]);
  });

  it('JSON 只接受可达、互斥、字段类型正确的记录', () => {
    const input = { version: 1 as const, source: '1', harmony: { notes: [1, 'a'], unknown: true } };
    const payload = encodeMidiRoundtripRecord(input);
    expect(decodeMidiRoundtripRecord(payload)).toEqual(input);
    expect(decodeMidiRoundtripRecord(JSON.stringify({ version: 1, source: '1', sourceStrings: ['1'] }))).toBeUndefined();
    expect(decodeMidiRoundtripRecord(JSON.stringify({ version: 1, source: '1', harmony: [] }))).toBeUndefined();
    expect(decodeMidiRoundtripRecord(JSON.stringify({ version: 1, source: '1', key: 'H' }))).toBeUndefined();
    expect(decodeMidiRoundtripRecord(JSON.stringify({ version: 1 }))).toBeUndefined();
    expect(() => encodeMidiRoundtripRecord({ version: 1, source: '\ud800' })).toThrow('Unicode');
    expect(() => encodeMidiRoundtripRecord({ version: 1, source: '1', harmony: { beat: Number.NaN } })).toBeDefined();
    expect(() => encodeMidiRoundtripRecord({ version: 1, source: '1', harmony: { beat: Infinity } })).toThrow('Unicode');
  });

  it('调号导出和扩展都写入标准 MIDI，扩展受VLQ长度保护', () => {
    const score = parse('---\n调号：D\n---\n1 2 3 4 |').score!;
    const options = { source: '调号：D\n1 2 3 4 |', harmony: { version: 42 }, phraseFaithful: { keep: true } };
    const data = encodeScoreMidi(score, 120, options)!;
    const parsed = readMidi(data.buffer);
    expect(parsed.keys.signatures).toEqual([{ sf: 2, mode: 0, track: 0, tick: 0 }]);
    expect(parsed.keys.resolve().warnings).toEqual([]);
    expect(parsed.extensions[0].tick).toBe(0);
    expect(parsed.extensions[0].track).toBe(0);
    expect(decodeMidiRoundtripRecord(parsed.phrase!.payload)).toMatchObject({ ...options, key: 'D' });
    expect(parsed.notes.map(note => note.pitch)).toEqual([62, 64, 66, 67]);
    expect(Array.from(data.subarray(-3))).toEqual([0xff, 0x2f, 0]);
    const marker = Array.from(new TextEncoder().encode('hh-jianpu-midi-1\0'));
    const at = data.findIndex((_, index) => marker.every((byte, i) => data[index + i] === byte));
    expect(at).toBeGreaterThan(0);
    expect(data[at - 2]! & 0x7f).toBe(0x01);
    expect(data[at - 4]!).toBeGreaterThanOrEqual(0x80);
    expect(Array.from(data.subarray(at - 5, at - 3))).toEqual([0, 0xff]);
  });

  it('导出的绝对音高可重读，双声部保留拍面原调与轨道通道；无源扩展不伪造记录', () => {
    const score = parse('Q[upper] 1 2 3 4 |\nQ[lower] 5, - - - |').score!;
    const data = encodeScoreMidi(score, 120)!;
    const parsed = readMidi(data.buffer);
    expect(parsed.notes.filter(note => note.voice === 33).map(note => note.pitch)).toEqual([55]);
    expect(parsed.notes.filter(note => note.voice === 16).map(note => note.pitch)).toEqual([60, 62, 64, 65]);
    expect(parsed.keys.resolve().warnings).toEqual([]);
    expect(parsed.keys.resolve().key).toBe('C');
    expect(parsed.extensions).toEqual([]);
    expect(parsed.phrase).toBeUndefined();
  });
});
