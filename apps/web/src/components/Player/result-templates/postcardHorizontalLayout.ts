import type { LineLayout, MeasureLayout } from '@hh-jianpu/core';

const PREFERRED_WIDTH_RATIO = 0.90;
const MAX_SPACING_FACTOR = 1.58;
const MAX_GAP_INCREASE = 24;

/** 只调整谱面坐标，使音符和歌词字形保持原比例。 */
export function centerPostcardLines(lines: LineLayout[], layoutWidth: number, scale: number): LineLayout[] {
  const measures = lines.flatMap(line => [...line.measures, ...(line.secondaryMeasures ?? [])]);
  if (!measures.length) return lines;

  const left = Math.min(...measures.map(measure => measure.x));
  const right = Math.max(...measures.map(measure => measure.x + measure.width));
  const occupiedWidth = right - left;
  if (occupiedWidth <= 0) return lines;

  let widestGap = 0;
  for (const measure of measures) {
    const positions = [measure.x, ...measure.notes.map(note => note.x), measure.x + measure.width]
      .sort((first, second) => first - second);
    for (let index = 1; index < positions.length; index++) {
      widestGap = Math.max(widestGap, positions[index] - positions[index - 1]);
    }
  }
  const spacingFactor = Math.max(1, Math.min(
    MAX_SPACING_FACTOR,
    layoutWidth * PREFERRED_WIDTH_RATIO / occupiedWidth,
    1 + MAX_GAP_INCREASE / (widestGap * scale),
  ));

  const center = (left + right) / 2;
  const mapX = (x: number) => layoutWidth / 2 + (x - center) * spacingFactor;
  const reposition = (measure: MeasureLayout): MeasureLayout => ({
    ...measure,
    x: mapX(measure.x),
    width: measure.width * spacingFactor,
    timeGeometry: measure.timeGeometry && {
      ...measure.timeGeometry,
      originX: mapX(measure.timeGeometry.originX),
      pixelsPerBeat: measure.timeGeometry.pixelsPerBeat * spacingFactor,
      anchors: measure.timeGeometry.anchors?.map(anchor => ({ ...anchor, x: mapX(anchor.x) })),
    },
    notes: measure.notes.map(note => ({ ...note, x: mapX(note.x) })),
    lyrics: measure.lyrics?.map(lyric => ({ ...lyric, x: mapX(lyric.x) })),
  });
  return lines.map(line => ({
    ...line,
    measures: line.measures.map(reposition),
    secondaryMeasures: line.secondaryMeasures?.map(reposition),
  }));
}
