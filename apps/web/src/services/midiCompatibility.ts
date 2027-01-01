import { durationInBeats, type KeyName, type NoteElement, type Score, type TimeSignature } from '@hh-jianpu/core';
import { octaveForKey, type MidiPitchKey } from './midiImport/readMidi';

type MidiNoteLike = { readonly start: number; readonly end: number; readonly pitch: number; readonly voice: number };
export interface CompatibilityInput {
  readonly ticksPerQuarter: number;
  readonly notes: readonly MidiNoteLike[];
  readonly meters: readonly { readonly tick: number; readonly beats: number; readonly beatValue: number }[];
  readonly title?: string;
  readonly keys?: { readonly resolve: () => { readonly notation: readonly MidiPitchKey[]; readonly warnings: readonly string[]; readonly key: string } };
}
type Rhythm = { readonly base: 1 | 2 | 4 | 8 | 16 | 32; readonly dots: number };
interface Grid { readonly opening: TimeSignature; readonly ranges: readonly { readonly start: number; readonly end: number; readonly change?: TimeSignature }[]; readonly scale: number; readonly total: number; readonly ignoredMeters: boolean }
interface Written { readonly at: number; readonly end: number; readonly pitch?: number; readonly tie?: boolean }
// 源码可直接书写的时值：四分至三十二分（含单附点）。二分及全音符通过延长线（-）表示。
const RHYTHM_SET: readonly Rhythm[] = [
  { base: 4, dots: 1 }, { base: 4, dots: 0 }, { base: 8, dots: 1 }, { base: 8, dots: 0 },
  { base: 16, dots: 1 }, { base: 16, dots: 0 }, { base: 32, dots: 1 }, { base: 32, dots: 0 },
];
const RHYTHMS: readonly Rhythm[] = [...RHYTHM_SET].sort((a, b) => length(b) - length(a));
export function readableMeter(meter: { readonly beats: number; readonly beatValue: number }): boolean {
  return Number.isInteger(meter.beats) && meter.beats >= 1 && meter.beats <= 32 && [1, 2, 4, 8, 16].includes(meter.beatValue);
}
function length(rhythm: Rhythm): number { return Math.round(durationInBeats({ type: 'rest', duration: rhythm }) * 480); }
function fitting(units: number): Rhythm | null { return RHYTHMS.find(rhythm => length(rhythm) === units) ?? null; }
/** 不超过给定格数的最大标准时值（RHYTHMS 按时值降序排列）。 */
function fittingBelow(units: number): Rhythm {
  return RHYTHMS.find(rhythm => length(rhythm) <= units) ?? { base: 32, dots: 0 };
}
function nearestRhythmLength(units: number): number {
  let best = length(RHYTHMS[RHYTHMS.length - 1]);
  let distance = Infinity;
  for (const rhythm of RHYTHMS) {
    const current = Math.abs(length(rhythm) - units);
    if (current < distance) { best = length(rhythm); distance = current; }
  }
  return best;
}
export function joinTitle(midi: CompatibilityInput, filename: string): string {
  const original = midi.title || filename.replace(/\.midi?$/i, '');
  // eslint-disable-next-line no-control-regex
  return original.replace(/[\u0000-\u001f\u007f]/g, ' ').trim() || '未命名曲谱';
}
export function getGrid(midi: CompatibilityInput, initial: TimeSignature): Grid {
  const end = Math.max(0, ...midi.notes.map(note => note.end));
  const scale = 480 / midi.ticksPerQuarter;
  if (!Number.isFinite(scale) || scale <= 0) throw new Error('请将 MIDI 文件以基于拍点的时间格式导出后再导入。');
  let ignoredMeters = false;
  const given = new Map<number, TimeSignature>();
  for (const meter of midi.meters) {
    if (!readableMeter(meter) || meter.tick < 0 || meter.tick >= end) { ignoredMeters = true; continue; }
    if (given.has(meter.tick)) ignoredMeters = true;
    else given.set(meter.tick, meter);
  }
  const opening = given.get(0) ?? initial;
  if (!readableMeter(opening)) return getGrid(midi, { beats: 4, beatValue: 4 });
  const ranges: { start: number; end: number; change?: TimeSignature }[] = [];
  let meter = opening;
  for (let tick = 0; tick < end;) {
    const at = given.get(tick);
    if (at && tick > 0) meter = at;
    if (ranges.length >= 2000) throw new Error('MIDI 曲谱过长，请先拆成几个文件再导入。');
    const start = Math.round(tick * scale);
    const next = Math.round(start + meter.beats * 4 / meter.beatValue * 480);
    if (!(next > start)) throw new Error('MIDI 拍号的时值无法对齐简谱。');
    ranges.push({ start, end: next, ...(tick && at ? { change: meter } : {}) });
    tick = next / scale;
  }
  for (const tick of given.keys()) {
    if (tick > 0 && !ranges.some(range => Math.abs(range.start - Math.round(tick * scale)) < 0.001)) ignoredMeters = true;
  }
  return { opening, ranges, scale, total: ranges[ranges.length - 1].end, ignoredMeters };
}

