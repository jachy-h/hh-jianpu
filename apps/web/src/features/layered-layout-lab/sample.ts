import { LAYERED_COPY, LAYERED_LAB_DEFAULTS } from './config';
import type { LayeredEvent, LayeredMeasure, LayeredScore, LayeredUnderlineCount } from './types';

const MEASURES: readonly LayeredMeasure[] = [
  {
    id: 'm1',
    number: 1,
    title: LAYERED_COPY.measureTitles.m1,
    hint: '四分音符与八分音符，减时线保留传统简谱语义。',
    startBeat: 0,
    durationBeats: 4,
    beatsPerBar: 4,
    beatUnit: 4,
  },
  {
    id: 'm2',
    number: 2,
    title: LAYERED_COPY.measureTitles.m2,
    hint: '两拍共 16 个三十二分音符，按半拍合并为 4 个密集组。',
    startBeat: 4,
    durationBeats: 4,
    beatsPerBar: 4,
    beatUnit: 4,
  },
  {
    id: 'm3',
    number: 3,
    title: LAYERED_COPY.measureTitles.m3,
    hint: '附点长度 1.5 拍，在主拍末尾（起点后 1 拍）给出二次锚点。',
    startBeat: 8,
    durationBeats: 4,
    beatsPerBar: 4,
    beatUnit: 4,
  },
  {
    id: 'm4',
    number: 4,
    title: LAYERED_COPY.measureTitles.m4,
    hint: '3 拍长音带两条延时线，随后休止 1 拍并提示换气。',
    startBeat: 12,
    durationBeats: 4,
    beatsPerBar: 4,
    beatUnit: 4,
  },
];

function event(
  id: string,
  measureId: string,
  startBeat: number,
  durationBeats: number,
  degree: number | null,
  underlines: LayeredUnderlineCount = 0,
  extra: Partial<LayeredEvent> = {},
): LayeredEvent {
  return {
    id,
    measureId,
    kind: degree === null ? 'rest' : 'note',
    degree,
    octave: 0,
    startBeat,
    durationBeats,
    underlines,
    ...extra,
  };
}

/** 第 2 小节：两拍共 16 个三十二分音符，随后两个四分音符。 */
function denseGroup(measureId: string, beatOffset: number, degrees: readonly number[], startIndex: number): LayeredEvent[] {
  return degrees.map((degree, index) => event(
    `${measureId}-s${startIndex + index}`,
    measureId,
    4 + beatOffset + index * 0.125,
    0.125,
    degree,
    3,
  ));
}

const EVENTS: readonly LayeredEvent[] = [
  // 第 1 小节：1 2/ 3/ 4 5/ 6/
  event('m1-1', 'm1', 0, 1, 1),
  event('m1-2', 'm1', 1, 0.5, 2, 1),
  event('m1-3', 'm1', 1.5, 0.5, 3, 1),
  event('m1-4', 'm1', 2, 1, 4),
  event('m1-5', 'm1', 3, 0.5, 5, 1),
  event('m1-6', 'm1', 3.5, 0.5, 6, 1),

  // 第 2 小节：3212 3212 5432 5432 1 5
  ...denseGroup('m2', 0, [3, 2, 1, 2], 1),
  ...denseGroup('m2', 0.5, [3, 2, 1, 2], 5),
  ...denseGroup('m2', 1, [5, 4, 3, 2], 9),
  ...denseGroup('m2', 1.5, [5, 4, 3, 2], 13),
  event('m2-q1', 'm2', 6, 1, 1),
  event('m2-q2', 'm2', 7, 1, 5),

  // 第 3 小节：5. 3/ 2. 3/
  event('m3-1', 'm3', 8, 1.5, 5, 0, { dotted: true }),
  event('m3-2', 'm3', 9.5, 0.5, 3, 1),
  event('m3-3', 'm3', 10, 1.5, 2, 0, { dotted: true }),
  event('m3-4', 'm3', 11.5, 0.5, 3, 1),

  // 第 4 小节：6 - - 0（换气）
  event('m4-1', 'm4', 12, 3, 6, 0, { extensionDashes: 2 }),
  event('m4-2', 'm4', 15, 1, null, 0, { breathAfter: true }),
];

export const LAYERED_SAMPLE_SCORE: LayeredScore = {
  title: '分层排版示例 · 4/4',
  bpm: LAYERED_LAB_DEFAULTS.bpm,
  beatUnit: 4,
  measures: MEASURES,
  events: EVENTS,
};
