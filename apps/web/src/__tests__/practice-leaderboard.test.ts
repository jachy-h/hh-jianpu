import { describe, expect, it } from 'vitest';
import {
  LEADERBOARD_BOARDS,
  LEADERBOARD_SCORE_MAX,
  LEADERBOARD_SCORE_MIN,
  clampLeaderboardScore,
  countBeats,
  formatBeatCount,
} from '../features/beat-visualizer-lab/scene3d/practice';

describe('练习拍数统计', () => {
  it('按整拍累计，拍内相位不重复计数', () => {
    expect(countBeats(0, 0)).toEqual({ cursor: 0, delta: 0 });
    expect(countBeats(0, 0.99)).toEqual({ cursor: 0, delta: 0 });
    expect(countBeats(0, 1)).toEqual({ cursor: 1, delta: 1 });
    expect(countBeats(1, 1.2)).toEqual({ cursor: 1, delta: 0 });
    expect(countBeats(1, 4.8)).toEqual({ cursor: 4, delta: 3 });
  });

  it('拍位置回退时只重置游标，不产生负数', () => {
    // 换拍号或停止会让位置回到小节起点，之前完成的拍仍要保留。
    expect(countBeats(12, 0)).toEqual({ cursor: 0, delta: 0 });
    expect(countBeats(12, 2.5)).toEqual({ cursor: 2, delta: 0 });
    expect(countBeats(2, 3)).toEqual({ cursor: 3, delta: 1 });
  });

  it('非法拍位置不改变游标', () => {
    expect(countBeats(5, Number.NaN)).toEqual({ cursor: 5, delta: 0 });
    expect(countBeats(5, Number.POSITIVE_INFINITY)).toEqual({ cursor: 5, delta: 0 });
    expect(countBeats(0, -3)).toEqual({ cursor: 0, delta: 0 });
  });
});

describe('排行榜分数', () => {
  it('收敛到小工具允许的 ±1,000,000 区间并取整', () => {
    expect(clampLeaderboardScore(1234.6)).toBe(1235);
    expect(clampLeaderboardScore(LEADERBOARD_SCORE_MAX + 1)).toBe(LEADERBOARD_SCORE_MAX);
    expect(clampLeaderboardScore(LEADERBOARD_SCORE_MIN - 1)).toBe(LEADERBOARD_SCORE_MIN);
    expect(clampLeaderboardScore(Number.NaN)).toBe(0);
  });

  it('两个榜位编号都在 1–5 范围内且互不重复', () => {
    const boards = LEADERBOARD_BOARDS.map((item) => item.board);
    expect(boards).toEqual([1, 2]);
    for (const board of boards) {
      expect(board).toBeGreaterThanOrEqual(1);
      expect(board).toBeLessThanOrEqual(5);
    }
  });
});

describe('拍数格式化', () => {
  it('使用千分位且不出现小数', () => {
    expect(formatBeatCount(0)).toBe('0');
    expect(formatBeatCount(999)).toBe('999');
    expect(formatBeatCount(1234.8)).toBe('1,234');
    expect(formatBeatCount(1_000_000)).toBe('1,000,000');
    expect(formatBeatCount(Number.NaN)).toBe('0');
    expect(formatBeatCount(-20)).toBe('0');
  });
});
