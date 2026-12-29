import { LAYERED_LAYOUT_CONFIG } from './config';
import { BEAT_EPSILON, getMeasureEvents } from './model';
import type {
  GlobalBeatSegment,
  GlobalDenseGroupUnit,
  GlobalEventUnit,
  GlobalMeasureLayout,
  GlobalScoreLayout,
  GlobalUnit,
  LayeredEvent,
  LayeredMeasure,
  LayeredScore,
} from './types';

/** 分层排版宽度公式：width = max(minWidth, baseWidth * durationBeats^k)。 */
export function widthForDuration(
  durationBeats: number,
  k: number,
  minWidth: number = LAYERED_LAYOUT_CONFIG.minWidth,
): number {
  const safeDuration = Math.max(0, durationBeats);
  return Math.max(minWidth, LAYERED_LAYOUT_CONFIG.baseWidth * Math.pow(safeDuration, k));
}

export function isDenseThirtySecondEvent(event: LayeredEvent): boolean {
  return event.kind === 'note'
    && event.underlines === 3
    && event.durationBeats <= LAYERED_LAYOUT_CONFIG.thirtySecondBeats + BEAT_EPSILON;
}

function createEventUnit(measure: LayeredMeasure, event: LayeredEvent, k: number): GlobalEventUnit {
  const minWidth = LAYERED_LAYOUT_CONFIG.minWidth;
  return {
    kind: 'event',
    id: `${measure.id}:${event.id}`,
    measureId: measure.id,
    event,
    events: [event],
    startBeat: event.startBeat,
    durationBeats: event.durationBeats,
    minWidth,
    width: widthForDuration(event.durationBeats, k, minWidth),
  };
}

function createDenseGroupUnit(
  measure: LayeredMeasure,
  events: readonly LayeredEvent[],
  k: number,
): GlobalDenseGroupUnit {
  const durationBeats = events.reduce((sum, event) => sum + event.durationBeats, 0);
  const minWidth = LAYERED_LAYOUT_CONFIG.denseGroupMinWidth;
  return {
    kind: 'dense-group',
    id: `${measure.id}:group-${events[0].id}`,
    measureId: measure.id,
    events,
    startBeat: events[0].startBeat,
    durationBeats,
    minWidth,
    width: widthForDuration(durationBeats, k, minWidth),
  };
}

/**
 * 将一小节事件归并为全局谱面的布局单元。
 * 连续的三十二分音符按半拍桶合并为密集组；其余音符、长音、附点与休止符各自成单元。
 */
export function buildMeasureUnits(
  measure: LayeredMeasure,
  events: readonly LayeredEvent[],
  k: number,
): readonly GlobalUnit[] {
  const sorted = [...events].sort((a, b) => a.startBeat - b.startBeat);
  const units: GlobalUnit[] = [];
  let index = 0;
  while (index < sorted.length) {
    const current = sorted[index];
    if (!isDenseThirtySecondEvent(current)) {
      units.push(createEventUnit(measure, current, k));
      index += 1;
      continue;
    }
    const localStart = current.startBeat - measure.startBeat;
    const bucketIndex = Math.floor((localStart + BEAT_EPSILON) / LAYERED_LAYOUT_CONFIG.denseGroupBeats);
    const bucketStart = measure.startBeat + bucketIndex * LAYERED_LAYOUT_CONFIG.denseGroupBeats;
    const bucketEnd = bucketStart + LAYERED_LAYOUT_CONFIG.denseGroupBeats;
    const group: LayeredEvent[] = [];
    while (index < sorted.length) {
      const next = sorted[index];
      if (!isDenseThirtySecondEvent(next)) break;
      if (next.startBeat < bucketStart - BEAT_EPSILON || next.startBeat >= bucketEnd - BEAT_EPSILON) break;
      group.push(next);
      index += 1;
    }
    if (group.length === 1) {
      units.push(createEventUnit(measure, group[0], k));
    } else {
      units.push(createDenseGroupUnit(measure, group, k));
    }
  }
  return units;
}

/**
 * 把绝对拍位映射到全局谱面内容区的横坐标。
 * 同一布局单元内按拍位线性插值，跨单元时按各自非线性宽度累计。
 */
export function mapMeasureBeatToX(
  measure: LayeredMeasure,
  units: readonly GlobalUnit[],
  absoluteBeat: number,
): number {
  const target = Math.min(measure.durationBeats, Math.max(0, absoluteBeat - measure.startBeat));
  let cursorX = 0;
  for (const unit of units) {
    const unitStart = unit.startBeat - measure.startBeat;
    const unitEnd = unitStart + unit.durationBeats;
    if (target <= unitEnd + BEAT_EPSILON) {
      const fraction = unit.durationBeats > 0
        ? Math.min(1, Math.max(0, (target - unitStart) / unit.durationBeats))
        : 0;
      return cursorX + unit.width * fraction;
    }
    cursorX += unit.width;
  }
  return cursorX;
}

