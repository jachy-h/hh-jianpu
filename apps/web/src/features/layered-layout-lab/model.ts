import { LAYERED_COPY, LAYERED_LAYOUT_CONFIG, LAYERED_VIEW_MODES } from './config';
import type {
  BeatPosition,
  LayeredEvent,
  LayeredMeasure,
  LayeredScore,
  LayeredViewMode,
  MeasureBeatPosition,
} from './types';

export const BEAT_EPSILON = 1e-6;

const DEGREE_SEMITONES: Readonly<Record<number, number>> = {
  1: 0,
  2: 2,
  3: 4,
  4: 5,
  5: 7,
  6: 9,
  7: 11,
};

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export function eventEndBeat(event: LayeredEvent): number {
  return event.startBeat + event.durationBeats;
}

export function measureEndBeat(measure: LayeredMeasure): number {
  return measure.startBeat + measure.durationBeats;
}

export function getTotalBeats(score: LayeredScore): number {
  const last = score.measures[score.measures.length - 1];
  return last ? measureEndBeat(last) : 0;
}

export function getMeasureEvents(score: LayeredScore, measureId: string): readonly LayeredEvent[] {
  return score.events.filter(event => event.measureId === measureId);
}

export function findMeasureIndexForBeat(score: LayeredScore, beat: number): number {
  const measures = score.measures;
  if (measures.length === 0) return -1;
  const total = getTotalBeats(score);
  const safeBeat = clamp(Number.isFinite(beat) ? beat : 0, 0, total);
  for (let index = 0; index < measures.length; index++) {
    if (index === measures.length - 1) return index;
    if (safeBeat < measureEndBeat(measures[index]) - BEAT_EPSILON) return index;
  }
  return measures.length - 1;
}

function resolveEventAtBeat(
  events: readonly LayeredEvent[],
  absoluteBeat: number,
): { readonly index: number; readonly event: LayeredEvent; readonly eventLocalBeat: number } | null {
  if (events.length === 0) return null;
  for (let index = 0; index < events.length; index++) {
    const event = events[index];
    const end = eventEndBeat(event);
    if (absoluteBeat >= event.startBeat - BEAT_EPSILON && absoluteBeat < end - BEAT_EPSILON) {
      return { index, event, eventLocalBeat: clamp(absoluteBeat - event.startBeat, 0, event.durationBeats) };
    }
  }
  // 停在曲末或小节末端时，归到最后一个事件并夹在它的终点。
  const event = events[events.length - 1];
  return { index: events.length - 1, event, eventLocalBeat: event.durationBeats };
}

/** 解析指定小节内的拍位；拍位不在该小节范围内时返回 null。 */
export function resolveMeasureBeat(
  score: LayeredScore,
  measureIndex: number,
  beat: number,
): MeasureBeatPosition | null {
  const measure = score.measures[measureIndex];
  if (!measure) return null;
  const localRaw = beat - measure.startBeat;
  if (localRaw < -BEAT_EPSILON || localRaw > measure.durationBeats + BEAT_EPSILON) return null;
  const localBeat = clamp(localRaw, 0, measure.durationBeats);
  const absoluteBeat = measure.startBeat + localBeat;
  const events = getMeasureEvents(score, measure.id);
  const resolved = resolveEventAtBeat(events, absoluteBeat);
  if (!resolved) return null;
  return {
    beat: absoluteBeat,
    measure,
    measureIndex,
    localBeat,
    progress: measure.durationBeats > 0 ? localBeat / measure.durationBeats : 0,
    event: resolved.event,
    eventIndex: resolved.index,
    eventLocalBeat: resolved.eventLocalBeat,
    eventProgress: resolved.event.durationBeats > 0 ? resolved.eventLocalBeat / resolved.event.durationBeats : 0,
  };
}

/** 将全曲绝对拍位解析为小节、当前事件、剩余拍数等显示信息。 */
export function resolveBeatPosition(score: LayeredScore, beat: number): BeatPosition | null {
  const total = getTotalBeats(score);
  const measureIndex = findMeasureIndexForBeat(score, beat);
  const position = resolveMeasureBeat(score, measureIndex, clamp(beat, 0, total));
  if (!position) return null;
  return {
    ...position,
    measureLocalBeat: position.localBeat,
    measureProgress: position.progress,
  };
}

