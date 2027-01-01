import { getMeasureTimeSignatures, scheduleNotes, type KeyName, type Score, type ScheduledNote } from '@hh-jianpu/core';
import { readMidi, remapMidiKey, type MidiFile, type MidiKeyName } from './midiImport/readMidi';

const TICKS_PER_QUARTER = 480;
const MAX_PAYLOAD_BYTES = 7 * 1024 * 1024;
const EXTENSION_PREFIX = 'hh-jianpu-midi-1\0';
const SF_BY_KEY: Readonly<Record<KeyName, number>> = {
  C: 0, Db: -5, D: 2, Eb: -3, E: 4, F: -1, 'F#': 6, G: 1, Ab: -4, A: 3, Bb: -2, B: 5, Gb: -6, 'C#': 7,
  'D#': -3, 'G#': 4, 'A#': -2,
};
const PITCH_CLASS: Readonly<Record<KeyName, number>> = {
  C: 0, 'C#': 1, Db: 1, D: 2, 'D#': 3, Eb: 3, E: 4, F: 5, 'F#': 6, Gb: 6, G: 7, 'G#': 8,
  Ab: 8, A: 9, 'A#': 10, Bb: 10, B: 11,
};
const META = { title: 0x03, tempo: 0x51, meter: 0x58, key: 0x59, phrase: 0x01 } as const;

interface MidiEvent {
  tick: number;
  readonly bytes: readonly number[];
}

/** 外层 JSON 记录是可还原实体；其他专有记谱仍按标准 MIDI 音高与播放时值独立工作。 */
export interface MidiRoundtripRecord {
  readonly version: 1;
  readonly key?: KeyName;
  readonly source?: string;
  /** 双声部源谱的独立原文，与 source 互斥。 */
  readonly sourceStrings?: readonly string[];
  readonly harmony?: Readonly<Record<string, unknown>>;
  readonly phraseFaithful?: Readonly<Record<string, unknown>>;
  readonly fingerprint?: string;
}

/** 转调后由调用方传入与当前谱面一致的扩展，不把旧源码套给新音高。 */
export interface MidiExportOptions {
  readonly key?: KeyName;
  readonly source?: string;
  readonly harmony?: Readonly<Record<string, unknown>>;
  readonly phraseFaithful?: Readonly<Record<string, unknown>>;
  readonly fingerprint?: string;
}

function variableLength(value: number): number[] {
  const bytes = [value & 0x7f];
  for (let remaining = value >>> 7; remaining; remaining >>>= 7) bytes.unshift((remaining & 0x7f) | 0x80);
  return bytes;
}

function isRecord(value: unknown): value is Readonly<Record<string, unknown>> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isKey(value: unknown): value is KeyName {
  return typeof value === 'string' && Object.keys(SF_BY_KEY).includes(value);
}

function isStringArray(value: unknown): value is readonly string[] {
  return Array.isArray(value) && value.every(item => typeof item === 'string');
}

function hasOptional<T>(value: Readonly<Record<string, unknown>>, key: string,
  check: (item: unknown) => item is T): boolean {
  return value[key] === undefined || check(value[key]);
}

function isWellFormedText(value: string): boolean {
  for (let index = 0; index < value.length; index++) {
    const unit = value.charCodeAt(index);
    if (unit < 0xd800 || unit > 0xdfff) continue;
    if (unit > 0xdbff || ++index >= value.length) return false;
    const low = value.charCodeAt(index);
    if (low < 0xdc00 || low > 0xdfff) return false;
  }
  return true;
}

/** 严格 UTF-8 JSON；非现行版本、坏编码、超 8 MB 或没有源谱的记录不冒充已还原。 */
export function decodeMidiRoundtripRecord(payload: string): MidiRoundtripRecord | undefined {
  const bytes = new TextEncoder().encode(payload);
  if (bytes.length > MAX_PAYLOAD_BYTES) return undefined;
  let raw: unknown;
  try { raw = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes)) as unknown; }
  catch { return undefined; }
  if (!isRecord(raw) || raw.version !== 1 || raw.source !== undefined && raw.sourceStrings !== undefined
    || !hasOptional(raw, 'key', isKey) || !hasOptional(raw, 'source', value => typeof value === 'string')
    || !hasOptional(raw, 'sourceStrings', isStringArray) || !hasOptional(raw, 'harmony', isRecord)
    || !hasOptional(raw, 'phraseFaithful', isRecord)
    || !hasOptional(raw, 'fingerprint', value => typeof value === 'string')
    || raw.source === undefined && raw.sourceStrings === undefined) return undefined;
  if (raw.source === '' || Array.isArray(raw.sourceStrings) && raw.sourceStrings.every(source => source === '')) return undefined;
  return raw as unknown as MidiRoundtripRecord;
}

