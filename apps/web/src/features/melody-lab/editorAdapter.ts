import { KEY_SEMITONE_OFFSET, midiToNote, parse, scheduleNotes, type KeyName } from '@hh-jianpu/core';
import { quantize } from './rhythm';
import type { BeatGrid, MelodyNote } from './transcription';

const DURATIONS = [
  [720, '.'],
  [480, ''],
  [360, '/.'],
  [240, '/'],
  [120, '//'],
] as const;

export function makeDraft(notes: readonly MelodyNote[], grid: BeatGrid, key: KeyName, title: string) {
  const { events, warnings, bar } = quantize(notes, grid);
  if (!events.some((e) => e.midi !== null)) return null;
  const cues: { from: number; to: number; time: number; index: number }[] = [];
  const triplet = grid.step === 160;
  const meter = triplet ? bar / 160 + '/8' : (grid.meter ?? '4/4');
  const tempo = Math.round(grid.tempo * (triplet ? 1.5 : 1));
  const scale = triplet ? 1.5 : 1;
  let source = [
    '---',
    '标题: ' + title.replace(/[\r\n]+/g, ' '),
    '调号: ' + key,
    '拍号: ' + meter,
    '速度: ' + tempo,
    '不完整小节: 首尾',
    '---',
    'Q ',
  ].join('\n');
  let measures = 0;
  for (const event of events) {
    const note = notes[event.index];
    const p = note ? midiToNote(note.midi - KEY_SEMITONE_OFFSET[key]) : null;
    const symbol = p
      ? (p.accidental === 'sharp' ? '#' : '') +
        p.pitch +
        (p.octave >= 0 ? "'".repeat(p.octave) : ','.repeat(-p.octave))
      : '0';
    let carry = event.tieIn;
    for (let left = event.durationTicks * scale; left > 0;) {
      const [length, suffix] = DURATIONS.find(([size]) => size <= left)!;
      const token = carry && note ? '(' + symbol + suffix + ')' : symbol + suffix;
      const from = source.length;
      source += token + ' ';
      if (note) cues.push({ from, to: from + token.length, time: note.start, index: event.index });
      left -= length;
      carry = true;
    }
    if ((event.startTick + event.durationTicks) % bar === 0 || event === events[events.length - 1]) {
      measures++;
      source += measures % 4 === 0 ? '|\nQ ' : '| ';
    }
  }
  source = source.replace(/\nQ $/, '').trimEnd();
  const parsed = parse(source);
  const played = parsed.score ? scheduleNotes(parsed.score, tempo).filter((e) => e.frequency !== null) : [];
  const attacks = events.filter((e) => e.midi !== null && !e.tieIn);
  let error = parsed.errors[0]?.message ?? '';
  const seconds = scale / (tempo * 8);
  const lengths = new Map<number, number>();
  for (const e of events) lengths.set(e.index, (lengths.get(e.index) ?? 0) + e.durationTicks);
  attacks.forEach((e, i) => {
    const actual = played[i];
    if (
      !actual ||
      Math.abs(actual.frequency! - 440 * 2 ** ((e.midi! - 69) / 12)) > 0.01 ||
      Math.abs(actual.startTime - (e.startTick - events[0].startTick) * seconds) > 0.001 ||
      Math.abs(actual.duration - lengths.get(e.index)! * seconds) > 0.001
    ) {
      error ||=
        '第 ' +
        (Math.floor(e.startTick / bar) - Math.floor(events[0].startTick / bar) + 1) +
        ' 小节音高、起点或延音无法回读';
    }
  });
  if (played.length !== attacks.length) error ||= '回读音符数不一致';
  return { source, events, cues, measures, warnings, score: parsed.score, error, played, tempo, seconds };
}
