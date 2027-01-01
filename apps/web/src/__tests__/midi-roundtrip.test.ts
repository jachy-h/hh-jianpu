import { parse, scheduleNotes } from '@hh-jianpu/core';
import { describe, expect, it } from 'vitest';
import { encodeScoreMidi } from '../services/scoreMidi';
import { convertMidiToScore } from '../services/midiImport';
import { readMidi } from '../services/midiImport/readMidi';

function sourceOf(body: string, key = 'C'): string {
  return ['---', `调号：${key}`, '拍号：4/4', '速度：69', `标题：MIDI 往返 ${key}`, '---', body].join('\n');
}
function parseClean(source: string) {
  const result = parse(source);
  expect(result.errors).toEqual([]);
  if (!result.score) throw new Error('测试简谱未能解析');
  return result.score;
}
function encodeAndImport(source: string) {
  const score = parseClean(source);
  const midi = encodeScoreMidi(score, score.metadata.tempo, { source });
  if (!midi) throw new Error('测试 MIDI 没有可导出的音符');
  const midiFile = readMidi(midi.buffer);
  const result = convertMidiToScore(midi.buffer, 'roundtrip.mid');
  expect(result.keySelectionRequired).toBe(false);
  if (result.keySelectionRequired) throw new Error('自导文件应带调号');
  return { midiFile, result };
}
function pitches(score: ReturnType<typeof parseClean>): number[] {
  return scheduleNotes(score).filter(event => event.frequency !== null)
    .map(event => Math.round(69 + 12 * Math.log2(event.frequency! / 440)));
}
function actualNotes(score: ReturnType<typeof parseClean>) {
  return (score.secondaryVoice?.measures ?? []).flatMap(measure => measure.notes).flatMap(note => {
    if (note.type === 'note') return [{ type: note.type, pitch: note.pitch, octave: note.octave, accidental: note.accidental ?? null, duration: note.duration, dot: note.dot }];
    if (note.type === 'rest') return [{ type: note.type, duration: note.duration }];
    return [{ type: note.type.match(/./g)!.join('') }];
  });
}