function payloadIsValidJson(value: unknown, root = true): boolean {
  if (typeof value === 'string') return isWellFormedText(value);
  if (typeof value === 'number') return Number.isFinite(value) && !root;
  if (Array.isArray(value)) {
    for (const item of value) if (!payloadIsValidJson(item, false)) return false;
    return true;
  }
  if (isRecord(value)) {
    for (const key in value) if (!payloadIsValidJson(value[key], false)) return false;
    return true;
  }
  return true;
}

/** 规范 JSON 的 UTF-8 编码；非有限数不能用 JSON 的 null 代替，孤代项也不发出。 */
export function encodeMidiRoundtripRecord(record: MidiRoundtripRecord): string {
  if (record.version !== 1 || record.source !== undefined && record.sourceStrings !== undefined) {
    throw new Error('MIDI 原谱记录版本不兼容或同时包含两种源谱。');
  }
  if (record.source === undefined && record.sourceStrings === undefined) throw new Error('MIDI 原谱记录没有可还原的源谱。');
  if (record.key !== undefined && !isKey(record.key)) throw new Error('MIDI 原谱记录包含未知调号。');
  const payload = JSON.stringify(record);
  if (!payloadIsValidJson(record)) throw new Error('MIDI 原谱记录无法编码为有效的 Unicode JSON。');
  if (new TextEncoder().encode(payload).length > MAX_PAYLOAD_BYTES) throw new Error('MIDI 原谱记录超过 7 MiB，不能安全容纳标准 MIDI 元事件。');
  return payload;
}

function writeTrack(events: readonly MidiEvent[], endTick: number, extensions: readonly (readonly number[])[] = []): number[] {
  const data: number[] = [];
  let previousTick = 0;
  // extensions 传入完整 FF01 数据（已含 hh-jianpu 标记前缀）。
  // 扩展是 0 拍的文本元事件；必须与普通事件一起按 tick 排序后再写 delta，不能接在歌曲结尾后面。
  const extensionEvents: MidiEvent[] = extensions.map(content => ({
    tick: 0, bytes: encodeMeta(0x01, content),
  }));
  const sorted = [...events, ...extensionEvents].sort((a, b) => a.tick - b.tick || a.bytes[0] - b.bytes[0]);
  for (const event of sorted) {
    data.push(...variableLength(Math.max(0, event.tick - previousTick)), ...event.bytes);
    previousTick = Math.max(previousTick, event.tick);
  }
  data.push(...variableLength(Math.max(endTick - previousTick, 0)), 0xff, 0x2f, 0);
  const size = data.length;
  return [0x4d, 0x54, 0x72, 0x6b, size >>> 24, (size >>> 16) & 255, (size >>> 8) & 255, size & 255].concat(data);
}

function encodeMeta(type: number, bytes: readonly number[]): number[] {
  return [0xff, type, ...variableLength(bytes.length), ...bytes];
}

function keyBytes(key: MidiKeyName): readonly number[] {
  // 这些调名全部是大调；MIDI mode 0 表示大调，不要用 mode 1 表示“非 C 调”。
  return encodeMeta(META.key, [SF_BY_KEY[key] & 255, 0]);
}

