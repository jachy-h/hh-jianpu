import type { KeyName } from '@hh-jianpu/core';

export interface MidiKeySignature {
  readonly sf: number;
  readonly mode: number;
  readonly track: number;
  readonly tick: number;
}

export type MidiKeyName = KeyName;

/** notation 用 MIDI 实际音高作数组下标；pitch 不改，只改变简谱拼写。 */
export interface MidiPitchKey {
  readonly pitch: number;
  readonly key: MidiKeyName;
  readonly keyIndex: number;
  readonly accidental?: 'sharp' | 'flat';
}

export interface MidiKeySlot {
  readonly track: number;
  readonly tick: number;
  readonly signature?: MidiKeySignature;
}

export interface MidiKeyResolution {
  readonly key: MidiKeyName;
  readonly notation: readonly MidiPitchKey[];
  readonly signatures: readonly MidiKeySignature[];
  readonly noteKeySlots: readonly MidiKeySlot[];
  readonly warnings: readonly string[];
}

export interface MidiImportHint {
  readonly warning: string;
  readonly conflicting?: boolean;
  readonly unassignedRead: 'note' | 'voice';
  readonly pendingStaffRestore?: boolean;
}

export interface MidiImportPhrase {
  readonly marker: 'hh-jianpu-midi-1';
  readonly payload: string;
  readonly hint?: MidiImportHint;
  readonly track?: number;
  readonly tick?: number;
}

export interface MidiMetaExtension {
  readonly track: number;
  readonly tick: number;
  readonly marker: 'hh-jianpu-midi-1';
  /** UTF-8 正文；无效编码时为空，原字节仍保存在 raw。 */
  readonly payload: string;
  /** FF01 数据，不含 FF01 和长度字节。 */
  readonly raw: Uint8Array<ArrayBuffer>;
  readonly phrase?: MidiImportPhrase;
  readonly hint?: MidiImportHint;
}

export interface MidiNote {
  readonly start: number;
  readonly end: number;
  readonly pitch: number;
  /** track * 16 + channel；轨道 1 的通道 0 为 16。 */
  readonly voice: number;
  readonly keySlot?: number;
}

export interface MidiFile {
  readonly ticksPerQuarter: number;
  readonly notes: readonly MidiNote[];
  readonly tempos: readonly { readonly tick: number; readonly bpm: number }[];
  readonly meters: readonly { readonly tick: number; readonly beats: number; readonly beatValue: number }[];
  readonly title?: string;
  readonly keys: {
    readonly signatures: readonly MidiKeySignature[];
    readonly noteKeySlots: readonly MidiKeySlot[];
    readonly resolve: (pitch?: number) => MidiKeyResolution;
  };
  readonly extensions: readonly MidiMetaExtension[];
  readonly phrase?: MidiImportPhrase;
}

const EXTENSION_PREFIX = 'hh-jianpu-midi-1\0';
const MAX_TEXT_BYTES = 7 * 1024 * 1024;
const FIFTHS_VALUES: Readonly<Record<MidiKeyName, number>> = {
  C: 0, Db: -5, D: 2, Eb: -3, E: 4, F: -1, 'F#': 6, G: 1, Ab: -4, A: 3, Bb: -2, B: 5,
  Gb: -6, 'C#': 7, 'D#': -3, 'G#': 4, 'A#': -2,
};

export const MIDI_IMPORT_HINTS = {
  missingKey: 'MIDI 有音符未声明调号，未猜测调性；请手动选择调号。',
  nonstandardKey: 'MIDI 包含非标准调号模式，未能确定调性；请手动选择调号。',
  multipleKeys: 'MIDI 中多个时刻或声部声明了不同调号，无法统一读取；请手动选择调号。',
  invalidMeter: 'MIDI 拍号含不标准或超出简谱支持范围的拍号；已保留原值，不按 4/4 换算。',
  unassignedRead: '未识别扩展已保留原始字节，未作为歌词、速度或调号使用。',
} as const;

export function hasMidiText(bytes: Uint8Array): boolean {
  if (bytes.length > MAX_TEXT_BYTES) return false;
  try { new TextDecoder('utf-8', { fatal: true }).decode(bytes); return true; }
  catch { return false; }
}

