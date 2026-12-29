import { describe, expect, it } from 'vitest';
import { activeNoteIndices, scheduleNotes } from '@hh-jianpu/core';
import { STAFF_SAMPLES } from '../staff-lab/config';
import { readStaffSource } from './model';

describe('staff lab conversion', () => {
  it('spells degrees using the key and places naturals inside a measure only as required', () => {
    const { model } = readStaffSource('调号: F\nQ 4 #4 #4 4 | 4, 7 1\' 1 |');
    expect(model?.measures.map(measure => measure.notes.map(note => [
      note.pitch?.key, note.accidental,
    ]))).toEqual([
      [['bb/4', undefined], ['b/4', 'n'], ['b/4', undefined], ['bb/4', 'b']],
      [['bb/3', undefined], ['e/5', undefined], ['f/5', undefined], ['f/4', undefined]],
    ]);
  });

  it('maps the extension events onto the same drawn note, then ties across a bar', () => {
    const { model } = readStaffSource('Q 0 0 1 - | - 2 3 4 |');
    expect(model?.measures[0].notes[2]).toMatchObject({
      duration: { vex: 'h' }, sourceIndices: [2, 3],
    });
    expect(model?.measures[1].notes[0]).toMatchObject({
      pitch: { key: 'c/4' }, sourceIndices: [4], tieFrom: 2,
    });
  });

  it('treats same-pitch bracketed continuation as a tie, not a slur', () => {
    const { model } = readStaffSource('Q 2 (2) 3 4 |');
    expect(model?.measures[0].notes[1]).toMatchObject({ tieGroup: 1, tieFrom: 0 });
    const mixed = readStaffSource('Q (1 2) 3 4 |');
    expect(mixed.model?.measures[0].notes[1].tieFrom).toBeUndefined();
  });

  it('keeps written repeat indices aligned with the playback events', () => {
    const { model } = readStaffSource('Q ||: 1 - 2 3 :|| 4 5 6 7 ||');
    expect(model).toBeDefined();
    const events = scheduleNotes(model!.score, undefined, { expandRepeats: true });
    const repeatIndex = activeNoteIndices(events, 5)[0];
    expect(repeatIndex).toBe(1);
    expect(model?.measures[0].notes[0].sourceIndices).toContain(repeatIndex);
  });

  it('converts all selected library samples with matching pitch and total time per bar', () => {
    expect(STAFF_SAMPLES).toHaveLength(5);
    for (const sample of STAFF_SAMPLES) {
      const { model, problem } = readStaffSource(sample.source);
      expect(problem, sample.name).toBeUndefined();
      const events = scheduleNotes(model!.score);
      for (const measure of model!.measures) {
        expect(measure.notes.reduce((sum, note) => sum + note.duration.ticks, 0))
          .toBe(measure.meter.beats * 32 / measure.meter.beatValue);
        for (const note of measure.notes) {
          const event = events.find(value => value.index === note.sourceIndices[0]);
          if (event?.frequency && note.pitch) {
            expect(69 + 12 * Math.log2(event.frequency / 440)).toBeCloseTo(note.pitch.midi);
          }
        }
      }
    }
  });

  it('supplies a clear error for unsupported ornaments and invalid input', () => {
    expect(readStaffSource('Q ~1 2 3 4 |').problem).toContain('波音');
    expect(readStaffSource('Q 1 |').problem).toContain('时值');
  });
});
