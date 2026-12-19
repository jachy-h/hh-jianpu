import type { LineLayout, MeasureLayout, NotePosition, ScoreLayout } from '@hh-jianpu/core';
import type { StaffModel } from './model';

export const STAFF_LANE_GAP = 12;
const STAFF_LANE_BASE = 140;
const STAFF_ONLY_GAP = 24;

export interface CombinedStaffRegion {
  readonly lineIndex: number;
  /** 五线谱行顶部（画布坐标）。 */
  readonly top: number;
  /** 预留给五线谱行的高度。 */
  readonly height: number;
  /** 简谱行顶部，供调试与测试核对。 */
  readonly jianpuTop: number;
}

function laneHeightForMeasures(model: StaffModel, measureNumbers: readonly number[], compare = false): number {
  const included = new Set(measureNumbers);
  let minMidi = Infinity;
  let maxMidi = -Infinity;
  for (const measure of model.measures) {
    if (!included.has(measure.original.number)) continue;
    for (const note of measure.notes) {
      if (!note.pitch) continue;
      minMidi = Math.min(minMidi, note.pitch.midi);
      maxMidi = Math.max(maxMidi, note.pitch.midi);
    }
  }
  const compareExtra = compare ? 30 : 0;
  if (!Number.isFinite(minMidi)) return STAFF_LANE_BASE + compareExtra;
  const extra = Math.max(0, 60 - minMidi, maxMidi - 80) * 4;
  return Math.max(STAFF_LANE_BASE, STAFF_LANE_BASE - 30 + extra) + compareExtra;
}

/** 把共享的时值简谱布局纵向扩展，在每行上方预留对齐的五线谱行。 */
export function applyCombinedLayout(base: ScoreLayout, model: StaffModel, compare = false): ScoreLayout {
  const noteMap = new WeakMap<NotePosition, NotePosition>();
  let accumulated = 0;
  const lines: LineLayout[] = base.lines.map((line) => {
    const measureNumbers = line.measures.map(measure => measure.measure.number);
    const delta = laneHeightForMeasures(model, measureNumbers, compare) + STAFF_LANE_GAP;
    const staffTop = line.y + accumulated;
    const jianpuShift = accumulated + delta;
    const shiftMeasures = (measures: readonly MeasureLayout[]): MeasureLayout[] => measures.map(measure => ({
      ...measure,
      y: measure.y + jianpuShift,
      notes: measure.notes.map(note => {
        const shifted = { ...note, y: note.y + jianpuShift };
        noteMap.set(note, shifted);
        return shifted;
      }),
      lyrics: measure.lyrics?.map(lyric => ({ ...lyric, y: lyric.y + jianpuShift })),
    }));
    accumulated += delta;
    return {
      ...line,
      y: staffTop,
      height: line.height + delta,
      measures: shiftMeasures(line.measures),
      secondaryMeasures: line.secondaryMeasures ? shiftMeasures(line.secondaryMeasures) : undefined,
    };
  });
  const allNotes = base.allNotes.map(note => noteMap.get(note) ?? note);
  return {
    width: base.width,
    height: base.height + accumulated,
    lines,
    allNotes,
  };
}

/** 单独显示五线谱时复用同一行高与横向时值坐标，不预留简谱行。 */
export function applyStaffOnlyLayout(base: ScoreLayout, model: StaffModel, compare = false): ScoreLayout {
  const noteMap = new WeakMap<NotePosition, NotePosition>();
  let accumulated = 0;
  const lines: LineLayout[] = base.lines.map((line) => {
    const measureNumbers = line.measures.map(measure => measure.measure.number);
    const laneHeight = laneHeightForMeasures(model, measureNumbers, compare);
    const lineY = base.lines[0].y + accumulated;
    const shift = lineY - line.y;
    const shiftMeasures = (measures: readonly MeasureLayout[]): MeasureLayout[] => measures.map(measure => ({
      ...measure,
      y: measure.y + shift,
      notes: measure.notes.map(note => {
        const shifted = { ...note, y: note.y + shift };
        noteMap.set(note, shifted);
        return shifted;
      }),
      lyrics: measure.lyrics?.map(lyric => ({ ...lyric, y: lyric.y + shift })),
    }));
    accumulated += laneHeight + STAFF_ONLY_GAP;
    return {
      ...line,
      y: lineY,
      height: laneHeight,
      measures: shiftMeasures(line.measures),
      secondaryMeasures: line.secondaryMeasures ? shiftMeasures(line.secondaryMeasures) : undefined,
    };
  });
  return {
    width: base.width,
    height: base.lines.length ? accumulated - STAFF_ONLY_GAP + base.lines[0].y : base.height,
    lines,
    allNotes: base.allNotes.map(note => noteMap.get(note) ?? note),
  };
}

export function combinedStaffRegions(layout: ScoreLayout, model: StaffModel, compare = false): CombinedStaffRegion[] {
  return layout.lines.map((line, lineIndex) => {
    const height = laneHeightForMeasures(model, line.measures.map(measure => measure.measure.number), compare);
    return {
      lineIndex,
      top: line.y,
      height,
      jianpuTop: line.y + height + STAFF_LANE_GAP,
    };
  });
}

/** 计算某条简谱行里每个五线谱音符应对齐到的横向坐标。 */
export function combinedStaffNoteX(
  measure: MeasureLayout,
  beatInMeasure: number,
): number | undefined {
  const time = measure.timeGeometry;
  if (!time) return undefined;
  return time.originX + beatInMeasure * time.pixelsPerBeat;
}

export function combinedStaffTargetForLayout(
  layout: ScoreLayout,
  measureNumber: number,
  beatInMeasure: number,
): number | undefined {
  for (const line of layout.lines) {
    const measure = line.measures.find(item => item.measure.number === measureNumber);
    if (measure) return combinedStaffNoteX(measure, beatInMeasure);
  }
  return undefined;
}
