import { midiToNote, scoreToSource, type Duration, type Measure, type Note, type TimeSignature } from '@hh-jianpu/core';
import { readMidi, type MidiNote } from './readMidi';

const UNITS_PER_QUARTER = 8;
const MAX_MEASURES = 2000;
const DURATIONS: { units: number; duration: Duration }[] = [
  { units: 12, duration: { base: 4, dots: 1 } },
  { units: 8, duration: { base: 4, dots: 0 } },
  { units: 6, duration: { base: 8, dots: 1 } },
  { units: 4, duration: { base: 8, dots: 0 } },
  { units: 3, duration: { base: 16, dots: 1 } },
  { units: 2, duration: { base: 16, dots: 0 } },
  { units: 1, duration: { base: 32, dots: 0 } },
];
const DEFAULT_METER: TimeSignature = { beats: 4, beatValue: 4 };

interface MeasureRange {
  readonly start: number;
  readonly end: number;
  readonly change?: TimeSignature;
}

/** Preserve two already-monophonic sources. For other files, fill up to two independent lines. */
function splitVoices(notes: MidiNote[]) {
  const bySource = new Map<number, MidiNote[]>();
  for (const note of notes) {
    const voice = bySource.get(note.voice);
    if (voice) voice.push(note);
    else bySource.set(note.voice, [note]);
  }
  const sources = [...bySource.entries()].sort(([a], [b]) => a - b).map(([, notes]) => notes);
  if (sources.length <= 2 && sources.every(voice => voice.every((note, index) => !index || voice[index - 1].end <= note.start))) {
    return { voices: sources, omitted: 0 };
  }

  const voices: [MidiNote[], MidiNote[]] = [[], []];
  let omitted = 0;
  for (const note of notes) {
    const voice = voices.find(voice => (voice[voice.length - 1]?.end ?? 0) <= note.start);
    if (voice) voice.push(note);
    else omitted++;
  }
  return { voices: voices.filter(voice => voice.length), omitted };
}

function buildMeasures(voice: MidiNote[], ranges: MeasureRange[]): Measure[] {
  let noteIndex = 0;
  let fragments: Note[] = [];
  return ranges.map(({ start, end, change }, index) => {
    const measure: Measure = {
      number: index + 1, notes: [], timeSignatureChange: change,
      lineBreakBefore: index % 4 === 0, finalBarline: index === ranges.length - 1,
    };
    for (let position = start; position < end;) {
      const note = voice[noteIndex];
      const sounding = note && note.start <= position;
      const until = Math.min(end, sounding ? note.end : note?.start ?? end);
      const pitch = sounding ? midiToNote(note.pitch) : null;
      while (position < until) {
        const remaining = until - position;
        // 延长线占一拍，可避免把长音拆为一串同音连线。
        if (pitch && position > note.start && remaining >= UNITS_PER_QUARTER
          && measure.notes.length > 0) {
          measure.notes.push({ type: 'tie', duration: { base: 4, dots: 0 } });
          position += UNITS_PER_QUARTER;
          continue;
        }
        const value = DURATIONS.find(value => value.units <= remaining)!;
        if (pitch) {
          const fragment: Note = { type: 'note', ...pitch, duration: value.duration, dot: value.duration.dots > 0 };
          measure.notes.push(fragment);
          fragments.push(fragment);
        } else {
          measure.notes.push({ type: 'rest', duration: value.duration });
        }
        position += value.units;
      }
      if (sounding && position === note.end) {
        if (fragments.length > 1) {
          for (const fragment of fragments) fragment.slurGroup = noteIndex + 1;
        }
        fragments = [];
        noteIndex++;
      }
    }
    return measure;
  });
}

export const isMidiScoreFile = (filename: string) => /\.midi?$/i.test(filename);

export function convertMidiToScore(buffer: ArrayBuffer, filename: string) {
  if (buffer.byteLength > 8 * 1024 * 1024) throw new Error('MIDI 文件超过 8 MB，请拆分后再导入。');
  const midi = readMidi(buffer);
  if (!midi.notes.length) throw new Error('MIDI 文件中没有可导入的旋律音符（打击乐通道已忽略）。');
  const toUnits = (tick: number) => Math.round(tick * UNITS_PER_QUARTER / midi.ticksPerQuarter);
  const notes = midi.notes.map(note => {
    const start = toUnits(note.start);
    return { ...note, start, end: Math.max(start + 1, toUnits(note.end)) };
  }).sort((a, b) => a.start - b.start || b.pitch - a.pitch);
  const { voices, omitted } = splitVoices(notes);
  const end = Math.max(...voices.map(voice => voice[voice.length - 1].end));
  const warnings: string[] = [];
  if (omitted) warnings.push(`已省略超出双声部容量的 ${omitted} 个音符`);

  const tempos = midi.tempos.sort((a, b) => a.tick - b.tick);
  const tempo = tempos.find(event => event.bpm > 0)?.bpm ?? 120;
  if (tempos.some(event => event.bpm !== tempo)) warnings.push('速度变化已统一为起始速度');

  const meterChanges = new Map<number, TimeSignature>();
  for (const { tick, beats, beatValue } of midi.meters) {
    if (beats >= 1 && beats <= 32 && [2, 4, 8, 16].includes(beatValue)) {
      meterChanges.set(toUnits(tick), { beats, beatValue });
    }
  }
  const initial = meterChanges.get(0) ?? DEFAULT_METER;
  const ranges: MeasureRange[] = [];
  let meter = initial;
  let appliedChanges = 0;
  for (let start = 0; start < end;) {
    if (ranges.length === MAX_MEASURES) throw new Error('MIDI 曲谱过长，请先拆成几个文件再导入。');
    const change = meterChanges.get(start);
    if (change) {
      meter = change;
      appliedChanges++;
    }
    const next = start + meter.beats * (UNITS_PER_QUARTER * 4 / meter.beatValue);
    ranges.push({ start, end: next, change: start ? change : undefined });
    start = next;
  }
  const relevantChanges = [...meterChanges.keys()].filter(tick => tick < end).length;
  if (appliedChanges < relevantChanges || midi.meters.some(({ beats, beatValue }) => (
    beats < 1 || beats > 32 || ![2, 4, 8, 16].includes(beatValue)
  ))) warnings.push('已略过无法对齐简谱小节的拍号变化');

  // MIDI track names are binary metadata; keep control characters out of the score header.
  // eslint-disable-next-line no-control-regex
  const title = (midi.title || filename.replace(/\.midi?$/i, '')).replace(/[\u0000-\u001f\u007f]/g, ' ').trim() || '未命名曲谱';
  const measures = buildMeasures(voices[0], ranges);
  const lower = voices[1];
  const source = scoreToSource({
    metadata: { title, key: 'C', tempo, timeSignature: initial },
    measures,
    ...(lower ? { secondaryVoice: { id: 'lower', measures: buildMeasures(lower, ranges) } } : {}),
  });
  return { title, source, warnings };
}
