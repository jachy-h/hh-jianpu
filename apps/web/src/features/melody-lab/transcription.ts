import { type KeyName } from '@hh-jianpu/core';

export const SAMPLE_RATE = 22050;
export const MIN_TEMPO = 55;
export const MAX_TEMPO = 210;
export const KEYS: readonly KeyName[] = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'];

export interface MelodyNote {
  id?: string;
  onset?: number;
  warning?: string;
  midi: number;
  start: number;
  end: number;
  strength: number;
}

export interface BeatGrid {
  meter?: '2/4' | '3/4' | '4/4' | '6/8';
  step?: 120 | 240 | 160;
  tempo: number;
  firstBeat: number;
  downbeats?: readonly number[];
}

export interface Transcription {
  mode: Mode;
  candidates: MelodyNote[];
  notes: MelodyNote[];
  grid: BeatGrid;
  key: KeyName;
}

export type WorkerRequest = {
  jobId: number;
  separator?: ArrayBuffer;
  fast: boolean;
  mode: Mode;
  samples: Float32Array;
  model?: ArrayBuffer;
};
export type WorkerResult =
  | { type: 'progress'; value: number; stage?: string }
  | { type: 'done'; result: Transcription }
  | { type: 'error'; message: string };

export type Mode = 'voice' | 'solo' | 'xiao' | 'harp' | 'mix' | 'midi';

export function selectMelody(input: MelodyNote[], duration: number, mode: Mode = 'voice') {
  const midi = mode === 'midi';
  const [low, high] = {
    voice: [48, 84],
    solo: [28, 108],
    harp: [60, 98],
    xiao: [62, 98],
    mix: [48, 90],
    midi: [0, 127],
  }[mode];
  const notes = input
    .filter(
      (n) =>
        [n.start, n.end, n.strength].every(Number.isFinite) &&
        Number.isInteger(n.midi) &&
        n.midi >= 0 &&
        n.midi <= 127 &&
        n.start >= 0 &&
        n.start < duration &&
        n.end > n.start &&
        (midi || (n.strength >= 0.22 && n.end - n.start >= 0.055)),
    )
    .map((n, i) => ({ ...n, id: n.id ?? String(i), end: Math.min(n.end, duration) }))
    .sort((a, b) => a.start - b.start);
  const edges = [...new Set(notes.flatMap((n) => [n.start, n.end]))].sort((a, b) => a - b);
  interface Path {
    note?: MelodyNote;
    score: number;
    prev?: Path;
  }
  let paths: Path[] = [{ score: 0 }];
  let active: MelodyNote[] = [];
  let cursor = 0;
  const conflicts = new Set<MelodyNote>();
  // 在起止点之间做动态规划，短暂的高音不足以抵消两次切换成本。
  for (let i = 0; i < edges.length - 1; i++) {
    const start = edges[i];
    active = active.filter((n) => n.end > start);
    while (notes[cursor]?.start === start) active.push(notes[cursor++]);
    if (active.length > 1) active.forEach((n) => conflicts.add(n));
    const choices: (MelodyNote | undefined)[] = active.length && midi ? active : [...active, undefined];
    paths = choices.map((note) => {
      const weight = note
        ? note.strength +
          0.16 * (note.onset ?? 0) +
          (mode === 'mix' ? 0.009 * (note.midi - 55) : 0) -
          Math.max(0, low - note.midi, note.midi - high) * 0.045 -
          0.15
        : 0;
      let score = -Infinity;
      let prev: Path | undefined;
      for (const path of paths) {
        const jump = note && path.note ? Math.abs(note.midi - path.note.midi) : 0;
        const penalty =
          note && path.note && note !== path.note && !midi
            ? (path.note.end > start ? 0.045 : 0) + Math.max(0, jump - 5) * 0.002
            : 0;
        if (path.score - penalty > score) {
          score = path.score - penalty;
          prev = path;
        }
      }
      return { note, score: score + weight * (edges[i + 1] - start), prev };
    });
  }
  let path = paths.reduce((a, b) => (a.score > b.score ? a : b));
  const result: MelodyNote[] = [];
  for (let i = edges.length - 2; i >= 0; i--, path = path.prev!) {
    const n = path.note;
    if (!n) continue;
    const next = result[result.length - 1];
    if (
      next &&
      ((n.id === next.id && edges[i + 1] === next.start) ||
        (!midi && n.midi === next.midi && next.start - edges[i + 1] < 0.045 && (next.onset ?? 1) < 0.25))
    ) {
      next.start = edges[i];
      next.onset = n.onset;
    } else
      result.push({
        ...n,
        start: edges[i],
        end: edges[i + 1],
        warning: conflicts.has(n) ? '多个声部重叠' : undefined,
      });
  }
  return result.reverse();
}