export function printableMidiTitle(bytes: Uint8Array): string | undefined {
  if (!hasMidiText(bytes)) return undefined;
  // eslint-disable-next-line no-control-regex
  return new TextDecoder('utf-8', { fatal: true }).decode(bytes).replace(/[\u0000-\u001f\u007f]/g, ' ').trim() || undefined;
}

const KEY_PITCH_CLASS: Readonly<Record<MidiKeyName, number>> = {
  C: 0, 'C#': 1, Db: 1, D: 2, 'D#': 3, Eb: 3, E: 4, F: 5, 'F#': 6, Gb: 6, G: 7, 'G#': 8, Ab: 8, A: 9, 'A#': 10, Bb: 10, B: 11,
};
const DIATONIC = [0, 2, 4, 5, 7, 9, 11] as const;
const FLAT_KEYS: ReadonlySet<MidiKeyName> = new Set(['F', 'Bb', 'Eb', 'Ab', 'Db', 'Gb', 'D#', 'G#', 'A#']);

/** 把绝对 MIDI 音高写成当前调的首调音级、临时变音与八度（与 core 的播放口径一致）。 */
export function pitchKey(key: MidiKeyName, pitch: number): MidiPitchKey {
  const relative = ((pitch - KEY_PITCH_CLASS[key]) % 12 + 12) % 12;
  const natural = DIATONIC.indexOf(relative as typeof DIATONIC[number]);
  if (natural >= 0) return { pitch, key, keyIndex: natural + 1 };
  if (FLAT_KEYS.has(key)) {
    const lower = DIATONIC.indexOf((relative + 1) % 12 as typeof DIATONIC[number]);
    if (lower >= 0) return { pitch, key, keyIndex: lower + 1, accidental: 'flat' };
  }
  const lower = DIATONIC.indexOf((relative + 11) % 12 as typeof DIATONIC[number]);
  return { pitch, key, keyIndex: lower + 1, accidental: 'sharp' };
}

/** 因调号移调可能让同一音级跨过 C 八度，还原时应扣除调号的基础偏移。 */
export function octaveForKey(key: MidiKeyName, pitch: number, spelled: MidiPitchKey): number {
  const alteration = spelled.accidental === 'sharp' ? 1 : spelled.accidental === 'flat' ? -1 : 0;
  const offset = DIATONIC[spelled.keyIndex - 1] + alteration;
  return Math.floor((pitch - KEY_PITCH_CLASS[key] - offset) / 12) - 5;
}

function standardMode(mode: number): boolean { return mode === 0 || mode === 1; }

export function keyResolutionFor(
  key: MidiKeyName, signatures: readonly MidiKeySignature[], noteKeySlots: readonly MidiKeySlot[],
  warnings: readonly string[] = [],
): MidiKeyResolution {
  return { key, signatures, noteKeySlots, warnings,
    notation: Array.from({ length: 128 }, (_, pitch) => pitchKey(key, pitch)) };
}

/** FF59 是共用时间线上的声明，伴奏/发出的旋律轨可以继承 conductor 调号。 */
export function resolveMidiKeys(
  signatures: readonly MidiKeySignature[], noteKeySlots: readonly MidiKeySlot[] = [],
): MidiKeyResolution {
  const warnings: string[] = [];
  const declared = [...signatures].sort((a, b) => a.tick - b.tick || a.track - b.track);
  const unique: MidiKeySignature[] = [];
  let nonstandard = false;
  let oversize = false;
  for (const signature of declared) {
    if (!standardMode(signature.mode)) nonstandard = true;
    else if (signature.sf < -7 || signature.sf > 7) oversize = true;
    else if (!unique.some(previous => previous.sf === signature.sf && previous.mode === signature.mode)) unique.push(signature);
  }
  if (nonstandard) warnings.push(MIDI_IMPORT_HINTS.nonstandardKey);
  if (unique.length > 1 || oversize) warnings.push(MIDI_IMPORT_HINTS.multipleKeys);
  const missing = noteKeySlots.some(slot => {
    if (!slot.signature || !standardMode(slot.signature.mode)) return true;
    return !unique.some(signature => signature.tick <= slot.tick
      && signature.sf === slot.signature!.sf && signature.mode === slot.signature!.mode);
  });
  const tonic = sheetTonic(unique.map(signature => ({ sf: signature.sf, mode: signature.mode })));
  if (missing || !tonic) warnings.push(MIDI_IMPORT_HINTS.missingKey);
  const key: MidiKeyName = warnings.length === 0 && tonic ? tonic : 'C';
  return keyResolutionFor(key, signatures, noteKeySlots, warnings);
}

