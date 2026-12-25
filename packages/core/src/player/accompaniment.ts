import { durationInBeats, getMeasureTimeSignatures } from '../music.js';
import { KEY_SEMITONE_OFFSET, type Score } from '../types/index.js';
import { createPlaybackMeasures } from './position.js';
import { noteToAbsoluteMidi } from './scheduler.js';

export type AccompanimentStyle = 'guzheng' | 'guqin' | 'piano' | 'guitar';

/** 独立于原谱音符索引，所有时间均为展开反复后的四分音符拍。 */
export interface AccompanimentNote {
  readonly measureNumber: number;
  readonly occurrence: number;
  readonly startBeat: number;
  /** 从起音到开始收音，可延续到下一小节。 */
  readonly durationBeats: number;
  readonly midi: number;
  readonly velocity: number;
}

interface ToneSpan {
  start: number;
  end: number;
  midi: number | null;
}

const TRIADS = [[0, 4, 7], [9, 0, 4], [5, 9, 0], [7, 11, 2], [2, 5, 9], [4, 7, 11]];
const RANGES = { guqin: [36, 52], guzheng: [48, 72], guitar: [40, 62], piano: [36, 64] };
const pc = (midi: number) => ((midi % 12) + 12) % 12;
const clashes = (a: number, b: number) => [1, 6, 11].includes(pc(a - b));

// 按时值与重拍权重选择和弦。相邻拍组尽量保留共同音，避免经过音导致频繁换和弦。
function harmony(spans: ToneSpan[], start: number, end: number, triads: number[][], previous: number[]) {
  let best: number[] = [];
  let highest = -Infinity;
  for (const chord of triads) {
    let weight = previous.filter(tone => chord.includes(tone)).length * 0.12;
    for (const span of spans) {
      if (span.midi === null) continue;
      const length = Math.min(end, span.end) - Math.max(start, span.start);
      if (length <= 0) continue;
      const pitch = pc(span.midi);
      const fit = chord.includes(pitch) ? (pitch === chord[0] ? 1.25 : 1)
        : chord.some(tone => clashes(tone, pitch)) ? -1 : -0.25;
      weight += fit * length * (span.start <= start ? 1.45 : 1);
    }
    if (weight > highest) { best = chord; highest = weight; }
  }
  return highest > 0 ? best : [];
}

type Register = 'bass' | 'middle' | 'high';
type Strike = (at: number, register: Register, velocity: number) => void;

interface FolkGroup {
  start: number;
  end: number;
  pulse: number;
  answer: boolean;
  dense: boolean;
  spacious: boolean;
  vary: boolean;
  beats: number;
  compound: boolean;
}

// 以拍组组织问答。复拍子里的一个 pulse 是一拍附点四分音符。
function folkPattern(style: 'guqin' | 'guzheng', group: FolkGroup, strike: Strike) {
  const { start, end, pulse, answer, dense, spacious, vary, beats, compound } = group;
  if (dense) {
    if (!answer) strike(start, 'bass', 0.61);
    return;
  }
  if (style === 'guqin') {
    strike(start, answer ? (vary ? 'high' : 'middle') : 'bass', answer ? 0.55 : 0.72);
    // 三拍子在第三拍作答。短句和长音处偶尔补一声，不填满每一拍。
    if (end - start > 2 * pulse) strike(start + 2 * pulse, vary ? 'high' : 'middle', 0.5);
    else if (vary && (spacious || beats === 2)) strike(start + pulse, answer ? 'bass' : 'high', 0.44);
    return;
  }

  strike(start, answer && spacious ? 'high' : answer ? 'middle' : 'bass', answer ? 0.6 : 0.71);
  if (compound) {
    strike(start + pulse * 2 / 3, answer ? 'bass' : 'middle', 0.46);
  } else if (spacious && end - start >= 2 * pulse) {
    // 低音向上铺开，后半句从高音回落。
    strike(start + pulse * 0.5, 'middle', 0.49);
    strike(start + pulse, answer ? 'bass' : 'high', 0.43);
  } else {
    // 四拍子的回应偶尔推迟半拍，给下一小节一个轻弱起。
    const upbeat = beats === 4 && answer && vary;
    strike(start + pulse * (upbeat ? 1.5 : 1), answer || vary ? 'high' : 'middle', upbeat ? 0.43 : 0.51);
  }
  if (end - start > 2 * pulse) strike(start + 2 * pulse, spacious ? 'middle' : 'high', 0.45);
}