describe('MIDI 记谱往返', () => {
  it('A 调导出写标准大调调号，导回恢复原调、原音级、附点与圆滑线', () => {
    const source = sourceOf([
      'Q 4//.. 3//.. (#4 4) 5 0/// |',
      'Q 2./ 1/ 2// 3 4 5/ |',
    ].join('\n'), 'A');
    const { midiFile, result } = encodeAndImport(source);
    expect(midiFile.keys.resolve().key).toBe('A');
    expect(midiFile.keys.resolve().warnings).toEqual([]);
    expect(midiFile.keys.signatures).toEqual([{ track: 0, tick: 0, sf: 3, mode: 0 }]);
    expect(result.title).toBe('MIDI 往返 A');
    expect(result.source).toBe(source);
    expect(result.score.metadata).toMatchObject({ key: 'A', tempo: 69, timeSignature: { beats: 4, beatValue: 4 } });
    const notes = result.score.measures.flatMap(measure => measure.notes).filter(note => note.type === 'note');
    expect(notes.slice(0, 4)).toMatchObject([
      { pitch: 4, duration: { base: 16, dots: 2 }, dot: true },
      { pitch: 3, duration: { base: 16, dots: 2 }, dot: true },
      { pitch: 4, accidental: 'sharp' },
      { pitch: 4 },
    ]);
    expect(notes[0].accidental).toBeUndefined();
    expect(notes[1].accidental).toBeUndefined();
    expect(notes[3].accidental).toBeUndefined();
    expect(notes[2].slurGroup).toBeDefined();
    expect(notes[2].slurGroup).toBe(notes[3].slurGroup);
    expect(pitches(result.score)).toEqual(pitches(parseClean(source)));
    expect(actualNotes(result.score)).toEqual(actualNotes(parseClean(source)));
  });

  it('双附点四分、十六分与休止在导回后仍是原记谱，播放时机不变', () => {
    const source = sourceOf('Q 1.. 2 4//.. 5//.. 6//. | 4 - - - |');
    const { result } = encodeAndImport(source);
    expect(result.source).toBe(source);
    expect(result.score.measures[0].notes.slice(0, 3)).toMatchObject([
      { type: 'note', duration: { base: 4, dots: 2 }, dot: true },
      { type: 'note', duration: { base: 4, dots: 0 }, dot: false },
      { type: 'note', duration: { base: 16, dots: 2 }, dot: true },
    ]);
    expect(result.score.measures[1].notes[0]).toMatchObject({ type: 'note', pitch: 4 });
    const original = parseClean(source);
    const time = (s: ReturnType<typeof parseClean>) => scheduleNotes(s).filter(event => event.frequency !== null)
      .map(event => [Math.round(event.startBeat * 1000), Math.round(event.durationBeats * 1000)]);
    // 普通 MIDI 音源对短音有固定停止余量；源谱恢复的起点应与源谱一致。
    expect(time(result.score).map(([start]) => start)).toEqual(time(original).map(([start]) => start));
  });

  it('双声部、呼吸、休止和小节线不丢，两个声部的音符在导回后可读', () => {
    const source = [
      '---', '调号：A', '拍号：4/4', '速度：69', '---',
      'Q[upper] (3 1 2 5) | 6 v 0 0 1 |',
      'Q[lower] (5, 5,) 5, 5, | 5, - - - |',
    ].join('\n');
    const { midiFile, result } = encodeAndImport(source);
    expect(midiFile.keys.resolve().key).toBe('A');
    expect(result.source).toBe(source);
    expect(result.score.secondaryVoice?.measures).toHaveLength(2);
    expect(actualNotes(result.score)).toEqual(actualNotes(parseClean(source)));
    expect(pitches(result.score)).toEqual(pitches(parseClean(source)));
  });

  it('导出的标准调号与源音符一致；不传源文本不伪造还原记录', () => {
    const score = parseClean(sourceOf('Q 1.. 2 3 4// |', 'A'));
    const midi = encodeScoreMidi(score, 120, { key: 'A' })!;
    const file = readMidi(midi.buffer);
    expect(file.keys.resolve().key).toBe('A');
    expect(file.keys.signatures).toEqual([{ track: 0, tick: 0, sf: 3, mode: 0 }]);
    expect(file.phrase).toBeUndefined();
    expect(file.extensions).toEqual([]);
    expect(file.notes.map(note => note.pitch).slice(0, 3)).toEqual([69, 71, 73]);
  });

  it('随文件手选调号重新解释音级但不改绝对音高；没有记录时不谎称恢复原谱', () => {
    const score = parseClean(sourceOf('Q 1.. 2 3 4// |', 'D'));
    const buffer = encodeScoreMidi(score, 120)!.buffer;
    const asD = convertMidiToScore(buffer, 'no-source.mid');
    const asA = convertMidiToScore(buffer, 'no-source.mid', { key: 'A' });
    expect(asD.keySelectionRequired).toBe(false);
    if (asD.keySelectionRequired || asA.keySelectionRequired) return;
    expect(asD.score.metadata.key).toBe('D');
    expect(asA.score.metadata.key).toBe('A');
    expect(pitches(asA.score)).toEqual(pitches(asD.score));
    expect(asA.warnings.some(warning => warning.includes('所选调号'))).toBe(true);
    expect(asA.source).toContain('调号：A');
  });

  it('回写保留原扩展字节；损坏的还原记录退回按 MIDI 当前内容导入', () => {
    const u32 = (value: number) => [value >>> 24, (value >>> 16) & 255, (value >>> 8) & 255, value & 255];
    const prefix = Array.from(new TextEncoder().encode('hh-jianpu-midi-1\0'));
    const payload = Array.from(new TextEncoder().encode('{broken'));
    const bytes = [...prefix, ...payload];
    const metaPayload = [0xff, 0x01, ...((value: number) => { const out = [value & 0x7f]; for (let rest = value >>> 7; rest; rest >>>= 7) out.unshift((rest & 0x7f) | 0x80); return out; })(bytes.length), ...bytes];
    const track = [
      0, 0xff, 0x51, 3, 0x07, 0xa1, 0x20,
      0, 0xff, 0x58, 4, 4, 2, 24, 8,
      0, 0xff, 0x59, 2, 2, 0,
      0, ...metaPayload,
      0, 0x90, 62, 80, 0x83, 0x60, 0x80, 62, 0,
      0, 0xff, 0x2f, 0,
    ];
    const buffer = Uint8Array.from([0x4d, 0x54, 0x68, 0x64, ...u32(6), 0, 0, 0, 1, 1, 0xe0,
      0x4d, 0x54, 0x72, 0x6b, ...u32(track.length), ...track]).buffer;
    const result = convertMidiToScore(buffer, 'broken-record.mid');
    expect(result.keySelectionRequired).toBe(false);
    if (result.keySelectionRequired) return;
    expect(result.score.metadata.key).toBe('D');
    expect(result.warnings.some(warning => warning.includes('还原记录'))).toBe(true);
    expect(result.source).toContain('调号：D');
    expect(result.source).not.toContain('{broken');
    // 原始文件名仍作为标题回退，不让损坏的正文混入谱面。
    expect(result.title).toBe('broken-record');
    const reencoded = encodeScoreMidi(result.score, 120)!;
    const file = readMidi(reencoded.buffer);
    expect(file.keys.resolve().key).toBe('D');
    // 标准导出会为无连线短音预留停顿，重读时以实际 MIDI 音长为准。
    expect(file.notes[0]).toMatchObject({ pitch: 62, start: 0 });
    expect(file.notes[0].end).toBeGreaterThan(0);
  });
});