/** 简谱使用大调音阶读级。小调调号与它的关系大调有相同调号，首调音级与音高拼写保持一致。 */
function sheetTonic(values: readonly { readonly sf: number; readonly mode: number }[]): MidiKeyName | undefined {
  if (values.length !== 1 || !standardMode(values[0].mode)) return undefined;
  return lookupTonic(values[0].sf);
}

function lookupTonic(sf: number): MidiKeyName | undefined {
  // 降号序 / 升号序：-6 为 Gb，7 为 C#。简谱目前没有 Cb 调名，-7 交由用户手选。
  if (!Number.isInteger(sf) || sf < -6 || sf > 7) return undefined;
  const names: readonly MidiKeyName[] = ['Gb', 'Db', 'Ab', 'Eb', 'Bb', 'F', 'C', 'G', 'D', 'A', 'E', 'B', 'F#', 'C#'];
  return names[sf + 6];
}

export function remapMidiKey(
  file: MidiFile, key: MidiKeyName,
  mapPitch?: (pitch: number, from: MidiKeyName, to: MidiKeyName) => number,
): MidiFile {
  const from = file.keys.resolve().key;
  const sf = FIFTHS_VALUES[key];
  const mode = 0;
  const signature: MidiKeySignature = { sf, mode, track: 0, tick: 0 };
  const noteKeySlots: MidiKeySlot[] = file.notes.map(note => ({
    track: Math.floor(note.voice / 16), tick: note.start, signature,
  }));
  const notes: MidiNote[] = [];
  for (const note of file.notes) {
    if (!mapPitch) {
      notes.push({ ...note });
      continue;
    }
    const pitch = mapPitch(note.pitch, from, key);
    if (!Number.isInteger(pitch) || pitch < 0 || pitch > 127) throw new Error('选择调号后的音高超出 MIDI 范围（0–127）。');
    notes.push({ ...note, pitch });
  }
  const conflict: MidiImportHint = { warning: '已手选调号；原 MIDI 调号及扩展需由调用方核对原谱是否对应当前拼写。',
    conflicting: true, unassignedRead: 'note' };
  const extensions: MidiMetaExtension[] = [];
  for (const extension of file.extensions) {
    const sourceHint = extension.hint ? { ...extension.hint, conflicting: true, warning: conflict.warning } : undefined;
    const phrase = extension.phrase ? { ...extension.phrase, hint: {
      ...(extension.phrase.hint ?? conflict), conflicting: true,
    } } : undefined;
    extensions.push({ ...extension, ...(sourceHint ? { hint: sourceHint } : {}), ...(phrase ? { phrase } : {}) });
  }
  const phrase = extensions.length === 1 ? extensions[0].phrase : undefined;
  return { ...file, notes, extensions, ...(phrase ? { phrase } : {}),
    keys: { signatures: [signature], noteKeySlots, resolve: () => keyResolutionFor(key, [signature], noteKeySlots) } };
}

/** 解析标准 MIDI 0/1，保留完整通道与轨道、有效调号原始声明、独立扩展正文。 */
export function readMidi(buffer: ArrayBuffer): MidiFile {
  const header = parseHeader(buffer);
  return readTracks(header.bytes, header.offset, header.format, header.tracks, header.ticksPerQuarter);
}

interface MidiHeader { readonly bytes: Uint8Array; readonly format: number; readonly tracks: number;
  readonly ticksPerQuarter: number; readonly offset: number; }

function parseHeader(buffer: ArrayBuffer): MidiHeader {
  const bytes = new Uint8Array(buffer);
  if (bytes.length < 14 || bytes[0] !== 0x4d || bytes[1] !== 0x54 || bytes[2] !== 0x68 || bytes[3] !== 0x64) {
    throw new Error('请选择有效的标准 MIDI 文件。');
  }
  const view = new DataView(buffer);
  const headerLength = view.getUint32(4);
  if (headerLength < 6 || headerLength + 8 > bytes.length) throw new Error('MIDI 文件数据不完整。');
  const format = view.getUint16(8);
  const tracks = view.getUint16(10);
  const ticksPerQuarter = view.getUint16(12);
  if (format > 1) throw new Error('请使用 MIDI 0 或 1 格式导出后再导入。');
  if (!ticksPerQuarter || ticksPerQuarter >= 0x8000) throw new Error('请将 MIDI 文件以基于拍点的时间格式导出后再导入。');
  if (!tracks || (format === 0 && tracks !== 1)) throw new Error('MIDI 文件的音轨信息无效。');
  return { bytes, format, tracks, ticksPerQuarter, offset: headerLength + 8 };
}

