import type { PlaybackPosition } from '@hh-jianpu/core';
import type { StaffMeasure } from './model';

export type StaffLayoutMode = 'natural' | 'time';

interface NoteSpacing {
  readonly left: number;
  readonly right: number;
}

export interface StaffTimeSpacing {
  readonly measure: StaffMeasure;
  readonly notes: readonly NoteSpacing[];
  readonly beforeNotes: number;
  readonly afterNotes: number;
}

interface StaffTimeMeasure {
  readonly startBeat: number;
  readonly duration: number;
  readonly noteBeats: readonly number[];
}

export interface StaffTimeGeometry extends StaffTimeMeasure {
  readonly row: number;
  readonly originX: number;
  readonly pixelsPerBeat: number;
}

const NOTE_GAP = 6;
const TICKS_PER_BEAT = 8;
const MIN_PIXELS_PER_BEAT = 42;
const MIN_START_INSET = 16;

/** 为全曲选定能容纳最密集音符和小节线的统一比例。 */
export function measureStaffTime(spacing: readonly StaffTimeSpacing[]) {
  const inset = Math.max(MIN_START_INSET, ...spacing.map(({ notes, beforeNotes }) =>
    beforeNotes + (notes[0]?.left ?? 0) + NOTE_GAP));
  let startBeat = 0;
  let pixelsPerBeat = MIN_PIXELS_PER_BEAT;
  const measures = spacing.map(({ measure, notes, afterNotes }): StaffTimeMeasure => {
    let duration = 0;
    const noteBeats = measure.notes.map((note, index) => {
      const beat = duration;
      duration += note.duration.ticks / TICKS_PER_BEAT;
      const next = notes[index + 1];
      const required = notes[index].right + (next ? next.left : inset + afterNotes) + NOTE_GAP;
      pixelsPerBeat = Math.max(pixelsPerBeat, required / (duration - beat));
      return beat;
    });
    const timed = { startBeat, duration, noteBeats };
    startBeat += duration;
    return timed;
  });
  return { inset, pixelsPerBeat: Math.ceil(pixelsPerBeat), measures };
}

export function staffTimeX(geometry: StaffTimeGeometry, beatInMeasure: number): number {
  return geometry.originX + beatInMeasure * geometry.pixelsPerBeat;
}

export function resolveStaffTimeCursor(
  measures: ReadonlyMap<number, StaffTimeGeometry>,
  position: Pick<PlaybackPosition, 'measureNumber' | 'writtenBeat'>,
): { readonly row: number; readonly x: number } | null {
  const geometry = measures.get(position.measureNumber);
  if (!geometry || !Number.isFinite(position.writtenBeat)) return null;
  const beat = Math.max(0, Math.min(geometry.duration, position.writtenBeat - geometry.startBeat));
  return { row: geometry.row, x: staffTimeX(geometry, beat) };
}
