import {
  Accidental, Articulation, BarlineType, Beam, Curve, Dot, Formatter,
  ModifierPosition, Stave, StaveNote, StaveTie, SVGContext, VexFlow, Voice,
} from 'vexflow/core';
import { RUNNING_CAT_BOTTOM_SPACE } from '@hh-jianpu/score-view';
import { getBravuraFontStatus, loadBravuraFont } from '../../components/MusicSymbol/bravura';
import '../../components/MusicSymbol/MusicSymbol.css';
import type { StaffMeasure, StaffModel, StaffNote } from './model';
import { measureStaffTime, staffTimeX } from './time-layout';
import type { StaffLayoutMode, StaffTimeGeometry, StaffTimeSpacing } from './time-layout';

export async function loadStaffFonts(): Promise<void> {
  await loadBravuraFont();
  if (getBravuraFontStatus() !== 'ready') throw new Error('Bravura font failed to load');
  VexFlow.setFonts('Bravura');
  VexFlow.setTextFonts('Georgia');
}

interface MeasureDrawing {
  readonly measure: StaffMeasure;
  readonly notes: StaveNote[];
  readonly voice: Voice;
  readonly formatter: Formatter;
  readonly contentWidth: number;
  readonly beams: Beam[];
}

interface NoteDrawing {
  readonly note: StaveNote;
  readonly row: number;
  readonly context: SVGContext;
}

export interface StaffCursorRow {
  readonly mount: SVGGElement;
  readonly system: HTMLDivElement;
  readonly top: number;
  readonly bottom: number;
}

export interface StaffDrawing {
  readonly sourceTargets: Map<number, SVGElement[]>;
  readonly timeMeasures: ReadonlyMap<number, StaffTimeGeometry>;
  readonly cursorRows: readonly StaffCursorRow[];
}

const SIDE_MARGIN = 10;
const INK = '#273832';

function makeNote(item: StaffNote): StaveNote {
  const { vex, dotted } = item.duration;
  const note = new StaveNote({
    keys: [item.pitch?.key ?? 'b/4'],
    duration: `${vex}${dotted ? 'd' : ''}${item.pitch ? '' : 'r'}`,
    autoStem: true,
  });
  if (dotted) Dot.buildAndAttach([note], { all: true });
  if (item.accidental) note.addModifier(new Accidental(item.accidental), 0);
  if (item.short) note.addModifier(new Articulation('av').setPosition(ModifierPosition.ABOVE), 0);
  return note;
}

function makeMeasure(measure: StaffMeasure): MeasureDrawing {
  const notes = measure.notes.map(makeNote);
  const beams: Beam[] = [];
  let run: StaveNote[] = [];
  let previousGroup: number | undefined;
  const finishBeam = () => {
    if (run.length > 1 && run.some(note => !note.isRest())) beams.push(new Beam(run, true));
    run = [];
  };
  measure.notes.forEach((item, index) => {
    if (item.beamGroup === undefined || item.beamGroup !== previousGroup) finishBeam();
    if (item.beamGroup !== undefined) run.push(notes[index]);
    previousGroup = item.beamGroup;
  });
  finishBeam();
  const voice = new Voice(`${measure.meter.beats}/${measure.meter.beatValue}`).addTickables(notes);
  const formatter = new Formatter().joinVoices([voice]);
  const min = formatter.preCalculateMinTotalWidth([voice]);
  const contentWidth = Math.ceil(Math.max(min + 22, notes.length * 26 + 12, 65));
  return { measure, notes, voice, formatter, contentWidth, beams };
}

function makeStave(
  model: StaffModel,
  measure: StaffMeasure,
  rowStart: boolean,
  rowEnd: boolean,
  x: number,
  y: number,
  width: number,
): Stave {
  const stave = new Stave(x, y, width);
  const { original, meter } = measure;
  if (rowStart) stave.addClef('treble').addKeySignature(model.signature);
  if (measure === model.measures[0] || original.timeSignatureChange) {
    stave.addTimeSignature(`${meter.beats}/${meter.beatValue}`);
  }
  if (original.repeatStart && (rowStart || !model.measures[original.number - 2]?.original.combinedRepeat)) {
    stave.setBegBarType(BarlineType.REPEAT_BEGIN);
  } else if (!rowStart) stave.setBegBarType(BarlineType.NONE);
  if (original.combinedRepeat && !rowEnd) stave.setEndBarType(BarlineType.REPEAT_BOTH);
  else if (original.repeatEnd) stave.setEndBarType(BarlineType.REPEAT_END);
  else if (original.finalBarline) stave.setEndBarType(BarlineType.END);
  return stave;
}

