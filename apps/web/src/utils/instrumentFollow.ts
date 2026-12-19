import { KEY_SEMITONE_OFFSET, midiToNote, noteToAbsoluteMidi, parse, scheduleNotes, type KeyName, type Note, type Score } from '@hh-jianpu/core';

const PITCH_NAMES = ['C', 'C♯', 'D', 'D♯', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'A♯', 'B'];

export function formatFollowPitch(midi: number): string {
  return `${PITCH_NAMES[((midi % 12) + 12) % 12]}${Math.floor(midi / 12) - 1}`;
}

export type FollowNotation = Pick<Note, 'pitch' | 'octave' | 'accidental'>;

export function followNotation(midi: number, key: KeyName): FollowNotation {
  return midiToNote(midi - KEY_SEMITONE_OFFSET[key]);
}

export function followOctaveLabel(octave: number): string {
  if (octave === 0) return '中音';
  if (octave === -1) return '低音';
  if (octave === 1) return '高音';
  return `${octave < 0 ? '低' : '高'} ${Math.abs(octave)} 个八度`;
}

export function followAccidental(accidental: FollowNotation['accidental']): string {
  return accidental === 'sharp' ? '♯' : accidental === 'flat' ? '♭' : accidental === 'natural' ? '♮' : '';
}

export interface FollowPitch {
  readonly midi: number;
  readonly notation: FollowNotation;
}

export interface FollowNote extends FollowPitch {
  readonly index: number;
  readonly pitch: string;
}

export interface FollowFrame {
  readonly beat: number;
  readonly note: FollowNote | null;
}

interface SoundingNote {
  readonly start: number;
  readonly end: number;
  readonly note: FollowNote;
}

/** 复用实际发声事件；休止和断奏间隙不亮，长音继承播放器合并后的时值。 */
export function createFollowTimeline(score: Score): FollowFrame[] {
  const key = score.metadata.key;
  const events: SoundingNote[] = scheduleNotes(score).flatMap(event => {
    if (event.voiceId === 'lower' || event.frequency === null) return [];
    const start = Math.max(0, event.startBeat);
    const end = event.startBeat + (event.soundingDurationBeats ?? event.durationBeats);
    if (end <= start) return [];
    const midi = Math.round(69 + 12 * Math.log2(event.frequency / 440));
    const written = event.note.type === 'note' ? event.note : null;
    const notation = written && noteToAbsoluteMidi(written, KEY_SEMITONE_OFFSET[key]) === midi
      ? { pitch: written.pitch, octave: written.octave, accidental: written.accidental }
      : followNotation(midi, key);
    return [{
      start, end,
      note: { index: event.index, pitch: formatFollowPitch(midi), midi, notation },
    }];
  }).sort((a, b) => a.start - b.start);

  const boundaries = [...new Set(events.flatMap(({ start, end }) => [start, end]))].sort((a, b) => a - b);
  let next = 0;
  let active: SoundingNote[] = [];
  return boundaries.map(beat => {
    active = active.filter(event => event.end > beat);
    while (next < events.length && events[next].start <= beat) active.push(events[next++]);
    return { beat, note: active[active.length - 1]?.note ?? null };
  });
}

/** 查找当前实际播放拍点对应的音符，不累积页面计时误差。 */
export function findFollowNote(frames: readonly FollowFrame[], beat: number): FollowFrame['note'] {
  let low = 0;
  let high = frames.length;
  while (low < high) {
    const mid = (low + high) >>> 1;
    if (frames[mid].beat <= beat) low = mid + 1;
    else high = mid;
  }
  return frames[low - 1]?.note ?? null;
}

/** 仅接受有主旋律且可以调度的曲谱。 */
export function prepareFollowScore(source: string) {
  try {
    const { score, errors } = parse(source);
    if (score && score.measures.some(measure => measure.notes.some(note => note.type === 'note' && !note.isGrace))) {
      return { score, frames: createFollowTimeline(score), error: null };
    }
    return { score: null, frames: [], error: errors[0]?.message ?? '这份曲谱没有可试听的主旋律。' };
  } catch {
    return { score: null, frames: [], error: '这份曲谱无法播放，请选择其他曲谱。' };
  }
}