/** 按逻辑拍生成每拍一段的进度条几何，段宽随非线性布局重排。 */
export function buildMeasureBeatSegments(
  measure: LayeredMeasure,
  units: readonly GlobalUnit[],
  contentWidth: number,
): readonly GlobalBeatSegment[] {
  const beatCount = Math.max(1, Math.round(measure.beatsPerBar));
  const beatLength = measure.durationBeats / beatCount;
  const gap = LAYERED_LAYOUT_CONFIG.beatSegmentGap;
  const minWidth = LAYERED_LAYOUT_CONFIG.beatSegmentMinWidth;
  return Array.from({ length: beatCount }, (_, index) => {
    const startBeat = measure.startBeat + index * beatLength;
    const endBeat = startBeat + beatLength;
    const startX = mapMeasureBeatToX(measure, units, startBeat);
    const endX = mapMeasureBeatToX(measure, units, endBeat);
    const left = startX + gap / 2;
    const rawWidth = Math.max(0, endX - startX - gap);
    const maxWidth = Math.max(2, contentWidth - left - 1);
    return {
      index,
      startBeat,
      endBeat,
      left,
      width: Math.min(Math.max(rawWidth, minWidth), maxWidth),
    };
  });
}

/** 计算完整全局谱面的非线性宽度布局。 */
export function buildGlobalScoreLayout(score: LayeredScore, k: number): GlobalScoreLayout {
  const measures: GlobalMeasureLayout[] = score.measures.map(measure => {
    const units = buildMeasureUnits(measure, getMeasureEvents(score, measure.id), k);
    const contentWidth = units.reduce((sum, unit) => sum + unit.width, 0);
    const paddingX = LAYERED_LAYOUT_CONFIG.measurePaddingX;
    return {
      measure,
      units,
      beatSegments: buildMeasureBeatSegments(measure, units, contentWidth),
      contentWidth,
      paddingX,
      width: contentWidth + paddingX * 2,
    };
  });
  return {
    k,
    measures,
    totalWidth: measures.reduce((sum, measure) => sum + measure.width, 0),
  };
}

export interface WidthComparison {
  readonly longBeats: number;
  readonly denseBeats: number;
  readonly longWidth: number;
  readonly denseWidth: number;
  readonly ratio: number;
  readonly linearLongWidth: number;
  readonly linearDenseWidth: number;
  readonly linearRatio: number;
  readonly totalWidth: number;
  readonly linearTotalWidth: number;
}

/** 底部设计说明用：比较当前 k 与线性 k=1.00 的长音/密集组宽度比。 */
export function getWidthComparison(score: LayeredScore, k: number): WidthComparison {
  const layout = buildGlobalScoreLayout(score, k);
  const linearLayout = buildGlobalScoreLayout(score, 1);
  const allUnits = layout.measures.flatMap(measure => measure.units);
  const denseUnit = allUnits.find((unit): unit is GlobalDenseGroupUnit => unit.kind === 'dense-group');
  const noteEvents = score.events.filter(event => event.kind === 'note');
  const longEvent = noteEvents.reduce<LayeredEvent | undefined>(
    (longest, event) => (!longest || event.durationBeats > longest.durationBeats ? event : longest),
    undefined,
  );
  const longBeats = longEvent?.durationBeats ?? 1;
  const denseBeats = denseUnit?.durationBeats ?? LAYERED_LAYOUT_CONFIG.denseGroupBeats;
  const longWidth = widthForDuration(longBeats, k, LAYERED_LAYOUT_CONFIG.minWidth);
  const denseWidth = widthForDuration(denseBeats, k, LAYERED_LAYOUT_CONFIG.denseGroupMinWidth);
  const linearLongWidth = widthForDuration(longBeats, 1, LAYERED_LAYOUT_CONFIG.minWidth);
  const linearDenseWidth = widthForDuration(denseBeats, 1, LAYERED_LAYOUT_CONFIG.denseGroupMinWidth);
  return {
    longBeats,
    denseBeats,
    longWidth,
    denseWidth,
    ratio: denseWidth > 0 ? longWidth / denseWidth : 0,
    linearLongWidth,
    linearDenseWidth,
    linearRatio: linearDenseWidth > 0 ? linearLongWidth / linearDenseWidth : 0,
    totalWidth: layout.totalWidth,
    linearTotalWidth: linearLayout.totalWidth,
  };
}
