import { describe, expect, it } from 'vitest';
import { parse } from '@hh-jianpu/core';
import {
  communityTitleKey, deleteCommunityScore, formatCommunityTagsInput, parseCommunityAccountProfile,
  parseCommunityPracticeSharing, parseCommunityTagSearchResults, parseCommunityTags,
  parseMyCommunityScoreRows, prepareCommunityScore, updateCommunityAvatarUrl,
} from '../services/communityScores';
import {
  formatCommunitySharerName, formatDeleteScorePrompt, formatLastPracticed, formatPracticeDuration,
  formatPracticeSharingStats,
} from '../communityScoresConfig';

describe('community score publication', () => {
  it('normalizes names like the database uniqueness rule', () => {
    expect(communityTitleKey('  春风 ABC  ')).toBe('春风 abc');
    expect(communityTitleKey('É')).toBe('É');
  });

  it('keeps the original source intact and stores the share title separately', () => {
    const source = '---\nTitle: 茉莉花\n作曲：佚名\n---\nQ 1 2 3 4 |';
    const result = prepareCommunityScore(source, ' 茉莉花（合奏版） ');
    expect(result).not.toHaveProperty('error');
    if ('source' in result) {
      expect(result.title).toBe('茉莉花（合奏版）');
      expect(result.source).toBe(source);
      expect(parse(result.source).score?.metadata.title).toBe('茉莉花');
      expect(result.source).toContain('作曲：佚名');
    }
    expect(source).toContain('Title: 茉莉花\n');
    // 未内嵌标题的源码也可发布，分享标题不会写回原文。
    const bare = prepareCommunityScore('Q 1 2 3 4 |', '春风');
    expect(bare).toMatchObject({ title: '春风', source: 'Q 1 2 3 4 |' });
  });

  it('adds a missing title and rejects empty, multiline, and oversized input', () => {
    expect(prepareCommunityScore('Q 1 2 3 4 |', '春风')).not.toHaveProperty('error');
    expect(prepareCommunityScore('Q 1 2 3 4 |', ' ')).toHaveProperty('error');
    expect(prepareCommunityScore('Q 1 2 3 4 |', '春\n风')).toHaveProperty('error');
    expect(prepareCommunityScore('谱'.repeat(45000), '春风')).toHaveProperty('error');
  });
});

describe('社区曲谱分享人展示', () => {
  it('优先显示昵称，空值或缺失时回退匿名分享', () => {
    expect(formatCommunitySharerName(' 小星星 ')).toBe('小星星');
    expect(formatCommunitySharerName('')).toBe('匿名分享');
    expect(formatCommunitySharerName('   ')).toBe('匿名分享');
    expect(formatCommunitySharerName(null)).toBe('匿名分享');
    expect(formatCommunitySharerName(undefined)).toBe('匿名分享');
  });
});

describe('社区曲谱 Tag 解析', () => {
  it('supports Chinese and English commas, whitespace, trimming, and ordered deduplication', () => {
    expect(parseCommunityTags(' 流行 古风，原创,流行 ')).toEqual({ tags: ['流行', '古风', '原创'] });
    expect(parseCommunityTags('  流行，古风  ')).toEqual({ tags: ['流行', '古风'] });
  });

  it('allows empty input and up to five tags with 20-character boundaries', () => {
    expect(parseCommunityTags('')).toEqual({ tags: [] });
    expect(parseCommunityTags('   ')).toEqual({ tags: [] });
    expect(parseCommunityTags('一 二 三 四 五')).toEqual({ tags: ['一', '二', '三', '四', '五'] });
    expect(parseCommunityTags('一 二 三 四 五 一')).toEqual({ tags: ['一', '二', '三', '四', '五'] });
    expect(parseCommunityTags('谱'.repeat(20))).toEqual({ tags: ['谱'.repeat(20)] });
    expect(parseCommunityTags('🎵'.repeat(20))).toEqual({ tags: ['🎵'.repeat(20)] });
  });

  it('rejects too many, too long, empty-only, and control-character tags', () => {
    const error = expect.objectContaining({ error: expect.any(String) });
    expect(parseCommunityTags('一 二 三 四 五 六')).toEqual(error);
    expect(parseCommunityTags('谱'.repeat(21))).toEqual(error);
    expect(parseCommunityTags('🎵'.repeat(21))).toEqual(error);
    expect(parseCommunityTags('流行\n古风')).toEqual(error);
    expect(parseCommunityTags('流行\u0007古风')).toEqual(error);
    expect(parseCommunityTags('流行\t古风')).toEqual(error);
  });

  it('formats existing tags back into the input box', () => {
    expect(formatCommunityTagsInput(['流行', '古风'])).toBe('流行，古风');
    expect(formatCommunityTagsInput([])).toBe('');
    expect(formatCommunityTagsInput(undefined)).toBe('');
  });

  it('parses existing-tag search RPC rows defensively and deduplicates', () => {
    expect(parseCommunityTagSearchResults([
      { tag: ' 流行 ' }, { tag: '流行' }, { tag: '古风' }, { tag: '' }, { tag: 1 }, null,
    ])).toEqual(['流行', '古风']);
    expect(parseCommunityTagSearchResults(['钢琴', '古筝'])).toEqual(['钢琴', '古筝']);
    expect(parseCommunityTagSearchResults(null)).toEqual([]);
    expect(parseCommunityTagSearchResults(
      Array.from({ length: 12 }, (_, index) => ({ tag: `标签${index}` })),
    )).toHaveLength(8);
    expect(parseCommunityTagSearchResults(
      Array.from({ length: 12 }, (_, index) => ({ tag: `标签${index}` })),
      20,
    )).toHaveLength(12);
  });
});

