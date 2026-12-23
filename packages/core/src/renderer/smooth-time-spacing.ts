import type { ElasticMeasureSpacing } from './elastic-time-spacing.js';

const TARGET_RATIO = 1.25;
const MAX_LINE_GROWTH = 0.15;
const MAX_MEASURE_GROWTH = 0.20;
const MAX_SPEED_FLOOR_RATIO = 1.10;
const SEARCH_STEPS = 30;
const EPSILON = 1e-8;

interface Segment {
  readonly duration: number;
  readonly speed: number;
}

function segmentsOf(measures: readonly ElasticMeasureSpacing[]): Segment[] {
  return measures.flatMap(({ anchors }) => anchors.slice(1).map((end, index) => {
    const start = anchors[index];
    const duration = end.beat - start.beat;
    return { duration, speed: (end.x - start.x) / duration };
  }));
}

function spanOf(measure: ElasticMeasureSpacing): number {
  return measure.anchors[measure.anchors.length - 1].x;
}

function speedChanges(speeds: readonly number[]) {
  let maximum = 1;
  let cost = 0;
  for (let index = 1; index < speeds.length; index++) {
    const ratio = Math.max(speeds[index] / speeds[index - 1], speeds[index - 1] / speeds[index]);
    maximum = Math.max(maximum, ratio);
    cost += Math.log(ratio) ** 2;
  }
  return { maximum, cost };
}

/** 同时满足最小段宽与相邻限速比所需的最小速度。 */
function minimumSpeeds(segments: readonly Segment[], ratio: number, floor: number): number[] {
  const speeds = segments.map(({ speed }) => Math.max(speed, floor));
  for (let index = 1; index < speeds.length; index++) {
    speeds[index] = Math.max(speeds[index], speeds[index - 1] / ratio);
  }
  for (let index = speeds.length - 2; index >= 0; index--) {
    speeds[index] = Math.max(speeds[index], speeds[index + 1] / ratio);
  }
  return speeds;
}

function fitSpeeds(
  segments: readonly Segment[],
  baseline: readonly ElasticMeasureSpacing[],
  lineBudget: number,
  referenceSpeed: number,
): number[] {
  const fits = (speeds: readonly number[]) => {
    let total = 0;
    let index = 0;
    for (const measure of baseline) {
      let span = 0;
      for (let point = 1; point < measure.anchors.length; point++, index++) {
        span += speeds[index] * segments[index].duration;
      }
      if (span > spanOf(measure) * (1 + MAX_MEASURE_GROWTH)) return false;
      total += span;
    }
    return total <= lineBudget;
  };

  const speeds = segments.map(segment => segment.speed);
  let lowerRatio = TARGET_RATIO;
  let upperRatio = Math.max(TARGET_RATIO, speedChanges(speeds).maximum);
  if (fits(minimumSpeeds(segments, lowerRatio, 0))) {
    upperRatio = lowerRatio;
  } else {
    for (let step = 0; step < SEARCH_STEPS; step++) {
      const ratio = (lowerRatio + upperRatio) / 2;
      if (fits(minimumSpeeds(segments, ratio, 0))) upperRatio = ratio;
      else lowerRatio = ratio;
    }
  }

  let lowerFloor = 0;
  let upperFloor = segments.reduce((max, segment) => Math.max(max, segment.speed), 0);
  upperFloor = Math.min(upperFloor, referenceSpeed * MAX_SPEED_FLOOR_RATIO);
  for (let step = 0; step < SEARCH_STEPS; step++) {
    const floor = (lowerFloor + upperFloor) / 2;
    if (fits(minimumSpeeds(segments, upperRatio, floor))) lowerFloor = floor;
    else upperFloor = floor;
  }
  const fitted = minimumSpeeds(segments, upperRatio, lowerFloor);
  return fits(fitted) ? fitted : speeds;
}