function measureTimeSpacing(model: StaffModel, drawing: MeasureDrawing): StaffTimeSpacing {
  const probe = makeStave(model, drawing.measure, false, false, 0, 0, 1000);
  const notes = drawing.notes.map((note, index) => {
    const metrics = note.getMetrics();
    const head = note.getGlyphWidth() / 2;
    const degree = drawing.measure.notes[index].label;
    const flags = !note.isRest() && !note.hasBeam() && drawing.measure.notes[index].duration.ticks < 8 ? 9 : 0;
    return {
      left: Math.max(head + metrics.modLeftPx + metrics.leftDisplacedHeadPx, degree ? 15 : 0),
      right: Math.max(head + metrics.modRightPx + metrics.rightDisplacedHeadPx + flags, degree ? 7 : 0),
    };
  });
  return {
    measure: drawing.measure,
    notes,
    beforeNotes: drawing.measure.original.repeatStart
      ? new Stave(0, 0, 1000).setBegBarType(BarlineType.REPEAT_BEGIN).getNoteStartX() : 0,
    afterNotes: Math.max(3, 1000 - probe.getNoteEndX()),
  };
}

function alignTimeNotes(notes: readonly StaveNote[], stave: Stave, geometry: StaffTimeGeometry): void {
  notes.forEach((note, index) => {
    note.setStave(stave);
    const tick = note.getTickContext();
    const center = (note.getNoteHeadBeginX() + note.getNoteHeadEndX()) / 2;
    tick.setX(tick.getX() + staffTimeX(geometry, geometry.noteBeats[index]) - center);
  });
}

function drawDegree(context: SVGContext, item: StaffNote, x: number, y: number): SVGGElement | undefined {
  if (!item.label) return;
  const group = context.openGroup();
  group.classList.add('staff-degree');
  const accidental = item.degreeNote?.accidental;
  const prefix = accidental === 'sharp' ? '♯' : accidental === 'flat' ? '♭' : '';
  const octave = item.degreeNote?.octave ?? 0;
  context.setFont('system-ui', 15, 'bold');
  context.fillText(item.label, x - 5, y);
  if (prefix) {
    context.setFont('serif', 12);
    context.fillText(prefix, x - 14, y - 1);
  }
  for (let index = 0; index < Math.abs(octave); index++) {
    const dotY = octave > 0 ? y - 16 - index * 4 : y + 5 + index * 4;
    context.beginPath().arc(x, dotY, 1.4, 0, 2 * Math.PI, false);
    context.fill();
  }
  context.closeGroup();
  return group;
}

function drawConnectors(
  drawings: ReadonlyMap<number, NoteDrawing>,
  measures: readonly StaffMeasure[],
): void {
  const slurs = new Map<number, StaffNote[]>();
  for (const item of measures.flatMap(measure => measure.notes)) {
    if (item.slurGroup !== undefined) {
      const group = slurs.get(item.slurGroup) ?? [];
      group.push(item);
      slurs.set(item.slurGroup, group);
    }
    const start = item.tieFrom === undefined ? undefined : drawings.get(item.tieFrom);
    const end = drawings.get(item.id);
    if (!start || !end) continue;
    const drawTie = (context: SVGContext, firstNote?: StaveNote, lastNote?: StaveNote) => {
      new StaveTie({ firstNote, lastNote, firstIndexes: [0], lastIndexes: [0] })
        .setContext(context).draw();
    };
    if (start.row === end.row) drawTie(start.context, start.note, end.note);
    else {
      drawTie(start.context, start.note);
      drawTie(end.context, undefined, end.note);
    }
  }
  for (const group of slurs.values()) {
    if (group.length < 2 || group.slice(1).every((item, index) => item.tieFrom === group[index].id)) continue;
    const rows = new Map<number, NoteDrawing[]>();
    for (const item of group) {
      const drawing = drawings.get(item.id)!;
      const rowNotes = rows.get(drawing.row) ?? [];
      rowNotes.push(drawing);
      rows.set(drawing.row, rowNotes);
    }
    const firstRow = drawings.get(group[0].id)!.row;
    const lastRow = drawings.get(group[group.length - 1].id)!.row;
    for (const [row, rowNotes] of rows) {
      const first = row === firstRow ? rowNotes[0].note : undefined;
      const last = row === lastRow ? rowNotes[rowNotes.length - 1].note : undefined;
      if (!first && !last) {
        if (rowNotes.length > 1) new Curve(rowNotes[0].note, rowNotes[rowNotes.length - 1].note, {})
          .setContext(rowNotes[0].context).draw();
      } else {
        new Curve(first, last, {}).setContext(rowNotes[0].context).draw();
      }
    }
  }
}

