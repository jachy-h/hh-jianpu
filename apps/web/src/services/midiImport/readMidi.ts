export interface MidiNote {
  readonly start: number;
  readonly end: number;
  readonly pitch: number;
  readonly voice: number;
}

export interface MidiFile {
  readonly ticksPerQuarter: number;
  readonly notes: MidiNote[];
  readonly tempos: { tick: number; bpm: number }[];
  readonly meters: { tick: number; beats: number; beatValue: number }[];
  title?: string;
}

class MidiReader {
  private offset = 0;
  private readonly view: DataView;

  constructor(private readonly bytes: Uint8Array) {
    this.view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  }

  get remaining() { return this.bytes.length - this.offset; }

  take(length: number): Uint8Array {
    if (length > this.remaining) throw new Error('MIDI 文件数据不完整。');
    const start = this.offset;
    this.offset += length;
    return this.bytes.subarray(start, this.offset);
  }

  byte() { return this.take(1)[0]; }

  dataByte() {
    const value = this.byte();
    if (value >= 128) throw new Error('MIDI 事件数据无效。');
    return value;
  }

  uint16() {
    const offset = this.offset;
    this.take(2);
    return this.view.getUint16(offset);
  }

  uint32() {
    const offset = this.offset;
    this.take(4);
    return this.view.getUint32(offset);
  }

  variableLength() {
    let value = 0;
    for (let index = 0; index < 4; index++) {
      const byte = this.byte();
      value = value * 128 + (byte & 127);
      if (byte < 128) return value;
    }
    throw new Error('MIDI 事件的长度或时间数据无效。');
  }

  chunk(id: string) {
    if (String.fromCharCode(...this.take(4)) !== id) throw new Error('请选择有效的标准 MIDI 文件。');
    return new MidiReader(this.take(this.uint32()));
  }
}

function readTrack(reader: MidiReader, file: MidiFile, track: number) {
  const held = new Map<number, { ticks: number[]; next: number }>();
  let tick = 0;
  let runningStatus = 0;

  while (reader.remaining) {
    tick += reader.variableLength();
    const first = reader.byte();
    if (first === 0xff) {
      const type = reader.byte();
      const data = reader.take(reader.variableLength());
      if (type === 0x2f) break;
      if (type === 0x03 && track === 0 && !file.title) file.title = new TextDecoder().decode(data);
      if (type === 0x51 && data.length === 3) {
        const micros = data[0] * 65536 + data[1] * 256 + data[2];
        if (micros) file.tempos.push({ tick, bpm: Math.round(60_000_000 / micros) });
      }
      if (type === 0x58 && data.length === 4) {
        file.meters.push({ tick, beats: data[0], beatValue: 2 ** data[1] });
      }
      continue;
    }
    if (first === 0xf0 || first === 0xf7) {
      reader.take(reader.variableLength());
      runningStatus = 0;
      continue;
    }

    if (first >= 128) runningStatus = first;
    if (runningStatus < 0x80 || runningStatus >= 0xf0) throw new Error('MIDI 通道事件无效。');
    const command = runningStatus >> 4;
    const channel = runningStatus & 15;
    const pitch = first < 128 ? first : reader.dataByte();
    if (command === 0xc || command === 0xd) continue;
    const velocity = reader.dataByte();
    if (channel === 9 || (command !== 8 && command !== 9)) continue;

    const key = channel * 128 + pitch;
    const starts = held.get(key);
    if (command === 9 && velocity > 0) {
      if (starts) starts.ticks.push(tick);
      else held.set(key, { ticks: [tick], next: 0 });
      continue;
    }
    const start = starts?.ticks[starts.next++];
    if (starts && starts.next === starts.ticks.length) held.delete(key);
    if (start !== undefined && tick > start) file.notes.push({ start, end: tick, pitch, voice: track * 16 + channel });
  }
}

export function readMidi(buffer: ArrayBuffer): MidiFile {
  const reader = new MidiReader(new Uint8Array(buffer));
  const header = reader.chunk('MThd');
  const format = header.uint16();
  const tracks = header.uint16();
  const ticksPerQuarter = header.uint16();
  if (format > 1) throw new Error('请使用 MIDI 0 或 1 格式导出后再导入。');
  if (!ticksPerQuarter || ticksPerQuarter >= 0x8000) throw new Error('请将 MIDI 文件以基于拍点的时间格式导出后再导入。');
  if (!tracks || (format === 0 && tracks !== 1)) throw new Error('MIDI 文件的音轨信息无效。');

  const file: MidiFile = { ticksPerQuarter, notes: [], tempos: [], meters: [] };
  for (let track = 0; track < tracks; track++) readTrack(reader.chunk('MTrk'), file, track);
  return file;
}
