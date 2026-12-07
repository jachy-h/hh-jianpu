import { describe, expect, it } from 'vitest';
import { PRACTICE_ENCOURAGEMENT_RANGES, practiceEncouragementForCount } from '../practiceConfig';

describe('练习次数鼓励语配置', () => {
  it.each([
    [1, 0],
    [3, 1],
    [10, 2],
    [30, 3],
    [100, 4],
  ])('次数 %i 使用对应的区间配置', (count, rangeIndex) => {
    const range = PRACTICE_ENCOURAGEMENT_RANGES[rangeIndex];
    expect(range.messages).toContain(practiceEncouragementForCount(count));
  });

  it('0 次没有鼓励语，区间覆盖从 1 到无限大', () => {
    expect(practiceEncouragementForCount(0)).toBe('');
    expect(PRACTICE_ENCOURAGEMENT_RANGES[0].min).toBe(1);
    expect(PRACTICE_ENCOURAGEMENT_RANGES[PRACTICE_ENCOURAGEMENT_RANGES.length - 1]?.max).toBeNull();
  });
});
