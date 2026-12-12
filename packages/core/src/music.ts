import type { Measure, NoteElement, Score, TimeSignature, VoiceId } from './types/index.js';

/** 以四分音符为一拍计算时值；装饰音和换气不推进时间轴。 */
export function durationInBeats(note: NoteElement): number {
  if (note.type === 'breath' || (note.type === 'note' && note.isGrace)) return 0;
  return (4 / note.duration.base) * (2 - 1 / 2 ** note.duration.dots);
}

/** 是否消费歌词：普通发声音符且不属于前奏。 */
export function isLyricNote(note: NoteElement): boolean {
  return note.type === 'note' && !note.isGrace && note.introGroup === undefined;
}

/** 按小节顺序展开实际生效的拍号；没有变化标记的小节继承前一个。 */
export function getMeasureTimeSignatures(
  measures: readonly Measure[],
  initial: TimeSignature,
): TimeSignature[] {
  let current = initial;
  return measures.map(measure => {
    if (measure.timeSignatureChange) current = measure.timeSignatureChange;
    return current;
  });
}

export interface ScoreVoice {
  readonly id: VoiceId;
  readonly name: string;
  readonly measures: Measure[];
  readonly indexOffset: number;
}

/** 提供统一声部视图，主旋律不复制到第二份 AST。 */
export function getScoreVoices(score: Score): ScoreVoice[] {
  const names = score.metadata.custom?.['声部'];
  const name = (id: VoiceId, fallback: string): string =>
    names?.match(new RegExp(`(?:^|[,，])\\s*${id}=([^,，]+)`))?.[1].trim() || fallback;
  const upper: ScoreVoice = { id: 'upper', name: name('upper', '旋律'), measures: score.measures, indexOffset: 0 };
  return score.secondaryVoice ? [upper, { id: 'lower', name: name('lower', '伴奏'),
    measures: score.secondaryVoice.measures,
    indexOffset: score.measures.reduce((count, measure) => count + measure.notes.length, 0) }] : [upper];
}
