import { KEY_SEMITONE_OFFSET, type Score, type KeyName } from '@hh-jianpu/core';
import { formatFollowPitch, type FollowFrame } from './instrumentFollow';
import type { FollowInstrumentKind } from './followInstruments';
import { createScoreFollowSteps } from './instrumentScoreFollow';
import { naturalHole } from './harmonicaFingering';

export function basePitch(key: KeyName) {
  return 60 + KEY_SEMITONE_OFFSET[key];
}

export function savedOctave(instrument: FollowInstrumentKind) {
  try {
    const value = Number(localStorage.getItem('follow.octave.' + instrument));
    return Number.isInteger(value) && value >= -1 && value <= 3 ? value : 0;
  } catch { return 0; }
}

export function describePitch(midi: number, instrument: string, holeShift = 0, key?: KeyName) {
  const hole = instrument === 'harmonica' && naturalHole(midi - holeShift);
  const pitch = key?.endsWith('b') && (midi - basePitch(key)) % 12 === 0
    ? key.replace('b', '♭') + (Math.floor(midi / 12) - 1) : formatFollowPitch(midi);
  return pitch + (hole ? ' · 第 ' + hole.hole + ' 孔' +
    (hole.breath === 'blow' ? '吹气' : '吸气') : '');
}

// Only the upper voice sounds in the follow player. Keep the parsed score immutable.
function transpose(score: Score, offset: number): Score {
  if (!offset) return score;
  return { ...score, measures: score.measures.map(measure => ({
    ...measure, notes: measure.notes.map(n => n.type === 'note' ? { ...n, octave: n.octave + offset } : n),
  })) };
}

export function octavePlan(source: Score | null, timeline: readonly FollowFrame[], offset: number,
  fixed: boolean, min: number, max: number, playable?: ReadonlySet<number>) {
  const shift = fixed ? 0 : 12 * offset;
  const display = fixed ? -offset : 0;
  function adjust<T extends {midi: number; notation: {octave: number}}>(n: T) {
    const midi = n.midi + shift;
    return { ...n, midi, pitch: formatFollowPitch(midi), notation: { ...n.notation, octave: n.notation.octave + display } };
  }
  const frames = timeline.map(f => ({ ...f, note: f.note && adjust(f.note) }));
  const all = source ? createScoreFollowSteps(source).map(adjust) : [];
  const skipped = new Set<number>();
  const steps = all.filter(n => {
    if (n.midi >= min && n.midi <= max && (!playable || playable.has(n.midi))) return true;
    skipped.add(n.index);
    return false;
  });
  return { score: source && transpose(source, display), playback: source && transpose(source, shift / 12),
    frames, steps, skipped, total: all.length };
}
