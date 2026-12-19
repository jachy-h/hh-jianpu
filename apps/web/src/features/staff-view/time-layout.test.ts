import { describe, expect, it } from 'vitest';
import { readStaffSource } from './model';
import { measureStaffTime, resolveStaffTimeCursor, staffTimeX } from './time-layout';
import type { StaffTimeGeometry } from './time-layout';

function measureSource(source: string) {
  const { model, problem } = readStaffSource(source);
  if (!model) throw new Error(problem);
  return measureStaffTime(model.measures.map(measure => ({
    measure, notes: measure.notes.map(() => ({ left: 10, right: 8 })),
    beforeNotes: 0, afterNotes: 3,
  })));
}

describe('staff time layout', () => {
  it('gives eighth notes, rests and a sustained note proportionate space', () => {
    const { measures, pixelsPerBeat } = measureSource('Q 1/ 2/ 0 3 - |');
    expect(measures).toEqual([{ startBeat: 0, duration: 4, noteBeats: [0, 0.5, 1, 2] }]);
    const geometry = { ...measures[0], pixelsPerBeat, originX: 60, row: 0 };
    expect(staffTimeX(geometry, 0.5) - staffTimeX(geometry, 0)).toBe(pixelsPerBeat / 2);
    expect(staffTimeX(geometry, 4) - staffTimeX(geometry, 2)).toBe(2 * pixelsPerBeat);
  });

  it('uses the same scale for different meters and increases it for the densest beat', () => {
    const dense = measureSource('Q 1 - - - | @6/8@ 1//2// 3/ 4 5 |');
    const simple = measureSource('Q 1 - - - | @6/8@ 1 2 3 |');
    expect(dense.measures[1]).toEqual({ startBeat: 4, duration: 3, noteBeats: [0, 0.25, 0.5, 1, 2] });
    expect(dense.pixelsPerBeat).toBeGreaterThan(simple.pixelsPerBeat);
  });

  it('positions the cursor continuously across barlines and returns it to the earlier row on repeats', () => {
    const { measures, pixelsPerBeat } = measureSource('Q ||: 1 2 3 4 :|| 5 6 7 1 |\nQ 1 2 3 4 |');
    const lookup = new Map<number, StaffTimeGeometry>([
      [1, { ...measures[0], pixelsPerBeat, originX: 60, row: 0 }],
      [2, { ...measures[1], pixelsPerBeat, originX: 60 + 4 * pixelsPerBeat, row: 0 }],
      [3, { ...measures[2], pixelsPerBeat, originX: 40, row: 1 }],
    ]);
    const lastPoint = resolveStaffTimeCursor(lookup, { measureNumber: 1, writtenBeat: 4 });
    expect(resolveStaffTimeCursor(lookup, { measureNumber: 2, writtenBeat: 4 })).toEqual(lastPoint);
    expect(resolveStaffTimeCursor(lookup, { measureNumber: 3, writtenBeat: 8 })).toEqual({ row: 1, x: 40 });
    expect(resolveStaffTimeCursor(lookup, { measureNumber: 1, writtenBeat: 0 })).toEqual({ row: 0, x: 60 });
  });
});