export function drawStaff(
  host: HTMLDivElement,
  model: StaffModel,
  width: number,
  compare: boolean,
  mode: StaffLayoutMode,
): StaffDrawing {
  const measures = model.measures.map(makeMeasure);
  const sourceTargets = new Map<number, SVGElement[]>();
  const timeMeasures = new Map<number, StaffTimeGeometry>();
  const cursorRows: StaffCursorRow[] = [];
  const drawings = new Map<number, NoteDrawing>();
  const timeSpacing = mode === 'time' ? measures.map(drawing => measureTimeSpacing(model, drawing)) : null;
  const time = timeSpacing ? measureStaffTime(timeSpacing) : null;
  host.replaceChildren();
  let measureIndex = 0;
  let row = 0;
  while (measureIndex < measures.length) {
    const batch: { drawing: MeasureDrawing; minWidth: number; timeIndex: number }[] = [];
    let rowLead = 0;
    let used = 2 * SIDE_MARGIN + (time?.inset ?? 0);
    while (measureIndex < measures.length) {
      const drawing = measures[measureIndex];
      if (batch.length && (drawing.measure.original.lineBreakBefore
        || (time && drawing.measure.original.timeSignatureChange))) break;
      const probe = makeStave(model, drawing.measure, batch.length === 0, false, 0, 0, 1000);
      if (time && !batch.length) {
        const firstLeft = timeSpacing?.[measureIndex].notes[0]?.left ?? 0;
        rowLead = Math.max(0, Math.ceil(probe.getNoteStartX() + firstLeft + 6 - time.inset));
        used += rowLead;
      }
      const minWidth = time ? time.measures[measureIndex].duration * time.pixelsPerBeat
        : Math.ceil(drawing.contentWidth + probe.getNoteStartX() + 1000 - probe.getNoteEndX());
      if (batch.length && used + minWidth > width) break;
      batch.push({ drawing, minWidth, timeIndex: measureIndex });
      used += minWidth;
      measureIndex++;
    }
    const rowWidth = Math.max(used, width);
    const rowDiv = document.createElement('div');
    rowDiv.className = 'staff-system';
    host.append(rowDiv);
    const context = new SVGContext(rowDiv);
    const mockStave = new Stave(0, 0, rowWidth);
    const pitchYs = batch.flatMap(({ drawing }) => drawing.notes.map(note => note.setStave(mockStave).getYs()[0]));
    const staveY = Math.max(12, 32 - Math.min(...pitchYs));
    const degreeY = staveY + Math.max(mockStave.getYForLine(4) + 23, Math.max(...pitchYs) + 40);
    const scoreBottom = degreeY + (compare ? 13 : -12);
    context.resize(rowWidth, time ? scoreBottom + RUNNING_CAT_BOTTOM_SPACE + 3 : degreeY + (compare ? 18 : 0));
    context.setFillStyle(INK).setStrokeStyle(INK);
    let x = SIDE_MARGIN;
    const surplus = time ? 0 : rowWidth - used;
    for (const [index, { drawing, minWidth, timeIndex }] of batch.entries()) {
      const { measure, notes, voice, formatter, beams } = drawing;
      const measureWidth = minWidth + surplus * minWidth / (used - 2 * SIDE_MARGIN);
      const rowStart = index === 0;
      const rowEnd = index === batch.length - 1;
      const renderedWidth = measureWidth + (rowStart ? rowLead : 0) + (rowEnd ? time?.inset ?? 0 : 0);
      const stave = makeStave(model, measure, rowStart, rowEnd, x, staveY, renderedWidth);
      stave.setContext(context).draw();
      formatter.formatToStave([voice], stave);
      if (time) {
        const geometry: StaffTimeGeometry = {
          ...time.measures[timeIndex], row, pixelsPerBeat: time.pixelsPerBeat,
          originX: x + time.inset + (rowStart ? rowLead : 0),
        };
        timeMeasures.set(measure.original.number, geometry);
        alignTimeNotes(notes, stave, geometry);
      }
      voice.draw(context, stave);
      for (const beam of beams) beam.setContext(context).draw();
      notes.forEach((note, index) => {
        const item = measure.notes[index];
        drawings.set(item.id, { note, row, context });
        const svg = note.getSVGElement();
        svg?.classList.add('staff-note');
        const center = (note.getNoteHeadBeginX() + note.getNoteHeadEndX()) / 2;
        const degree = compare ? drawDegree(context, item, center, degreeY) : undefined;
        for (const sourceIndex of item.sourceIndices) {
          const targets = sourceTargets.get(sourceIndex) ?? [];
          if (svg) targets.push(svg);
          if (degree) targets.push(degree);
          sourceTargets.set(sourceIndex, targets);
        }
      });
      context.setFont('Georgia', 18, 'bold');
      for (const breath of measure.breaths) {
        const anchor = breath.after === undefined ? undefined : drawings.get(breath.after)?.note;
        const breathX = breath.side === 'start' ? stave.getNoteStartX() - 8
          : breath.side === 'end' ? x + renderedWidth - 7 : (anchor?.getNoteHeadEndX() ?? x) + 5;
        const breathY = Math.min(stave.getYForLine(0) - 5, (anchor?.getYs()[0] ?? Infinity) - 10);
        context.fillText('’', breathX, breathY);
      }
      x += renderedWidth;
    }
    if (time) {
      const mount = context.create('g');
      mount.classList.add('staff-cursor-layer');
      context.svg.append(mount);
      cursorRows.push({
        mount, system: rowDiv, top: Math.max(4, staveY + Math.min(mockStave.getYForLine(0), ...pitchYs) - 13),
        bottom: scoreBottom,
      });
    }
    row++;
  }
  drawConnectors(drawings, model.measures);
  for (const { mount } of cursorRows) mount.ownerSVGElement?.append(mount);
  return { sourceTargets, timeMeasures, cursorRows };
}