function folkPitch(chord: number[], scale: Set<number>, low: number, high: number, register: Register,
  melody: number[], previous: number | undefined, direction: number) {
  const root = low + pc(chord[0] - low);
  // 旋律压低音域时，为下行分解和弦的中间音留出位置。
  const ceiling = Math.min(high, previous === undefined ? high : previous + 12, ...melody.map(midi => midi - 3));
  const top = Math.min(ceiling, root + 12);
  const target = register === 'bass' ? root : register === 'high' ? top
    : Math.min(root + 7, top - (direction ? 3 : 0));
  let best: number | undefined;
  let cost = Infinity;
  for (const tone of chord) {
    if (melody.some(midi => clashes(tone, midi))) continue;
    for (let midi = low + pc(tone - low); midi <= ceiling; midi += 12) {
      if (previous !== undefined && direction && (midi - previous) * direction <= 0) continue;
      const outsideScale = scale.size >= 4 && !scale.has(tone);
      const distance = Math.abs(midi - target) + (outsideScale && !direction ? 5 : 0) + (midi === previous ? 8 : 0);
      if (distance < cost) { cost = distance; best = midi; }
    }
  }
  return best;
}

/** 从单声部原谱生成可重复的伴奏，使用与旋律相同的反复与小节边界。 */
export function generateAccompaniment(score: Score, style: AccompanimentStyle): AccompanimentNote[] {
  if (score.secondaryVoice) return [];
  const result: AccompanimentNote[] = [];
  const key = KEY_SEMITONE_OFFSET[score.metadata.key];
  const triads = TRIADS.map(chord => chord.map(tone => pc(tone + key)));
  const signatures = getMeasureTimeSignatures(score.measures, score.metadata.timeSignature);
  const measures = createPlaybackMeasures(score, null);
  const [low, high] = RANGES[style];
  const folk = style === 'guqin' || style === 'guzheng';
  const scale = new Set(score.measures.flatMap(measure => measure.notes.flatMap(note =>
    note.type === 'note' && !note.isGrace ? [pc(noteToAbsoluteMidi(note, key))] : [])));
  let previous: number[] = [];
  let sustained: number | null = null;
  let bass = low + 7;
  // 仅保留尚在振动的三根弦。时值表示开始收音的拍点，播放器另做短淡出。
  let ringing: number[] = [];
  const damp = (beat: number, cutoff: (midi: number) => number) => {
    ringing = ringing.filter(index => {
      const note = result[index];
      if (note.startBeat + note.durationBeats <= beat) return false;
      const stop = cutoff(note.midi);
      if (stop < note.startBeat + note.durationBeats) {
        result[index] = { ...note, durationBeats: Math.max(0.1, stop - note.startBeat - 0.16) };
      }
      return stop > beat;
    });
  };
  const finish = measures[measures.length - 1]?.endBeat ?? 0;
  for (const bar of measures) {
    const { startBeat, endBeat, measureNumber, occurrence } = bar;
    if (occurrence && measures[occurrence - 1].measureNumber + 1 !== measureNumber) {
      sustained = null;
      previous = [];
      bass = low + 7;
      damp(startBeat, () => startBeat);
    }
    const measure = score.measures[measureNumber - 1];
    const { beats, beatValue } = signatures[measureNumber - 1];
    const compound = beats === 6 && beatValue === 8;
    const pulse = compound ? 1.5 : 4 / beatValue;
    const spans: ToneSpan[] = [];
    const breaths: number[] = [];
    let cursor = startBeat;
    for (const note of measure.notes) {
      if (note.type === 'breath') breaths.push(cursor);
      const duration = durationInBeats(note);
      if (!duration) continue;
      const last = spans[spans.length - 1];
      if (note.type === 'tie' && last) last.end += duration;
      else {
        if (note.type === 'note') sustained = noteToAbsoluteMidi(note, key);
        if (note.type === 'rest') sustained = null;
        spans.push({ start: cursor, end: cursor + duration, midi: sustained });
      }
      cursor += duration;
    }
    const sounding = spans.filter((span): span is ToneSpan & { midi: number } => span.midi !== null);
    if (!sounding.length) {
      damp(startBeat, () => startBeat);
      continue;
    }
    const dense = sounding.length > (endBeat - startBeat) / pulse * (folk && compound ? 2 : 1.5);
    const group = folk && compound ? pulse : beats === 4 || compound ? pulse * 2 : pulse * beats;
    if (!Number.isFinite(group) || group <= 0) continue;
    const lastTone = sounding[sounding.length - 1];
    for (let start = startBeat; start < endBeat; start += group) {
      const end = Math.min(start + group, endBeat);
      const hasTone = sounding.some(span => span.end > start && span.start < end);
      // 小节后半段整组休止时，沿用本句最后一个和弦。整小节休止和弱起前仍留空。
      const canAnswer = folk && lastTone.end <= start && start > startBeat;
      const chord = hasTone ? harmony(spans, start, end, triads, previous) : canAnswer ? previous : [];
      if (folk && !chord.length) damp(start, () => start);
      if (!chord.length) continue;
      previous = chord;
      if (folk) {
        // 和声相容时允许跨小节。换气、旋律冲突、同弦再拨时提前收音。
        const conflicts = (midi: number, pitch: number) => clashes(midi, pitch) || midi > pitch - 3;
        const ringEnd = (at: number, midi: number) => Math.min(
          breaths.find(b => b >= at) ?? Infinity,
          sounding.find(s => s.end > at && conflicts(midi, s.midi))?.start ?? Infinity,
        );
        damp(start, midi => chord.includes(pc(midi)) ? ringEnd(start, midi) : start);
        const spacious = canAnswer || spans.some(s => s.start < end && s.end > start
          && s.end - s.start >= (s.midi === null ? 1 : 1.5) * pulse);
        const pattern = { start, end, pulse, answer: start > startBeat, dense, spacious,
          vary: measureNumber % 2 === 0, beats, compound };
        folkPattern(style, pattern, (at, register, velocity) => {
          if (at < sounding[0].start || end - at < 0.2 || breaths.includes(at)) return;
          const melody = sounding.filter(s => s.start < at + pulse * 0.5 && s.end > at).map(s => s.midi);
          const last = result[result.length - 1];
          const prior = last?.occurrence === occurrence ? last.midi : undefined;
          const arpeggio = style === 'guzheng' && !compound && spacious && at > start && at <= start + pulse;
          const direction = arpeggio ? (start === startBeat ? 1 : -1) : 0;
          const midi = folkPitch(chord, scale, low, high, register, melody, prior, direction);
          if (midi === undefined || midi === prior) return;
          const until = Math.min(at + 2.5 * pulse, finish, ringEnd(at, midi) - 0.16);
          if (until - at < 0.2) return;
          damp(at, pitch => pitch === midi ? at : Infinity);
          if (ringing.length === 3) damp(at, pitch => pitch === result[ringing[0]].midi ? at : Infinity);
          ringing.push(result.length);
          result.push({ measureNumber, occurrence, startBeat: at, durationBeats: until - at, midi, velocity });
        });
        continue;
      }
      // 限定音源的自然音区，查验整段持续音，找不到合适音高时放弃这次拨弦。
      function pluck(at: number, length: number, degree: number, velocity: number) {
        const until = Math.min(at + length, endBeat, breaths.find(b => b > at) ?? endBeat);
        if (until - at < 0.2 || breaths.includes(at)) return;
        const active = sounding.filter(s => s.end > at && s.start < until);
        const target = degree === 0 ? bass : Math.min(high, bass + (degree === 1 ? 15 : 8));
        const choices = chord.map((_, i) => chord[(i + degree) % chord.length]);
        for (const tone of choices) {
          if (active.some(s => clashes(tone, s.midi))) continue;
          const pitches: number[] = [];
          for (let midi = low + pc(tone - low); midi <= high; midi += 12) {
            if (active.every(s => midi <= s.midi - 3)) pitches.push(midi);
          }
          if (!pitches.length) continue;
          const midi = pitches.sort((a, b) => Math.abs(a - target) - Math.abs(b - target))[0];
          if (degree === 0) bass = midi;
          result.push({ measureNumber, occurrence, startBeat: at, durationBeats: until - at, midi, velocity });
          return;
        }
      }

      const step = dense || ![2, 3, 4, 6].includes(beats) ? group : pulse;
      for (let at = start, i = 0; at < end; at += step, i++) {
        if (style === 'piano') {
          pluck(at, Math.min(end - at, pulse * 1.35), i === 0 ? 0 : 1, i ? 0.52 : 0.72);
          if (!dense && at + pulse / 2 < end) pluck(at + pulse / 2, pulse * 0.62, 2, 0.48);
        } else {
          pluck(at, pulse * (i ? 0.38 : 0.75), i === 0 ? 0 : 2, 0.76);
          if (i && !dense && at + pulse / 2 < end) pluck(at + pulse / 2, pulse * 0.3, 1, 0.52);
        }
      }
    }
  }
  return result;
}
