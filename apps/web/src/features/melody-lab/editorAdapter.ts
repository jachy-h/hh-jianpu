import { KEY_SEMITONE_OFFSET, midiToNote, parse, scheduleNotes, type KeyName } from '@hh-jianpu/core';
import { restoreSource, type RestorableEvent } from './notation';
import { quantize } from './rhythm';
import type { BeatGrid, MelodyNote } from './transcription';

export function makeDraft(notes: readonly MelodyNote[], grid: BeatGrid, key: KeyName, title: string) {
  const { events, warnings, bar } = quantize(notes, grid);
  if (!events.some((e) => e.midi !== null)) return null;
  const triplet = grid.step === 160;
  const meter = triplet ? bar / 160 + '/8' : (grid.meter ?? '4/4');
  const tempo = Math.round(grid.tempo * (triplet ? 1.5 : 1));
  const scale = triplet ? 1.5 : 1;
  const header = [
    '---',
    '标题: ' + title.replace(/[\r\n]+/g, ' '),
    '调号: ' + key,
    '拍号: ' + meter,
    '速度: ' + tempo,
    '不完整小节: 首尾',
    '---',
    'Q ',
  ].join('\n');

  const symbol = (event: RestorableEvent) => {
    const note = notes[event.index];
    if (!note) return '0';
    const p = midiToNote(note.midi - KEY_SEMITONE_OFFSET[key]);
    return (
      (p.accidental === 'sharp' ? '#' : p.accidental === 'flat' ? 'b' : '') +
      p.pitch +
      (p.octave >= 0 ? "'".repeat(p.octave) : ','.repeat(-p.octave))
    );
  };

  const restored = restoreSource(events, {
    prefix: header,
    bar,
    meter,
    scale,
    symbol,
    cueTime: (event) => notes[event.index]?.start ?? 0,
  });
  const { source, cues, measures } = restored;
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