/** 导出播放顺序与拍点；默认按原谱有效调号，可显式覆盖并重算 MIDI 调号事件。 */
export function encodeScoreMidi(score: Score, tempo: number, options: MidiExportOptions = {}): Uint8Array<ArrayBuffer> | null {
  const bpm = Number.isFinite(tempo) ? Math.max(4, tempo) : 120;
  const events = scheduleNotes(score, bpm);
  const notes = events.filter(event => event.frequency !== null);
  if (!notes.length) return null;
  const leadIn = -Math.min(0, notes[0].startBeat);
  const toTick = (beat: number) => Math.round((beat + leadIn) * TICKS_PER_QUARTER);
  const noteTracks: MidiEvent[][] = score.secondaryVoice ? [[], []] : [[]];
  const previousNotes = noteTracks.map(() => new Map<number, { start: number; off: MidiEvent }>());
  const micros = Math.max(1, Math.round(60_000_000 / bpm));
  const conductor: MidiEvent[] = [{ tick: 0, bytes: encodeMeta(META.tempo, [micros >>> 16, (micros >>> 8) & 255, micros & 255]) }];
  const meters = getMeasureTimeSignatures(score.measures, score.metadata.timeSignature);
  const meterByMeasure = new Map(score.measures.map((measure, index) => [measure.number, meters[index]]));
  let previousMeter = '';
  const addMeter = (tick: number, { beats, beatValue }: Score['metadata']['timeSignature']) => {
    const denominator = Math.log2(beatValue);
    const meter = `${beats}/${beatValue}`;
    if (meter === previousMeter || !Number.isInteger(denominator) || denominator < 0 || denominator > 4 || beats < 1 || beats > 255) return;
    conductor.push({ tick, bytes: encodeMeta(META.meter, [beats, denominator, 24, 8]) });
    previousMeter = meter;
  };
  addMeter(0, score.metadata.timeSignature);
  if (meters[0]) addMeter(0, meters[0]);
  const key = options.key ?? score.metadata.key;
  if (!isKey(key)) throw new Error('MIDI 曲谱包含无法写出的调号。');
  conductor.push({ tick: 0, bytes: keyBytes(key) });
  let endTick = 0;
  const occurrences = new Map<number, ScheduledNote>();
  for (const event of events) {
    endTick = Math.max(endTick, toTick(event.startBeat + event.durationBeats));
    if (event.voiceId !== 'lower' && event.measureOccurrence !== undefined) occurrences.set(event.measureOccurrence, event);
  }
  for (const event of [...occurrences.values()].sort((a, b) => a.measureStartBeat - b.measureStartBeat)) {
    if (event.measureStartBeat === 0) continue;
    const meter = meterByMeasure.get(event.measureNumber);
    if (meter) addMeter(toTick(event.measureStartBeat), meter);
  }
  for (const note of notes) {
    if (note.frequency === null) continue;
    const pitch = Math.round(69 + 12 * Math.log2(note.frequency / 440));
    if (!Number.isFinite(pitch) || pitch < 0 || pitch > 127) continue;
    const channel = note.voiceId === 'lower' ? 1 : 0;
    const start = toTick(note.startBeat);
    const end = Math.max(start + 1, toTick(note.startBeat + (note.soundingDurationBeats ?? note.durationBeats)));
    const prior = previousNotes[channel].get(pitch);
    if (prior?.start === start) { prior.off.tick = Math.max(prior.off.tick, end); continue; }
    if (prior && prior.off.tick > start) prior.off.tick = start;
    const off = { tick: end, bytes: [0x80 | channel, pitch, 0] };
    noteTracks[channel].push({ tick: start, bytes: [0x90 | channel, pitch, 90] }, off);
    previousNotes[channel].set(pitch, { start, off });
  }
  if (noteTracks.every(track => track.length === 0)) return null;
  const record: MidiRoundtripRecord | undefined = options.source === undefined && options.harmony === undefined && options.phraseFaithful === undefined
    ? undefined : { version: 1, key, ...(options.source !== undefined ? { source: options.source } : {}),
      ...(options.harmony !== undefined ? { harmony: options.harmony } : {}),
      ...(options.phraseFaithful !== undefined ? { phraseFaithful: options.phraseFaithful } : {}),
      ...(options.fingerprint !== undefined ? { fingerprint: options.fingerprint } : {}) };
  const extension = record
    ? [...Array.from(new TextEncoder().encode(EXTENSION_PREFIX)), ...Array.from(new TextEncoder().encode(encodeMidiRoundtripRecord(record)))]
    : undefined;
  const tracks = [conductor, ...noteTracks].map((events, index) => writeTrack(events, endTick, index === 0 && extension ? [extension] : []));
  const header = [0x4d, 0x54, 0x68, 0x64, 0, 0, 0, 6, 0, 1, 0, tracks.length,
    TICKS_PER_QUARTER >>> 8, TICKS_PER_QUARTER & 255];
  return Uint8Array.from(header.concat(...tracks));
}

function pitchOffset(from: KeyName, to: KeyName): number {
  return ((PITCH_CLASS[to] - PITCH_CLASS[from] + 18) % 12) - 6;
}

/** 手选调号：改 MIDI 调号并重拼绝对音高，保留不明扩展原文，不重解析旧的谱文。 */
export function selectMidiKey(
  buffer: ArrayBuffer, key: MidiKeyName,
  mapPitch: (pitch: number, from: MidiKeyName, to: MidiKeyName) => number = (pitch, from, to) => pitch + pitchOffset(from, to),
): ArrayBuffer {
  if (!isKey(key)) throw new Error('无效的 MIDI 调号。');
  const file = readMidi(buffer);
  if (file.keys.resolve().warnings.length) throw new Error('原 MIDI 调号缺失或冲突，不能无提示地转换。');
  const retuned = remapMidiKey(file, key, mapPitch);
  if (file.keys.resolve().key === key) return encodeMidiFile(retuned).buffer;
  // 转调会改变原绝对音高，旧原谱/和声无法安全重套到新音高；换调时需由调用方重新检查。
  const extensions = retuned.extensions.filter(extension => {
    const payload = extension.phrase?.payload ?? extension.payload;
    const record = decodeMidiRoundtripRecord(payload);
    return extension.phrase === undefined && record === undefined;
  }).map(extension => ({ ...extension, hint: {
    ...(extension.hint ?? { unassignedRead: 'note' as const }),
    warning: '换调后原简谱扩展音高和调号已变，未沿用旧源码；请按新音高重新导入或编辑。',
  } }));
  return encodeMidiFile({ ...retuned, extensions,
    ...(extensions.length === 1 ? { phrase: extensions[0].phrase } : { phrase: undefined }) }).buffer;
}