/** 找到某事件在当前小节中、按拍位定位的索引（不含端点）。 */
export function findEventIndexAtBeat(events: readonly LayeredEvent[], absoluteBeat: number): number {
  const resolved = resolveEventAtBeat(events, absoluteBeat);
  return resolved ? resolved.index : -1;
}

export function degreeToMidi(event: LayeredEvent): number | null {
  if (event.kind !== 'note' || event.degree === null) return null;
  const semitone = DEGREE_SEMITONES[event.degree];
  if (semitone === undefined) return null;
  return LAYERED_LAYOUT_CONFIG.baseMidi + event.octave * 12 + semitone;
}

export function midiToFrequency(midi: number): number {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

export function isLongNoteEvent(event: LayeredEvent): boolean {
  return event.kind === 'note'
    && event.durationBeats >= LAYERED_LAYOUT_CONFIG.longNoteMinBeats - BEAT_EPSILON;
}

/** 长音剩余拍数；非长音返回 null。 */
export function getLongNoteRemainingBeats(event: LayeredEvent, beat: number): number | null {
  if (!isLongNoteEvent(event)) return null;
  return clamp(eventEndBeat(event) - beat, 0, event.durationBeats);
}

/** 进入长音尾段（最后 18%）时返回 true。 */
export function isTailPhase(event: LayeredEvent, beat: number): boolean {
  if (!isLongNoteEvent(event)) return false;
  const end = eventEndBeat(event);
  const tailStart = event.startBeat + event.durationBeats * (1 - LAYERED_LAYOUT_CONFIG.tailRatio);
  return beat >= tailStart - BEAT_EPSILON && beat < end - BEAT_EPSILON;
}

/** 附点音符在主拍末尾的二次锚点拍位；无锚点返回 null。 */
export function getSecondaryAnchorBeat(event: LayeredEvent): number | null {
  if (!event.dotted) return null;
  const anchor = event.startBeat + LAYERED_LAYOUT_CONFIG.secondaryAnchorBeats;
  return anchor < eventEndBeat(event) - BEAT_EPSILON ? anchor : null;
}

/** 长音每条延时线所在的绝对拍位。 */
export function getExtensionDashBeats(event: LayeredEvent): readonly number[] {
  const count = event.extensionDashes ?? 0;
  return Array.from({ length: count }, (_, index) => event.startBeat + index + 1);
}

export function formatBeatValue(value: number, digits = 2): string {
  return value.toFixed(digits);
}

export function formatCompactBeats(value: number): string {
  return String(Number(value.toFixed(3)));
}

export function formatKValue(k: number): string {
  return k.toFixed(2);
}

export function eventDisplayText(event: LayeredEvent): string {
  if (event.kind === 'rest') return '0';
  return `${event.degree ?? '0'}${event.dotted ? '.' : ''}`;
}

export function describeEvent(event: LayeredEvent): string {
  const duration = `${formatCompactBeats(event.durationBeats)} 拍`;
  if (event.kind === 'rest') {
    return `${LAYERED_COPY.restLabel} ${duration}${event.breathAfter ? `，${LAYERED_COPY.breathPrompt}` : ''}`;
  }
  const parts = [`音级 ${event.degree ?? '-'}`, duration];
  if (event.underlines > 0) parts.push(`${event.underlines} 条减时线`);
  if (event.dotted) parts.push(LAYERED_COPY.dotLabel);
  if ((event.extensionDashes ?? 0) > 0) parts.push(`${LAYERED_COPY.longLabel} ${event.extensionDashes} 条`);
  return parts.join('，');
}

export function describeDenseGroup(events: readonly LayeredEvent[]): string {
  const digits = events.map(event => `${event.degree ?? 0}`).join('');
  return `${LAYERED_COPY.densityGroupLabel} ${digits}，${formatCompactBeats(events.reduce((sum, event) => sum + event.durationBeats, 0))} 拍`;
}

export function viewModeHint(view: LayeredViewMode): string {
  return LAYERED_VIEW_MODES.find(mode => mode.id === view)?.hint ?? '';
}
