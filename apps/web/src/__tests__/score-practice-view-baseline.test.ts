import { describe, expect, it, vi } from 'vitest';
import {
  SCORE_PRACTICE_BASELINES_KEY,
  readScorePracticeViewCount,
  recordScorePracticeView,
} from '../services/scorePracticeViewBaseline';
import { COMMUNITY_SCORE_PRACTICE_BASELINE_LIMIT } from '../communityScorePracticeConfig';
import { TestStorage } from './test-storage';

describe('社区单曲练习人数基准', () => {
  it('首次查看只保存基准，不显示变化；之后增长显示差值', () => {
    vi.stubGlobal('localStorage', new TestStorage());
    try {
      expect(recordScorePracticeView('score-a', 3)).toBeNull();
      expect(readScorePracticeViewCount('score-a')).toBe(3);
      expect(recordScorePracticeView('score-a', 3)).toBeNull();
      expect(recordScorePracticeView('score-a', 5)).toBe('比上次查看多 2 个账号练过');
      expect(readScorePracticeViewCount('score-a')).toBe(5);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('人数下降时只更新基准不提示增长，非法计数不写入', () => {
    vi.stubGlobal('localStorage', new TestStorage());
    try {
      recordScorePracticeView('score-a', 8);
      expect(recordScorePracticeView('score-a', 4)).toBeNull();
      expect(readScorePracticeViewCount('score-a')).toBe(4);
      expect(recordScorePracticeView('score-a', 6)).toBe('比上次查看多 2 个账号练过');
      expect(recordScorePracticeView('score-a', 0)).toBeNull();
      expect(recordScorePracticeView('', 5)).toBeNull();
      expect(recordScorePracticeView('score-a', -1)).toBeNull();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('存储不可用时返回 null 且不保存；最多保留限制条数', () => {
    const storage = new TestStorage();
    vi.stubGlobal('localStorage', storage);
    try {
      storage.failWritesFor = '*';
      expect(recordScorePracticeView('score-a', 2)).toBeNull();
      expect(storage.getItem(SCORE_PRACTICE_BASELINES_KEY)).toBeNull();
      storage.failWritesFor = null;

      for (let index = 0; index < COMMUNITY_SCORE_PRACTICE_BASELINE_LIMIT + 5; index += 1) {
        recordScorePracticeView(`score-${index}`, 1);
      }
      const saved = JSON.parse(storage.getItem(SCORE_PRACTICE_BASELINES_KEY) ?? '{}') as Record<string, number>;
      expect(Object.keys(saved)).toHaveLength(COMMUNITY_SCORE_PRACTICE_BASELINE_LIMIT);
      expect(saved['score-0']).toBeUndefined();
      expect(saved[`score-${COMMUNITY_SCORE_PRACTICE_BASELINE_LIMIT + 4}`]).toBe(1);
      // 重新查看已有曲谱会移动到淘汰队列末尾。
      recordScorePracticeView(`score-${COMMUNITY_SCORE_PRACTICE_BASELINE_LIMIT}`, 1);
      recordScorePracticeView('score-new', 1);
      expect(readScorePracticeViewCount(`score-${COMMUNITY_SCORE_PRACTICE_BASELINE_LIMIT}`)).toBe(1);
      expect(readScorePracticeViewCount('score-5')).toBeNull();
      expect(readScorePracticeViewCount(`score-${COMMUNITY_SCORE_PRACTICE_BASELINE_LIMIT + 1}`)).toBe(1);
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
