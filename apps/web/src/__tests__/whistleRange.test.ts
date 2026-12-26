import { describe, expect, it } from 'vitest';
import {
  createWhistleRangeResult, formatWhistleMissingNotes, formatWhistleRange,
} from '../utils/whistleRange';

describe('口哨音域覆盖测试', () => {
  it('没有稳定音高时没有结果', () => {
    expect(createWhistleRangeResult([])).toBeNull();
    expect(createWhistleRangeResult([Number.NaN, -1, 128, 61.5])).toBeNull();
  });

  it('去重排序并汇总最低、最高与覆盖范围内缺失的半音', () => {
    const result = createWhistleRangeResult([64, 60, 62, 60, 65, 62]);
    expect(result).toEqual({
      lowestMidi: 60,
      highestMidi: 65,
      coveredMidis: [60, 62, 64, 65],
      missingMidis: [61, 63],
    });
    if (!result) throw new Error('应生成口哨音域结果');
    expect(formatWhistleRange(result)).toBe('C4 – F4');
    expect(formatWhistleMissingNotes(result)).toBe('C♯4、D♯4');
  });

  it('只覆盖一个音时范围就是该音，没有中间缺口', () => {
    const result = createWhistleRangeResult([72]);
    expect(result).toEqual({ lowestMidi: 72, highestMidi: 72, coveredMidis: [72], missingMidis: [] });
    if (!result) throw new Error('应生成口哨音域结果');
    expect(formatWhistleRange(result)).toBe('C5 – C5');
    expect(formatWhistleMissingNotes(result)).toBe('');
  });

  it('连续覆盖时没有缺失半音', () => {
    const result = createWhistleRangeResult([60, 61, 62, 63]);
    expect(result).toEqual({ lowestMidi: 60, highestMidi: 63, coveredMidis: [60, 61, 62, 63], missingMidis: [] });
  });
});
