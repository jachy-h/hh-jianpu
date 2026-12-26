import { formatFollowPitch } from './instrumentFollow';

export interface WhistleRangeResult {
  readonly lowestMidi: number;
  readonly highestMidi: number;
  /** 本次稳定吹出的全部音高（升序、去重）。 */
  readonly coveredMidis: readonly number[];
  /** 最低与最高之间未检测到的半音。 */
  readonly missingMidis: readonly number[];
}

/** 汇总口哨音域测试中稳定覆盖的音高；没有记录时返回 null。 */
export function createWhistleRangeResult(midis: Iterable<number>): WhistleRangeResult | null {
  const covered = [...new Set(Array.from(midis).filter(midi => Number.isInteger(midi) && midi >= 0 && midi <= 127))]
    .sort((a, b) => a - b);
  if (covered.length === 0) return null;
  const lowestMidi = covered[0];
  const highestMidi = covered[covered.length - 1];
  const coveredSet = new Set(covered);
  const missingMidis: number[] = [];
  for (let midi = lowestMidi + 1; midi < highestMidi; midi += 1) {
    if (!coveredSet.has(midi)) missingMidis.push(midi);
  }
  return { lowestMidi, highestMidi, coveredMidis: covered, missingMidis };
}

export function formatWhistleRange(result: Pick<WhistleRangeResult, 'lowestMidi' | 'highestMidi'>): string {
  return `${formatFollowPitch(result.lowestMidi)} – ${formatFollowPitch(result.highestMidi)}`;
}

export function formatWhistleMissingNotes(result: Pick<WhistleRangeResult, 'missingMidis'>): string {
  return result.missingMidis.map(formatFollowPitch).join('、');
}
