import { degreeToMidi } from './model';
import type { LayeredEvent } from './types';

export interface BeatAnchor {
  readonly beat: number;
  readonly time: number;
  readonly bpm: number;
}

export interface MelodyNotePlan {
  readonly eventId: string;
  readonly midi: number;
  readonly when: number;
  readonly durationSeconds: number;
  readonly remainingBeats: number;
  readonly clipped: boolean;
}

export interface MetronomeClickPlan {
  readonly beat: number;
  readonly beatInMeasure: number;
  readonly downbeat: boolean;
  readonly when: number;
}

const EPSILON = 1e-6;

/** 所有音频事件都从同一个时钟锚点换算绝对时间：when = time + (beat - beat) * 60 / bpm。 */
export function beatToTime(beat: number, anchor: BeatAnchor): number {
  return anchor.time + (beat - anchor.beat) * 60 / anchor.bpm;
}

/** 从时钟当前拍位开始，生成尚未结束的旋律事件；跨拍长音被裁成当前剩余时值。 */
export function buildMelodyPlan(
  events: readonly LayeredEvent[],
  anchor: BeatAnchor,
): readonly MelodyNotePlan[] {
  const secondsPerBeat = 60 / anchor.bpm;
  const plan: (MelodyNotePlan & { readonly order: number })[] = [];
  events.forEach((event, order) => {
    if (event.kind !== 'note') return;
    const midi = degreeToMidi(event);
    if (midi === null) return;
    const eventEnd = event.startBeat + event.durationBeats;
    if (eventEnd <= anchor.beat + EPSILON) return;
    const effectiveStart = Math.max(event.startBeat, anchor.beat);
    const remainingBeats = eventEnd - effectiveStart;
    if (remainingBeats <= EPSILON) return;
    plan.push({
      eventId: event.id,
      midi,
      when: beatToTime(effectiveStart, anchor),
      durationSeconds: remainingBeats * secondsPerBeat,
      remainingBeats,
      clipped: effectiveStart > event.startBeat + EPSILON,
      order,
    });
  });
  plan.sort((a, b) => a.when - b.when || a.order - b.order);
  return plan.map(item => ({
    eventId: item.eventId,
    midi: item.midi,
    when: item.when,
    durationSeconds: item.durationSeconds,
    remainingBeats: item.remainingBeats,
    clipped: item.clipped,
  }));
}

/** 从当前拍位之后（含当前整拍）生成节拍器拍点，首拍为重音。 */
export function buildMetronomePlan(
  anchor: BeatAnchor,
  totalBeats: number,
  beatsPerBar: number,
): readonly MetronomeClickPlan[] {
  const safeBeatsPerBar = Math.max(1, Math.round(beatsPerBar));
  const firstBeat = Math.max(0, Math.ceil(anchor.beat - EPSILON));
  const plan: MetronomeClickPlan[] = [];
  for (let beat = firstBeat; beat < totalBeats - EPSILON; beat += 1) {
    const beatInMeasure = ((beat % safeBeatsPerBar) + safeBeatsPerBar) % safeBeatsPerBar + 1;
    plan.push({
      beat,
      beatInMeasure,
      downbeat: beatInMeasure === 1,
      when: beatToTime(beat, anchor),
    });
  }
  return plan;
}