function smoothLine(
  baseline: readonly ElasticMeasureSpacing[],
  compact: readonly ElasticMeasureSpacing[] | undefined,
  usableWidth: number,
  referenceSpeed: number,
): readonly ElasticMeasureSpacing[] {
  // 空小节没有时长，且可能在同行造成横向跳跃。
  if (baseline.some(measure => measure.anchors.length < 2)) return baseline;
  const segments = segmentsOf(baseline);
  const current = speedChanges(segments.map(segment => segment.speed));
  if (current.cost <= EPSILON) return baseline;

  const span = baseline.reduce((sum, measure) => sum + spanOf(measure), 0);
  const lineWidth = baseline.reduce((sum, measure) => sum + measure.width, 0)
    + baseline[baseline.length - 1].endInset;
  const budget = span + Math.max(0, Math.min(usableWidth - lineWidth, span * MAX_LINE_GROWTH));
  let speeds = fitSpeeds(segments, baseline, budget, referenceSpeed);
  let revised = speedChanges(speeds);

  // 保留标签边界框和附件位置。紧凑方案只减少额外间隙。
  const sameGeometry = compact?.every((measure, index) => {
    const original = baseline[index];
    return measure.inset === original.inset && measure.endInset === original.endInset
      && measure.endAttachmentOffset === original.endAttachmentOffset
      && measure.anchors.length === original.anchors.length
      && measure.anchors.every((point, pointIndex) => point.beat === original.anchors[pointIndex].beat);
  });
  if (compact && sameGeometry && revised.maximum > TARGET_RATIO + EPSILON) {
    const minimum = segmentsOf(compact);
    if (minimum.every((segment, index) => segment.speed > 0 && segment.speed <= segments[index].speed + EPSILON)) {
      const compactSpeeds = fitSpeeds(minimum, baseline, budget, referenceSpeed);
      const changes = speedChanges(compactSpeeds);
      if (changes.maximum < revised.maximum && changes.cost < revised.cost
        && changes.maximum <= current.maximum + EPSILON && changes.cost < current.cost - EPSILON) {
        speeds = compactSpeeds;
        revised = changes;
      }
    }
  }
  if (revised.maximum > current.maximum + EPSILON || revised.cost >= current.cost - EPSILON) return baseline;

  let segmentIndex = 0;
  return baseline.map(measure => {
    let x = 0;
    const anchors = measure.anchors.map((point, index) => {
      if (index > 0) {
        x += speeds[segmentIndex] * segments[segmentIndex].duration;
        segmentIndex++;
      }
      return { beat: point.beat, x };
    });
    return { ...measure, anchors, width: measure.width + (x - spanOf(measure)) };
  });
}

function speedMoments(segments: readonly Segment[]) {
  let time = 0;
  let distance = 0;
  let square = 0;
  for (const { duration, speed } of segments) {
    time += duration;
    distance += speed * duration;
    square += speed ** 2 * duration;
  }
  // 变异系数的平方，与速度使用的单位无关。
  return { mean: distance / time, relativeVariance: square * time / (distance ** 2) - 1 };
}

/** 固定分行，只使用原有剩余宽度降低同行速度突变。 */
export function smoothTimeSpacing(
  baseline: readonly ElasticMeasureSpacing[],
  lines: readonly (readonly number[])[],
  usableWidth: number,
  compact?: readonly ElasticMeasureSpacing[],
): readonly ElasticMeasureSpacing[] {
  const segments = segmentsOf(baseline);
  if (!segments.length || segments.some(({ duration, speed }) => !(duration > 0 && speed > 0 && Number.isFinite(speed)))) {
    return baseline;
  }
  const original = speedMoments(segments);
  const adjusted = baseline.slice();
  for (const indices of lines) {
    if (!indices.length) continue;
    const line = smoothLine(indices.map(index => baseline[index]), compact && indices.map(index => compact[index]), usableWidth, original.mean);
    indices.forEach((index, i) => { adjusted[index] = line[i]; });
  }
  const revised = speedMoments(segmentsOf(adjusted));
  return revised.relativeVariance <= original.relativeVariance + EPSILON ? adjusted : baseline;
}
