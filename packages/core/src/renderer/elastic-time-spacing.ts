import type { TimeAnchor } from '../types/index.js';
import type { LayoutTuning } from './layout-tuning.js';

const BASE_PERCENTILE = 0.85;
const MAX_BASE_RATIO = 4.2;
const MIN_DISTANCE = 0.01;
const BEAT_EPSILON = 1e-8;
const SOLVER_STEPS = 32;

export interface TimeGroup {
  readonly beat: number;
  left: number;
  right: number;
}

interface MeasureSpacingInput {
  readonly startBeat: number;
  readonly duration: number;
  readonly beatUnit: number;
  readonly voices: readonly {
    readonly groups: readonly TimeGroup[];
    readonly repeatStart?: boolean;
    readonly repeatEnd?: boolean;
  }[];
}

interface Distance {
  readonly from: number;
  readonly to: number;
  readonly width: number;
}

interface BeatSpacing {
  readonly beats: readonly number[];
  readonly incoming: readonly Distance[][];
  readonly minimum: number;
  readonly length: number;
  readonly unit: number;
}

export interface ElasticMeasureSpacing {
  /** 锚点的 x 相对本小节首拍。 */
  readonly anchors: readonly TimeAnchor[];
  readonly inset: number;
  readonly endInset: number;
  readonly endAttachmentOffset: number;
  readonly width: number;
}

function earliestPositions(beats: readonly number[], incoming: readonly Distance[][], ratio: number): number[] {
  const positions = [0];
  for (let index = 1; index < beats.length; index++) {
    const ideal = ratio * (beats[index] - beats[index - 1]);
    let position = positions[index - 1] + Math.max(MIN_DISTANCE, ideal);
    for (const edge of incoming[index]) {
      position = Math.max(position, positions[edge.from] + edge.width);
    }
    positions.push(position);
  }
  return positions;
}

function measureBeats(start: number, end: number, unit: number, distances: readonly Distance[]): BeatSpacing[] {
  const beats: BeatSpacing[] = [];
  for (let index = 0; start + index * unit < end - BEAT_EPSILON; index++) {
    const from = start + index * unit;
    const to = Math.min(from + unit, end);
    const clipped: Distance[] = [];
    for (const edge of distances) {
      const left = Math.max(from, edge.from);
      const right = Math.min(to, edge.to);
      if (right <= left) continue;
      // 跨拍约束按覆盖时长分摊，所有分段的宽度加总仍满足原约束。
      clipped.push({ from: left, to: right, width: edge.width * (right - left) / (edge.to - edge.from) });
    }
    const points = [...new Set([from, to, ...clipped.flatMap(edge => [edge.from, edge.to])])].sort((a, b) => a - b);
    const indices = new Map(points.map((beat, i) => [beat, i]));
    const incoming = points.map<Distance[]>(() => []);
    for (const edge of clipped) {
      incoming[indices.get(edge.to)!].push({ ...edge, from: indices.get(edge.from)! });
    }
    const minimum = earliestPositions(points, incoming, 0)[points.length - 1];
    beats.push({ beats: points, incoming, minimum, length: to - from, unit });
  }
  return beats;
}

function allocateBeat(beat: BeatSpacing, width: number): number[] {
  const { beats, incoming, length } = beat;
  const idealRatio = width / length;
  const ideal = earliestPositions(beats, incoming, idealRatio);
  if (ideal[beats.length - 1] <= width + 1e-8) return beats.map(time => (time - beats[0]) * idealRatio);

  let lower = 0;
  let upper = idealRatio;
  let positions = earliestPositions(beats, incoming, lower);
  for (let iteration = 0; iteration < SOLVER_STEPS; iteration++) {
    const ratio = (lower + upper) / 2;
    const candidate = earliestPositions(beats, incoming, ratio);
    if (candidate[beats.length - 1] <= width) {
      lower = ratio;
      positions = candidate;
    } else {
      upper = ratio;
    }
  }
  const remaining = width - positions[beats.length - 1];
  return positions.map((x, index) => x + remaining * (beats[index] - beats[0]) / length);
}