/** 写回全轨结构；标准音序器可播放，附带的 UTF8 正文也不会进入歌词/力度通道。 */
export function encodeMidiFile(file: MidiFile): Uint8Array<ArrayBuffer> {
  const trackCount = Math.max(0, ...file.notes.map(note => Math.floor(note.voice / 16) + 1),
    ...file.extensions.map(extension => extension.track + 1), ...file.keys.signatures.map(key => key.track + 1),
    ...file.keys.noteKeySlots.map(slot => slot.track + 1));
  if (!trackCount) throw new Error('MIDI 文件没有可写回的轨道。');
  const events: MidiEvent[][] = Array.from({ length: trackCount }, () => []);
  const endTicks = Array.from({ length: trackCount }, () => 0);
  const extensionBytes: number[][][] = Array.from({ length: trackCount }, () => []);
  if (file.title !== undefined) events[0].push({ tick: 0, bytes: encodeMeta(META.title, Array.from(new TextEncoder().encode(file.title))) });
  for (const tempo of file.tempos) {
    if (!Number.isFinite(tempo.bpm) || tempo.bpm <= 0) continue;
    const micros = Math.min(0xffffff, Math.max(1, Math.round(60_000_000 / tempo.bpm)));
    events[0].push({ tick: tempo.tick, bytes: encodeMeta(META.tempo, [micros >>> 16, (micros >>> 8) & 255, micros & 255]) });
  }
  for (const meter of file.meters) {
    const denominator = Math.log2(meter.beatValue);
    if (Number.isInteger(denominator) && denominator >= 0 && denominator <= 4 && meter.beats >= 1 && meter.beats <= 255) {
      events[0].push({ tick: meter.tick, bytes: encodeMeta(META.meter, [meter.beats, denominator, 24, 8]) });
    }
  }
  for (const key of file.keys.signatures) {
    if (!Number.isInteger(key.sf) || key.sf < -7 || key.sf > 7 || !Number.isInteger(key.mode) || key.mode < 0 || key.mode > 255) continue;
    events[key.track]?.push({ tick: key.tick, bytes: encodeMeta(META.key, [key.sf & 255, key.mode]) });
  }
  for (const extension of file.extensions) {
    if (extension.track < 0 || extension.track >= trackCount) throw new Error('MIDI 扩展指向不存在的音轨。');
    const prefix = Array.from(new TextEncoder().encode(EXTENSION_PREFIX));
    const hasPrefix = extension.raw.length >= prefix.length && prefix.every((byte, index) => extension.raw[index] === byte);
    const content = hasPrefix ? Array.from(extension.raw)
      : [...prefix, ...(extension.phrase ? Array.from(new TextEncoder().encode(extension.phrase.payload)) : Array.from(extension.raw))];
    if (content.length > MAX_PAYLOAD_BYTES + prefix.length) throw new Error('MIDI 扩展超过 7 MiB；未修改原扩展正文。');
    extensionBytes[extension.track].push(content);
  }
  const openNotes = new Map<number, { start: number; off: MidiEvent }[]>();
  for (const note of file.notes) {
    const track = Math.floor(note.voice / 16);
    const channel = note.voice % 16;
    if (track < 0 || track >= trackCount || note.pitch < 0 || note.pitch > 127 || note.end <= note.start) continue;
    const prior = openNotes.get(note.voice) ?? [];
    for (const earlier of prior) {
      // 重叠音之前没有 off 时截短源音符，使写回后忠实按我们可读的音符长度还原。
      if (earlier.start < note.end && note.start < earlier.off.tick) earlier.off.tick = Math.min(earlier.off.tick, Math.max(earlier.start + 1, note.start));
    }
    const off: MidiEvent = { tick: note.end, bytes: [0x80 | channel, note.pitch, 0] };
    events[track].push({ tick: note.start, bytes: [0x90 | channel, note.pitch, 90] }, off);
    openNotes.set(note.voice, [...prior.filter(earlier => earlier.off.tick > earlier.start), { start: note.start, off }]);
  }
  for (const [track, trackEvents] of events.entries()) {
    endTicks[track] = Math.max(endTicks[track], ...trackEvents.map(event => event.tick));
  }
  const tracks = events.map((trackEvents, track) => writeTrack(trackEvents, endTicks[track], extensionBytes[track]));
  const header = [0x4d, 0x54, 0x68, 0x64, 0, 0, 0, 6, 0, tracks.length === 1 ? 0 : 1, 0, tracks.length,
    file.ticksPerQuarter >>> 8, file.ticksPerQuarter & 255];
  return Uint8Array.from(header.concat(...tracks));
}