/** 普通 MIDI 的兼容回读：首选无重叠的逐音时值；复杂节奏、和弦及弱拍变化明确转为可编辑的近似谱。 */
export function plainMidiScore(midi: CompatibilityInput, initial: TimeSignature, tempo: number, title: string, warnings: string[]): Score | null {
  const grid = getGrid(midi, initial);
  if (!grid.ranges.length) return null;
  const resolve = midi.keys?.resolve();
  if (!resolve || resolve.warnings.length || !resolve.notation.length) return null;
  const key = resolve.key as KeyName;
  if (midi.notes.length === 0) return null;
  // 声部容量最多两行：已在两条单声部 MIDI 线中的旋律直接保留；多个同时发声的音按旧规则尝试分到两行。
  const sourceVoices = [...new Set(midi.notes.map(note => note.voice))].sort((a, b) => a - b)
    .map(voice => midi.notes.filter(note => note.voice === voice).sort((a, b) => a.start - b.start || b.pitch - a.pitch));
  let omitted = 0;
  let lines: MidiNoteLike[][];
  if (sourceVoices.length <= 2 && sourceVoices.every(voice => voice.every((note, index) => !index || voice[index - 1].end <= note.start))) {
    lines = sourceVoices;
  } else {
    const sorted = [...midi.notes].sort((a, b) => a.start - b.start || b.pitch - a.pitch || a.end - b.end);
    const assigned: MidiNoteLike[][] = [[], []];
    for (const note of sorted) {
      const line = assigned.find(items => (items[items.length - 1]?.end ?? 0) <= note.start);
      if (line) line.push(note);
      else omitted++;
    }
    lines = assigned.filter(line => line.length > 0);
  }
  let approximate = grid.ignoredMeters;
  if (grid.ignoredMeters) warnings.push('已略过无法对齐简谱小节的拍号变化。');
  if (omitted > 0) warnings.push(`已省略超出双声部容量的 ${omitted} 个音符`);
  const before = warnings.length;
  const approximated = (): void => {
    approximate = true;
    if (warnings.length === before) warnings.push('部分多音、和弦、拍内切分或非常规音符时长已改用近似谱；若原文件带有还原信息，用项目导出的 MIDI 可精确保留原谱。');
  };
  const tracks = lines.map(line => {
    const items = [...line];
    const out: Written[] = [];
    let cursor = 0;
    const push = (units: number, pitch?: number) => { out.push({ at: cursor, end: cursor + units, ...(pitch === undefined ? {} : { pitch }) }); cursor += units; };
    const boundaryOf = (at: number) => grid.ranges.find(range => range.end > at)?.end ?? grid.total;
    // 按最大标准时值逐块写出，较长休止或跨小节延续自然拆成多块，不误报为复杂节奏。
    const fill = (end: number) => {
      while (cursor < end) {
        const limit = Math.min(end, boundaryOf(cursor));
        const units = limit - cursor;
        if (units < 60) { approximated(); cursor = limit; break; }
        const used = Math.min(units, length(fittingBelow(units)));
        push(used);
      }
    };
    for (const note of items) {
      // 无法以三十二分音符网格直接表达的起音或时长吸附到最近标准时值，并明确提示近似。
      const gridStart = note.start * grid.scale;
      const snappedStart = Math.max(0, Math.round(gridStart / 60) * 60);
      if (Math.abs(gridStart - snappedStart) > 0.5) approximated();
      const start = snappedStart;
      const duration = (note.end - note.start) * grid.scale;
      const snappedDuration = duration <= 480
        ? Math.max(60, nearestRhythmLength(duration))
        : Math.max(60, Math.round(duration / 60) * 60);
      if (Math.abs(duration - snappedDuration) > 0.5) approximated();
      const end = Math.min(grid.total, start + snappedDuration);
      if (start >= grid.total) { approximated(); continue; }
      if (start < cursor) {
        approximated();
        if (end <= cursor) continue;
      }
      fill(Math.max(cursor, start));
      let at = cursor;
      let firstPiece = true;
      while (at < end) {
        const limit = Math.min(end, boundaryOf(cursor));
        const remaining = limit - cursor;
        if (remaining < 60) { approximated(); break; }
        if (!firstPiece && remaining % 480 === 0) {
          // 延续的整拍用延长线覆盖，保持原 MIDI 的一个持续音而不是重复起音。
          out.push({ at: cursor, end: cursor + 480, tie: true });
          cursor += 480;
          at += 480;
          continue;
        }
        let used: number;
        if (firstPiece) {
          const exact = fitting(remaining);
          if (exact) used = remaining;
          else if (remaining >= 960) used = 480; // 四分音符接延长线
          else used = length(fittingBelow(remaining));
        } else {
          used = length(fittingBelow(remaining));
          approximated();
        }
        push(used, note.pitch);
        at += used;
        firstPiece = false;
      }
    }
    fill(grid.total);
    return out;
  });
  const notesOf = (track: readonly Written[], range: Grid['ranges'][number]): NoteElement[] => {
    const content: NoteElement[] = [];
    for (const entry of track) {
      if (entry.at < range.start || entry.at >= range.end) continue;
      if (entry.tie) { content.push({ type: 'tie', duration: { base: 4, dots: 0 } }); continue; }
      const rhythm = fitting(entry.end - entry.at) ?? { base: 32, dots: 0 };
      if (entry.pitch === undefined) { content.push({ type: 'rest', duration: rhythm }); continue; }
      const spelled = resolve.notation[entry.pitch];
      if (!spelled) return [];
      content.push({ type: 'note', pitch: spelled.keyIndex, octave: octaveForKey(key, entry.pitch, spelled),
        ...(spelled.accidental ? { accidental: spelled.accidental } : {}), duration: rhythm, dot: rhythm.dots === 1 });
    }
    return content;
  };
  const measures = grid.ranges.map((range, index) => ({ number: index + 1, notes: notesOf(tracks[0], range),
    ...(range.change ? { timeSignatureChange: range.change } : {}) }));
  const score: Score = { metadata: { title, key, timeSignature: grid.opening, tempo }, measures };
  if (tracks[1]) score.secondaryVoice = { id: 'lower', measures: grid.ranges.map((range, index) => ({
    number: index + 1, notes: notesOf(tracks[1], range), ...(range.change ? { timeSignatureChange: range.change } : {}),
  })) };
  if (approximate) void approximate;
  if (!measures[0].notes.length) return null;
  return score;
}