/** 共享两个声部的拍点，并把避碰空间留在实际需要的拍内。 */
export function createElasticTimeSpacing(
  measures: readonly MeasureSpacingInput[],
  font: number,
  spacing: LayoutTuning['time']['spacing'],
  gap: number,
): ElasticMeasureSpacing[] {
  const defaultInset = font * spacing.minInset;
  const insets = measures.map(measure => Math.max(defaultInset, ...measure.voices.map(voice => {
    const first = voice.groups[0];
    if (!first || first.beat !== measure.startBeat) return 0;
    const padding = voice.repeatStart ? spacing.repeatPadding : spacing.insetPadding;
    return first.left + font * padding;
  })));
  const metrics = measures.map(({ startBeat, duration, beatUnit, voices }, index) => {
    const end = startBeat + duration;
    const inset = insets[index];
    const endInset = insets[index + 1] ?? defaultInset;
    const distances: Distance[] = [];
    let endAttachmentOffset = 0;
    let emptyWidth = inset;
    for (const [voiceIndex, voice] of voices.entries()) {
      const endPadding = font * (voice.repeatEnd ? spacing.repeatPadding : spacing.measureEndPadding);
      const last = voice.groups[voice.groups.length - 1];
      if (!last) continue;
      if (duration === 0) {
        emptyWidth = Math.max(emptyWidth, inset + last.right + endPadding);
      } else if (last.beat === end) {
        endAttachmentOffset = Math.max(endAttachmentOffset, endInset + last.right + endPadding);
      }
      const nextMeasure = measures[index + 1];
      const next = nextMeasure?.voices[voiceIndex]?.groups[0];
      const nextLeft = next && next.beat === nextMeasure?.startBeat ? next.left : 0;
      for (const [groupIndex, group] of voice.groups.entries()) {
        const following = voice.groups[groupIndex + 1];
        if (following) {
          distances.push({ from: group.beat, to: following.beat, width: group.right + gap + following.left });
        } else if (group.beat < end) {
          distances.push({ from: group.beat, to: end, width: group.right + Math.max(endInset + endPadding, nextLeft + gap) });
        }
      }
    }
    if (endAttachmentOffset > 0) {
      // 末尾零时值附件显示在小节线左侧，最后一个占拍符号仍须为它让位。
      for (const voice of voices) {
        const attachment = voice.groups[voice.groups.length - 1];
        const previous = voice.groups[voice.groups.length - 2];
        if (attachment?.beat === end && previous) {
          distances.push({ from: previous.beat, to: end, width: previous.right + gap + attachment.left + endAttachmentOffset });
        }
      }
    }
    return { startBeat, inset, endInset, endAttachmentOffset, emptyWidth, beats: measureBeats(startBeat, end, beatUnit, distances) };
  });
  const samples = metrics.flatMap(metric => metric.beats
    .filter(beat => Math.abs(beat.length - beat.unit) < BEAT_EPSILON)
    .map(beat => beat.minimum / beat.unit)).sort((a, b) => a - b);
  const eighthNoteWidth = Math.max(21.6, font * 0.65);
  const reference = samples.length < 2 ? 2 * (eighthNoteWidth + gap)
    : samples[Math.floor(BASE_PERCENTILE * (samples.length - 1))];
  const base = Math.max(font * spacing.minPixelsPerBeat, Math.min(font * MAX_BASE_RATIO, reference));

  return metrics.map(({ startBeat, inset, endInset, endAttachmentOffset, emptyWidth, beats }) => {
    const anchors: TimeAnchor[] = [{ beat: startBeat, x: 0 }];
    let x = 0;
    for (const beat of beats) {
      const width = Math.max(base * beat.length, beat.minimum);
      const positions = allocateBeat(beat, width);
      for (let index = 1; index < beat.beats.length; index++) {
        anchors.push({ beat: beat.beats[index], x: x + positions[index] });
      }
      x += width;
    }
    const width = beats.length > 0 ? x + inset - endInset : emptyWidth;
    return { anchors, inset, endInset, endAttachmentOffset, width };
  });
}
