import { KEY_SEMITONE_OFFSET, midiToNote, type KeyName } from '@hh-jianpu/core';

export const SAMPLE_RATE = 22050;
export const MIN_TEMPO = 55;
export const MAX_TEMPO = 210;
export const KEYS: readonly KeyName[] = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'];

export interface MelodyNote {
  midi: number;
  start: number;
  end: number;
  strength: number;
}

export interface BeatGrid {
  tempo: number;
  firstBeat: number;
}

export interface Transcription {
  notes: MelodyNote[];
  grid: BeatGrid;
  key: KeyName;
}

export type WorkerRequest = { samples: Float32Array; model?: ArrayBuffer };
export type WorkerResult =
  | { type: 'progress'; value: number }
  | { type: 'done'; result: Transcription }
  | { type: 'error'; message: string };

/** 从有重叠的候选音符中得到一条旋律，优先保留当前音以减少声部跳转。 */
export function selectMelody(candidates: MelodyNote[], duration: number): MelodyNote[] {
  const regions = Array.from({ length: Math.ceil(duration * 50) }, (): MelodyNote[] => []);
  for (const note of candidates) {
    if (note.midi < 48 || note.midi > 86 || note.strength < 0.27 || note.end - note.start < 0.07) continue;
    const first = Math.max(0, Math.round(note.start * 50));
    const end = Math.min(regions.length, Math.round(note.end * 50));
    for (let frame = first; frame < end; frame += 1) regions[frame].push(note);
  }
  const melody: MelodyNote[] = [];
  let previous: MelodyNote | undefined;
  let startFrame = 0;
  const finish = (frame: number) => {
    if (previous && frame - startFrame >= 4) {
      melody.push({ ...previous, start: startFrame / 50, end: Math.min(duration, frame / 50) });
    }
  };
  regions.forEach((notes, frame) => {
    const score = (note: MelodyNote) => note.strength
      + (note === previous ? 0.13 : 0)
      - Math.max(0, 57 - note.midi, note.midi - 81) * 0.016;
    const best = notes.reduce<MelodyNote | undefined>(
      (selected, note) => !selected || score(note) > score(selected) ? note : selected, undefined,
    );
    if (best === previous) return;
    finish(frame);
    previous = best;
    startFrame = frame;
  });
  finish(regions.length);
  return melody;
}

/** 只保留当前分段负责的时间范围，并衔接跨段持续的同音。 */
export function appendMelodySection(
  melody: MelodyNote[], section: readonly MelodyNote[], offset: number, from: number, to: number,
) {
  section.forEach(note => {
    const start = Math.max(from, note.start + offset);
    const end = Math.min(to, note.end + offset);
    if (end <= start) return;
    const previous = melody[melody.length - 1];
    if (previous && previous.midi === note.midi && previous.end === from && start === from
      && note.start + offset < from) {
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
    value >= (envelope[index - 1] ?? 0) && value >= (envelope[index + 1] ?? 0) ? value : 0);
  let bestTempo = 100;
  let bestScore = 0;
  for (let tempo = MIN_TEMPO; tempo <= MAX_TEMPO; tempo += 1) {
    const lag = Math.round(fps * 60 / tempo);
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
    const phase = Math.round(((frame / fps) % beat) / beat * period) % period;
    phases[phase] += value;
  });
  let bestPhase = 0;
  phases.forEach((value, phase) => {
    if (value > phases[bestPhase]) bestPhase = phase;
  });
  const phaseSeconds = bestPhase / period * beat;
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
  let best = 0;
  let score = -Infinity;
  KEYS.forEach((_key, tonic) => {
    const candidate = major.reduce((sum, weight, pitch) => sum + weight * histogram[(pitch + tonic) % 12], 0);
    if (candidate > score) {
      best = tonic;
      score = candidate;
    }
  });
  return KEYS[best];
}

type SourceCue = { from: number; to: number; time: number };
const MEASURE = 16;
const DURATIONS = [[4, ''], [3, '/.'], [2, '/'], [1, '//']] as const;

export function makeDraft(notes: readonly MelodyNote[], grid: BeatGrid, key: KeyName, title: string) {
  const tick = 15 / grid.tempo;
  const origin = grid.firstBeat - Math.ceil(grid.firstBeat / (tick * MEASURE)) * tick * MEASURE;
  const relativeTick = (seconds: number) => Math.round((seconds - origin) / tick);
  const leadingMeasures = Math.floor(relativeTick(notes[0]?.start ?? 0) / MEASURE);
  const snap = (seconds: number) => Math.max(0, relativeTick(seconds) - leadingMeasures * MEASURE);
  const cues: SourceCue[] = [];
  let source = ['---', '标题: ' + title.replace(/[\r\n]+/g, ' '), '调号: ' + key, '拍号: 4/4', '速度: ' + grid.tempo, '---', 'Q '].join('\n');
  let position = 0;
  let measures = 0;
  function emit(end: number, note?: MelodyNote) {
    const pitch = note ? midiToNote(note.midi - KEY_SEMITONE_OFFSET[key]) : null;
    const symbol = pitch
      ? (pitch.accidental === 'sharp' ? '#' : '') + pitch.pitch
        + (pitch.octave >= 0 ? "'".repeat(pitch.octave) : ','.repeat(-pitch.octave))
      : '0';
    let carry = false;
    while (position < end) {
      const available = Math.min(end - position, MEASURE - position % MEASURE);
      const [length, suffix] = DURATIONS.find(([value]) => value <= available) ?? DURATIONS[3];
      const token = note && carry && length === 4 ? '-' : symbol + suffix;
      const from = source.length;
      source += token + ' ';
      if (note) cues.push({ from, to: from + token.length, time: note.start });
      position += length;
      carry = true;
      if (position % MEASURE === 0) {
        measures += 1;
        source += measures % 4 === 0 ? '|\nQ ' : '| ';
      }
    }
  }
  notes.forEach((note, index) => {
    const start = Math.max(position, snap(note.start));
    const next = notes[index + 1];
    const end = next ? Math.min(snap(next.start), snap(note.end)) : snap(note.end);
    if (end <= start) return;
    emit(start);
    emit(end, note);
  });
  if (!cues.length) return null;
  emit(Math.ceil(position / MEASURE) * MEASURE);
  return { source: source.replace(/\nQ $/, '').trimEnd(), cues, measures };
}
