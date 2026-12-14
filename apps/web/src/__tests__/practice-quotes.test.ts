import { describe, expect, it } from 'vitest';
import { getPracticeQuote, PRACTICE_QUOTES } from '../practiceQuotes';

describe('练习结果海报短句配置', () => {
  it('每条短句都有中英文', () => {
    expect(PRACTICE_QUOTES.length).toBeGreaterThan(0);
    for (const [zh, en] of PRACTICE_QUOTES) {
      expect(zh.trim()).not.toBe('');
      expect(en.trim()).not.toBe('');
    }
  });

  it('同一录音 ID 每次挑到同一条短句', () => {
    expect(getPracticeQuote('clip-abc')).toBe(getPracticeQuote('clip-abc'));
    expect(PRACTICE_QUOTES).toContain(getPracticeQuote('clip-abc'));
  });
});
