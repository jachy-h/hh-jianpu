import { describe, expect, it } from 'vitest';
import { parse } from '@hh-jianpu/core';
import { communityTitleKey, prepareCommunityScore } from '../services/communityScores';

describe('community score publication', () => {
  it('normalizes names like the database uniqueness rule', () => {
    expect(communityTitleKey('  春风 ABC  ')).toBe('春风 abc');
    expect(communityTitleKey('É')).toBe('É');
  });

  it('updates the published title and keeps the original source intact', () => {
    const source = '---\nTitle: 茉莉花\n作曲：佚名\n---\nQ 1 2 3 4 |';
    const result = prepareCommunityScore(source, ' 茉莉花（合奏版） ');
    expect(result).not.toHaveProperty('error');
    if ('source' in result) {
      expect(parse(result.source).score?.metadata.title).toBe(result.title);
      expect(result.source).toContain('作曲：佚名');
    }
    expect(source).toContain('Title: 茉莉花\n');
  });

  it('adds a missing title and rejects empty, multiline, and oversized input', () => {
    expect(prepareCommunityScore('Q 1 2 3 4 |', '春风')).not.toHaveProperty('error');
    expect(prepareCommunityScore('Q 1 2 3 4 |', ' ')).toHaveProperty('error');
    expect(prepareCommunityScore('Q 1 2 3 4 |', '春\n风')).toHaveProperty('error');
    expect(prepareCommunityScore('谱'.repeat(45000), '春风')).toHaveProperty('error');
  });
});

describe('社区曲谱直达读取', () => {
  it('非法 ID 直接视为曲谱不存在，不请求社区服务', async () => {
    const { getCommunityScore } = await import('../services/communityScores');
    await expect(getCommunityScore('not-a-uuid')).resolves.toBeNull();
    await expect(getCommunityScore('score-1793498501856-2s9x65')).resolves.toBeNull();
  });
});