/** 只保留当前分段负责的时间范围，并衔接跨段持续的同音。 */
export function appendMelodySection(
  melody: MelodyNote[],
  section: readonly MelodyNote[],
  offset: number,
  from: number,
  to: number,
) {
  section.forEach((note) => {
    const start = Math.max(from, note.start + offset);
    const end = Math.min(to, note.end + offset);
    if (end <= start) return;
    const previous = melody[melody.length - 1];
    if (
      previous &&
      previous.midi === note.midi &&
      previous.end === from &&
      start === from &&
      note.start + offset < from
    ) {
      previous.end = end;
      return;
    }
    melody.push({ ...note, start, end });
  });
}

export function estimateGrid(samples: Float32Array): BeatGrid {
  const hop = Math.floor(SAMPLE_RATE / 100);
  const envelope: number[] = [];
  let previousEnergy = 0;
  for (let start = 0; start + hop <= samples.length; start += hop) {
    let energy = 0;
    for (let i = start; i < start + hop; i += 1) energy += samples[i] ** 2;
    const loudness = Math.log1p(100 * Math.sqrt(energy / hop));
    envelope.push(Math.max(0, loudness - previousEnergy));
    previousEnergy = loudness;
  }
  const fps = SAMPLE_RATE / hop;
  const peaks = envelope.map((value, index) =>
    value >= (envelope[index - 1] ?? 0) && value >= (envelope[index + 1] ?? 0) ? value : 0,
  );
  let bestTempo = 100;
  let bestScore = 0;
  for (let tempo = MIN_TEMPO; tempo <= MAX_TEMPO; tempo += 1) {
    const lag = Math.round((fps * 60) / tempo);
    let score = 0;
    for (let i = lag + 1; i < peaks.length; i += 1) {
      score += peaks[i] * Math.max(peaks[i - lag - 1], peaks[i - lag], peaks[i - lag + 1]);
    }
    score *= 1 - Math.abs(tempo - 110) / 440;
    if (score > bestScore) {
      bestTempo = tempo;
      bestScore = score;
    }
  }
  const beat = 60 / bestTempo;
  const period = Math.max(1, Math.round(beat * fps));
  const phases = new Float64Array(period);
  peaks.forEach((value, frame) => {
    const phase = Math.round((((frame / fps) % beat) / beat) * period) % period;
    phases[phase] += value;
  });
  let bestPhase = 0;
  phases.forEach((value, phase) => {
    if (value > phases[bestPhase]) bestPhase = phase;
  });
  const phaseSeconds = (bestPhase / period) * beat;
  const downbeats = [0, 0, 0, 0];
  peaks.forEach((value, frame) => {
    const relativeBeat = (frame / fps - phaseSeconds) / beat;
    const nearest = Math.round(relativeBeat);
    if (nearest >= 0 && Math.abs(relativeBeat - nearest) < 0.07) downbeats[nearest % 4] += value;
  });
  const firstBeat = phaseSeconds + downbeats.indexOf(Math.max(...downbeats)) * beat;
  return { tempo: bestTempo, firstBeat: Math.round(firstBeat * 100) / 100 };
}

export function estimateKey(notes: readonly MelodyNote[]): KeyName {
  const histogram = new Float64Array(12);
  for (const note of notes) histogram[note.midi % 12] += note.end - note.start;
  const major = [6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88];
  const minor = [6.33, 2.68, 3.52, 5.38, 2.6, 3.53, 2.54, 4.75, 3.98, 2.69, 3.34, 3.17];
  let best = 0;
  let score = -Infinity;
  KEYS.forEach((_key, tonic) => {
    const match = (profile: number[], root: number) => {
      const mean = profile.reduce((a, b) => a + b) / 12;
      return (
        profile.reduce((sum, w, i) => sum + (w - mean) * histogram[(i + root) % 12], 0) /
        Math.hypot(...profile.map((w) => w - mean))
      );
    };
    const candidate = Math.max(match(major, tonic), match(minor, tonic + 9));
    if (candidate > score) {
      best = tonic;
      score = candidate;
    }
  });
  return KEYS[best];
}