describe('社区曲谱直达读取', () => {
  it('非法 ID 直接视为曲谱不存在，不请求社区服务', async () => {
    const { getCommunityScore } = await import('../services/communityScores');
    await expect(getCommunityScore('not-a-uuid')).resolves.toBeNull();
    await expect(getCommunityScore('score-1793498501856-2s9x65')).resolves.toBeNull();
  });
});

describe('社区账号管理与练习分享接口解析', () => {
  it('parses my community score rows and filters malformed entries', () => {
    const parsed = parseMyCommunityScoreRows([
      { id: 'id-1', short_id: 'c_abc', title: '第一首', version: '2', updated_at: '2026-12-18T10:00:00Z', tags: ['古风', 1], source_hash: 'a'.repeat(64) },
      { id: 'id-2', short_id: 'c_def', title: '第二首', version: 1, updated_at: '2026-12-17T10:00:00Z', tags: null },
      { id: 'broken' },
      null,
    ]);
    expect(parsed).toEqual([
      {
        id: 'id-1', short_id: 'c_abc', title: '第一首', version: 2, updated_at: '2026-12-18T10:00:00Z',
        tags: ['古风'], source_hash: 'a'.repeat(64), parent_id: null, parent_short_id: null, parent_version: null,
      },
      {
        id: 'id-2', short_id: 'c_def', title: '第二首', version: 1, updated_at: '2026-12-17T10:00:00Z',
        tags: null, source_hash: '', parent_id: null, parent_short_id: null, parent_version: null,
      },
    ]);
    expect(() => parseMyCommunityScoreRows(null)).toThrow();
  });

  it('parses practice sharing state and defaults missing counts to zero', () => {
    expect(parseCommunityPracticeSharing({
      enabled: true, practice_count: '3', practice_duration_seconds: 120, active_days: 2,
      last_practiced_at: '2026-12-19T10:00:00.000Z',
    })).toEqual({
      enabled: true, practice_count: 3, practice_duration_seconds: 120, active_days: 2,
      last_practiced_at: '2026-12-19T10:00:00.000Z',
    });
    expect(parseCommunityPracticeSharing({ enabled: false })).toEqual({
      enabled: false, practice_count: 0, practice_duration_seconds: 0, active_days: 0, last_practiced_at: null,
    });
    expect(() => parseCommunityPracticeSharing({})).toThrow();
    expect(() => parseCommunityPracticeSharing(null)).toThrow();
  });

  it('rejects malformed community score ids before requesting the service', async () => {
    await expect(deleteCommunityScore('not-a-uuid')).resolves.toBe(false);
    await expect(deleteCommunityScore('m_abc')).resolves.toBe(false);
  });

  it('formats account deletion and practice sharing copy', () => {
    expect(formatDeleteScorePrompt('茉莉花')).toBe('确认从社区删除《茉莉花》？');
    expect(formatPracticeDuration(0)).toBe('0 秒');
    expect(formatPracticeDuration(75)).toBe('1 分钟 15 秒');
    expect(formatPracticeDuration(3600)).toBe('1 小时');
    expect(formatPracticeDuration(3661)).toBe('1 小时 1 分钟');
    expect(formatPracticeSharingStats({
      practice_count: 4, practice_duration_seconds: 120, active_days: 2,
    })).toBe('练习 4 遍 · 时长 2 分钟 · 活跃 2 天');
    expect(formatLastPracticed(null)).toBe('—');
    expect(formatLastPracticed('not-a-date')).toBe('—');
    expect(formatLastPracticed('2026-12-19T10:00:00.000Z')).not.toBe('—');
  });
});

describe('社区账号头像接口解析', () => {
  it('解析账号昵称与随机头像 URL，兼容旧账号 null 头像并忽略遗留字段', () => {
    expect(parseCommunityAccountProfile({
      nickname: '小星星', avatar_url: 'https://images.xxapi.cn/images/head/5379702217.jpg',
    })).toEqual({
      nickname: '小星星', avatar_url: 'https://images.xxapi.cn/images/head/5379702217.jpg',
    });
    expect(parseCommunityAccountProfile({ nickname: '小星星', avatar_url: null })).toEqual({
      nickname: '小星星', avatar_url: null,
    });
    expect(parseCommunityAccountProfile({ nickname: '小星星', avatar_key: 'cat' })).toEqual({
      nickname: '小星星', avatar_url: null,
    });
    expect(() => parseCommunityAccountProfile({
      nickname: '小星星', avatar_url: 'https://evil.example/a.jpg',
    })).toThrow();
    expect(() => parseCommunityAccountProfile({ avatar_url: null })).toThrow();
    expect(() => parseCommunityAccountProfile(null)).toThrow();
  });

  it('拒绝非法随机头像 URL 且不请求社区服务', async () => {
    await expect(updateCommunityAvatarUrl('http://images.xxapi.cn/images/head/1.jpg')).rejects.toThrow();
    await expect(updateCommunityAvatarUrl('https://evil.example/images/head/1.jpg')).rejects.toThrow();
    await expect(updateCommunityAvatarUrl('https://images.xxapi.cn/images/head/1.svg')).rejects.toThrow();
  });
});
