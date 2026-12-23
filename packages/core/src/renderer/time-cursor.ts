import type { ScoreLayout, TimeGeometry } from '../types/index.js';

/** 将原谱拍点转换为画布坐标。弹性间距在相邻锚点之间按时间插值。 */
export function timeXAt(time: TimeGeometry, writtenBeat: number): number {
  const beat = Math.max(time.startBeat, Math.min(writtenBeat, time.endBeat));
  const anchors = time.anchors;
  if (!anchors?.length) return time.originX + (beat - time.startBeat) * time.pixelsPerBeat;
  let left = 0;
  let right = anchors.length - 1;
  while (right - left > 1) {
    const middle = (left + right) >>> 1;
    if (anchors[middle].beat <= beat) left = middle;
    else right = middle;
  }
  const from = anchors[left];
  const to = anchors[right];
  if (beat <= from.beat) return from.x;
  if (beat >= to.beat) return to.x;
  return from.x + (to.x - from.x) * (beat - from.beat) / (to.beat - from.beat);
}

export interface TimeCursor {
  readonly lineIndex: number;
  readonly measureNumber: number;
  readonly x: number;
  readonly top: number;
  readonly bottom: number;
}

/** 根据原谱小节与拍点解析时值布局中的播放线。 */
export function resolveTimeCursor(layout: ScoreLayout, measureNumber: number, writtenBeat: number): TimeCursor | null {
  if (!Number.isFinite(writtenBeat)) return null;
  for (const [lineIndex, line] of layout.lines.entries()) {
    const measure = line.measures.find(item => item.measure.number === measureNumber);
    const time = measure?.timeGeometry;
    if (!time || time.endBeat <= time.startBeat || writtenBeat < time.startBeat - 1e-7 || writtenBeat > time.endBeat + 1e-7) continue;
    return { lineIndex, measureNumber, x: timeXAt(time, writtenBeat),
      top: line.y, bottom: line.y + line.height };
  }
  return null;
}