function readTracks(bytes: Uint8Array, startOffset: number, format: number, trackCount: number, ticksPerQuarter: number): MidiFile {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const notes: MidiNote[] = [];
  const signatures: MidiKeySignature[] = [];
  const extensions: MidiMetaExtension[] = [];
  const tempos: { tick: number; bpm: number }[] = [];
  const meters: { tick: number; beats: number; beatValue: number }[] = [];
  let title: string | undefined;
  let offset = startOffset;
  for (let track = 0; track < trackCount; track++) {
    offset = requireTrack(bytes, view, offset, track);
    const trackLength = view.getUint32(offset + 4);
    if (trackLength > bytes.length - offset - 8) throw new Error('MIDI 文件数据不完整。');
    offset += 8;
    const end = offset + trackLength;
    let tick = 0;
    let terminated = false;
    let runningStatus = 0;
    const held = new Map<number, number[]>();
    while (offset < end) {
      const delta = readVlq(bytes, offset, end);
      offset = delta.offset;
      tick += delta.value;
      const first = bytes[offset++];
      if (first === 0xff) {
        runningStatus = 0;
        const type = bytes[offset++];
        const length = readVlq(bytes, offset, end);
        offset = length.offset;
        if (offset + length.value > end) throw new Error('MIDI 文件数据不完整。');
        const data = bytes.subarray(offset, offset + length.value);
        offset += length.value;
        if (type === 0x2f) {
          if (data.length || offset !== end) throw new Error('MIDI 音轨终止事件无效。');
          terminated = true;
          break;
        }
        if (type === 0x03 && track === 0 && title === undefined) title = printableMidiTitle(data);
        if (type === 0x51 && data.length === 3) {
          const micros = data[0] * 65536 + data[1] * 256 + data[2];
          if (micros) tempos.push({ tick, bpm: Math.round(60_000_000 / micros) });
        }
        if (type === 0x58 && data.length === 4) {
          meters.push({ tick, beats: data[0], beatValue: data[1] <= 16 ? 2 ** data[1] : Number.MAX_SAFE_INTEGER });
        }
        if (type === 0x59 && data.length === 2) {
          signatures.push({ sf: data[0] >= 128 ? data[0] - 256 : data[0], mode: data[1], track, tick });
        }
        if (type === 0x01 && tick === 0 && startsWithPhrase(data)) {
          const payloadBytes = data.subarray(EXTENSION_PREFIX.length);
          let payload: string | undefined;
          if (hasMidiText(payloadBytes)) {
            try { payload = new TextDecoder('utf-8', { fatal: true }).decode(payloadBytes); }
            catch { payload = undefined; }
          }
          const hint: MidiImportHint | undefined = payload === undefined
            ? { warning: MIDI_IMPORT_HINTS.unassignedRead, unassignedRead: 'note' } : undefined;
          const phrase: MidiImportPhrase | undefined = payload === undefined ? undefined : {
            marker: 'hh-jianpu-midi-1', payload, track, tick, ...(hint ? { hint } : {}),
          };
          extensions.push({ track, tick, marker: 'hh-jianpu-midi-1', payload: payload ?? '', raw: data.slice(),
            ...(phrase ? { phrase } : {}), ...(hint ? { hint } : {}) });
        }
        continue;
      }
      if (first >= 0xf0) {
        runningStatus = 0;
        const length = readVlq(bytes, offset, end);
        if (length.offset + length.value > end) throw new Error('MIDI 文件数据不完整。');
        offset = length.offset + length.value;
        continue;
      }
      if (first >= 128) runningStatus = first;
      if (runningStatus < 128 || runningStatus >= 240) throw new Error('MIDI 通道事件无效。');
      const command = runningStatus >>> 4;
      const channel = runningStatus & 0x0f;
      if (offset >= end) throw new Error('MIDI 文件数据不完整。');
      const pitch = first < 128 ? first : bytes[offset++];
      if (pitch >= 128) throw new Error('MIDI 事件数据无效。');
      if (command === 0xc || command === 0xd) continue;
      if (offset >= end) throw new Error('MIDI 文件数据不完整。');
      const velocity = bytes[offset++];
      if (velocity >= 128) throw new Error('MIDI 事件数据无效。');
      if (channel === 9 || (command !== 8 && command !== 9)) continue;
      const heldKey = channel * 128 + pitch;
      const starts = held.get(heldKey);
      if (command === 9 && velocity > 0) {
        if (starts) starts.push(tick);
        else held.set(heldKey, [tick]);
        continue;
      }
      const noteStart = starts?.shift();
      if (starts && !starts.length) held.delete(heldKey);
      if (noteStart !== undefined && tick > noteStart) {
        notes.push({ start: noteStart, end: tick, pitch, voice: track * 16 + channel });
      }
    }
    if (!terminated) throw new Error('MIDI 音轨缺少结束事件。');
  }
  const noteKeySlots: MidiKeySlot[] = [];
  const resolvedNotes: MidiNote[] = [];
  for (const note of notes) {
    const track = Math.floor(note.voice / 16);
    let signature: MidiKeySignature | undefined;
    for (const candidate of signatures) {
      if (candidate.tick > note.start || candidate.track !== track && candidate.track !== 0) continue;
      if (!signature || candidate.tick > signature.tick
        || candidate.tick === signature.tick && candidate.track === track) signature = candidate;
    }
    // 音轨 1 没有自己的调号时继承第 0 轨的声明；0/1 格式都以时间线为准。
    if (!signature) {
      for (const candidate of signatures) {
        if (candidate.tick <= note.start && (!signature || candidate.tick > signature.tick)) signature = candidate;
      }
    }
    const slotIndex = noteKeySlots.length;
    noteKeySlots.push(signature ? { track, tick: note.start, signature } : { track, tick: note.start });
    resolvedNotes.push(signature ? { ...note, keySlot: slotIndex } : note);
  }
  const resolved = resolveMidiKeys(signatures, noteKeySlots);
  const invalidMeter = meters.some(meter => !Number.isInteger(Math.log2(meter.beatValue))
    || meter.beatValue < 1 || meter.beatValue > 16 || meter.beats < 1 || meter.beats > 255);
  const warnings = invalidMeter ? [...resolved.warnings, MIDI_IMPORT_HINTS.invalidMeter] : resolved.warnings;
  const phrase = extensions.length === 1 ? extensions[0].phrase : undefined;
  return { ticksPerQuarter, notes: resolvedNotes, tempos, meters, ...(title ? { title } : {}), extensions,
    ...(phrase ? { phrase } : {}), keys: { signatures, noteKeySlots,
      resolve: () => keyResolutionFor(resolved.key, signatures, noteKeySlots, warnings),
    } };
}

function startsWithPhrase(data: Uint8Array): boolean {
  if (data.length < EXTENSION_PREFIX.length) return false;
  for (let i = 0; i < EXTENSION_PREFIX.length; i++) {
    if (data[i] !== EXTENSION_PREFIX.charCodeAt(i)) return false;
  }
  return true;
}

function requireTrack(bytes: Uint8Array, view: DataView, offset: number, _track: number): number {
  if (offset + 8 > bytes.length) throw new Error('MIDI 文件数据不完整。');
  if (bytes[offset] !== 0x4d || bytes[offset + 1] !== 0x54 || bytes[offset + 2] !== 0x72 || bytes[offset + 3] !== 0x6b) {
    throw new Error('请选择有效的标准 MIDI 文件。');
  }
  void view;
  return offset;
}

function readVlq(bytes: Uint8Array, offset: number, limit: number): { readonly value: number; readonly offset: number } {
  let value = 0;
  for (let i = 0; i < 4; i++) {
    if (offset >= limit) throw new Error('MIDI 文件数据不完整。');
    const byte = bytes[offset++];
    value = value * 128 + (byte & 127);
    if (byte < 128) return { value, offset };
  }
  throw new Error('MIDI 事件的长度或时间数据无效。');
}
