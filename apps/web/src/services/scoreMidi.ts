import { getMeasureTimeSignatures, scheduleNotes, type ScheduledNote, type Score } from '@hh-jianpu/core';

const TICKS_PER_QUARTER = 480;

interface MidiEvent {
  tick: number;
  bytes: number[];
}

function variableLength(value: number): number[] {
  const bytes = [value & 0x7f];
  for (let remaining = value >>> 7; remaining; remaining >>>= 7) {
    bytes.unshift((remaining & 0x7f) | 0x80);
  }
  return bytes;
}

function writeTrack(events: MidiEvent[], endTick: number): number[] {
  const data: number[] = [];
  let previousTick = 0;
  // End a note before starting a new note at the same tick.
  events.sort((a, b) => a.tick - b.tick || a.bytes[0] - b.bytes[0]);
  for (const event of events) {
    data.push(...variableLength(event.tick - previousTick), ...event.bytes);
    previousTick = event.tick;
  }
  data.push(...variableLength(Math.max(endTick - previousTick, 0)), 0xff, 0x2f, 0);
  const size = data.length;
  return [0x4d, 0x54, 0x72, 0x6b, size >>> 24, (size >>> 16) & 255, (size >>> 8) & 255, size & 255]
    .concat(data);
}

/** Export the whole playback order, with written voices on separate MIDI tracks. */
export function encodeScoreMidi(score: Score, tempo: number): Uint8Array<ArrayBuffer> | null {
  const bpm = Number.isFinite(tempo) ? Math.max(4, tempo) : 120;
  const events = scheduleNotes(score, bpm);
  const notes = events.filter(event => event.frequency !== null);
  if (!notes.length) return null;

  // The scheduler can start grace notes before beat zero.
  const leadIn = -Math.min(0, notes[0].startBeat);
  const toTick = (beat: number) => Math.round((beat + leadIn) * TICKS_PER_QUARTER);
  const noteTracks: MidiEvent[][] = score.secondaryVoice ? [[], []] : [[]];
  const previousNotes = noteTracks.map(() => new Map<number, { start: number; off: MidiEvent }>());
  const micros = Math.max(1, Math.round(60_000_000 / bpm));
  const conductor: MidiEvent[] = [
    { tick: 0, bytes: [0xff, 0x51, 3, micros >>> 16, (micros >>> 8) & 255, micros & 255] },
  ];
  const meters = getMeasureTimeSignatures(score.measures, score.metadata.timeSignature);
  const meterByMeasure = new Map(score.measures.map((measure, index) => [measure.number, meters[index]]));
  let previousMeter = '';
  const addMeter = (tick: number, { beats, beatValue }: Score['metadata']['timeSignature']) => {
    const denominator = Math.log2(beatValue);
    const meter = `${beats}/${beatValue}`;
    if (meter === previousMeter || !Number.isInteger(denominator) || denominator < 0 || beats < 1 || beats > 255) return;
    conductor.push({ tick, bytes: [0xff, 0x58, 4, beats, denominator, 24, 8] });
    previousMeter = meter;
  };
  addMeter(0, meters[0] ?? score.metadata.timeSignature);

  let endTick = 0;
  const occurrences = new Map<number, ScheduledNote>();
  for (const event of events) {
    endTick = Math.max(endTick, toTick(event.startBeat + event.durationBeats));
    if (event.voiceId !== 'lower' && event.measureOccurrence !== undefined) {
      occurrences.set(event.measureOccurrence, event);
    }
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
    if (prior?.start === start) {
      prior.off.tick = Math.max(prior.off.tick, end);
      continue;
    }
    if (prior && prior.off.tick > start) prior.off.tick = start;
    const off = { tick: end, bytes: [0x80 | channel, pitch, 0] };
    noteTracks[channel].push({ tick: start, bytes: [0x90 | channel, pitch, 90] }, off);
    previousNotes[channel].set(pitch, { start, off });
  }
  if (noteTracks.every(events => events.length === 0)) return null;

  const tracks = [conductor, ...noteTracks].map(events => writeTrack(events, endTick));
  const header = [0x4d, 0x54, 0x68, 0x64, 0, 0, 0, 6, 0, 1, 0, tracks.length,
    TICKS_PER_QUARTER >>> 8, TICKS_PER_QUARTER & 255];
  return Uint8Array.from(header.concat(...tracks));
}
