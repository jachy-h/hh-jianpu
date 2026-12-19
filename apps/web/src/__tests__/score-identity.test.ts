import { describe, expect, it } from 'vitest';
import { clusterScores, normalizeScoreSource, scoreIdentityKey } from '../services/scoreIdentity';

const score = (
  id: string,
  overrides: Partial<{ title: string; source: string; createdAt: number; updatedAt: number; lastOpenedAt: number }> = {},
) => ({
  id,
  title: '同名曲谱',
  source: '1 2 3 4',
  createdAt: 10,
  updatedAt: 10,
  ...overrides,
});

describe('曲谱身份', () => {
  it('同名同谱文生成同一个归并键，换行差异被归一', () => {
    expect(scoreIdentityKey(score('a'))).toBe(scoreIdentityKey(score('b')));
    expect(normalizeScoreSource('1 2\r\n3 4')).toBe(normalizeScoreSource('1 2\n3 4'));
    expect(scoreIdentityKey(score('a', { source: '1 2\r\n3 4' })))
      .toBe(scoreIdentityKey(score('b', { source: '1 2\n3 4' })));
  });

  it('同名但谱文不同、同谱文但曲名不同都不归并', () => {
    expect(scoreIdentityKey(score('a', { source: '1 2 3 4' })))
      .not.toBe(scoreIdentityKey(score('b', { source: '5 6 7 1' })));
    expect(scoreIdentityKey(score('a', { title: 'A' })))
      .not.toBe(scoreIdentityKey(score('b', { title: 'B' })));
  });

  it('canonical 取创建最早的一条，同时间取 ID 字典序最小，别名指向它', () => {
    const result = clusterScores([
      score('score-b', { createdAt: 20, updatedAt: 30, lastOpenedAt: 90 }),
      score('score-a', { createdAt: 10, updatedAt: 40, lastOpenedAt: 50 }),
      score('score-c', { createdAt: 10, updatedAt: 20 }),
    ]);
    expect(result.kept).toHaveLength(1);
    expect(result.kept[0]).toMatchObject({ id: 'score-a', updatedAt: 40, lastOpenedAt: 90 });
    expect(result.aliases).toEqual({ 'score-b': 'score-a', 'score-c': 'score-a' });
    expect([...result.removedIds].sort()).toEqual(['score-b', 'score-c']);
  });

  it('已有别名对应的记录直接忽略，不重复参与归并', () => {
    const result = clusterScores([score('score-old'), score('score-new')], { 'score-old': 'score-new' });
    expect(result.kept.map(item => item.id)).toEqual(['score-new']);
    expect(result.removedIds).toEqual([]);
  });
});
