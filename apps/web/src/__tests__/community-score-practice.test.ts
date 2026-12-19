import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  COMMUNITY_SCORE_PRACTICE_AVATAR_LIMIT,
  communityScorePracticeText as copy,
  formatCommunityScorePracticeNames,
  formatCommunityScorePracticeReceipt,
  formatCommunityScorePracticeTime,
} from '../communityScorePracticeConfig';
import {
  getCommunityScorePracticeSummaries,
  parseCommunityScorePracticeSummaries,
  syncCommunityScorePractices,
} from '../services/communityScorePractice';

const communityMock = vi.hoisted(() => ({
  configured: true,
  rpc: vi.fn(),
  getClient: vi.fn(),
}));

vi.mock('../services/communityScores', () => ({
  get communityConfigured() { return communityMock.configured; },
  getCommunityClient: (...args: unknown[]) => communityMock.getClient(...args),
}));

const SCORE_A = '00000000-0000-4000-8000-0000000000a1';
const SCORE_B = '00000000-0000-4000-8000-0000000000a2';
const DEVICE = '00000000-0000-4000-8000-0000000000d1';
const AVATAR_A = 'https://images.xxapi.cn/images/head/practice_a.jpg';
const AVATAR_B = 'https://images.xxapi.cn/images/head/practice_b.png';

function rpcResponse(data: unknown, error: unknown = null) {
  const abortSignal = vi.fn(async () => ({ data, error }));
  communityMock.rpc.mockReturnValueOnce({ abortSignal });
  return abortSignal;
}

beforeEach(() => {
  vi.resetModules();
  communityMock.configured = true;
  communityMock.rpc.mockReset();
  communityMock.getClient.mockReset();
  communityMock.getClient.mockResolvedValue({ rpc: communityMock.rpc });
});

describe('社区曲谱练习配置与文案', () => {
  it('按北京时间格式化最近练习时间与名单人数小票', () => {
    expect(formatCommunityScorePracticeTime('2026-12-19T06:30:00.000Z')).toBe('2026-12-19 14:30');
    expect(formatCommunityScorePracticeTime('2026-12-19T16:05:00.000Z')).toBe('2026-12-20 00:05');
    expect(formatCommunityScorePracticeTime('bad')).toBe('');
    expect(formatCommunityScorePracticeNames(['Jachy', 'Amy', '张三'], 12))
      .toBe('Jachy、Amy、张三 等 12 人练习过');
    expect(formatCommunityScorePracticeNames([null, '  '], 2)).toBe('社区乐友、社区乐友 等 2 人练习过');
    expect(formatCommunityScorePracticeNames(['Jachy'], 1)).toBe('Jachy 练习过');
    expect(formatCommunityScorePracticeNames([], 4)).toBe('共 4 人练习过');
    expect(formatCommunityScorePracticeNames(['Jachy'], 0)).toBe('');
    expect(formatCommunityScorePracticeReceipt({
      participantCount: 12,
      participantNicknames: ['Jachy', 'Amy', '张三'],
      lastPracticedAt: '2026-12-19T06:30:00.000Z',
    })).toBe('Jachy、Amy、张三 等 12 人练习过，最近一次 2026-12-19 14:30 练习');
    expect(COMMUNITY_SCORE_PRACTICE_AVATAR_LIMIT).toBe(3);
  });
});

describe('社区曲谱练习公开摘要解析', () => {
  it('解析并截断最多 3 个头像与昵称，允许 null 资料并规范空白昵称', () => {
    const parsed = parseCommunityScorePracticeSummaries([{
      score_id: SCORE_A,
      participant_count: 8,
      participant_avatars: [AVATAR_A, null, AVATAR_B, AVATAR_A],
      participant_nicknames: [' 甲 ', null, '丙', '丁'],
      last_practiced_at: '2026-12-19T06:30:00.000Z',
    }]);
    expect(parsed).toEqual([{
      scoreId: SCORE_A,
      participantCount: 8,
      participantAvatars: [AVATAR_A, null, AVATAR_B],
      participantNicknames: ['甲', null, '丙'],
      lastPracticedAt: '2026-12-19T06:30:00.000Z',
    }]);

    const legacy = parseCommunityScorePracticeSummaries([{
      score_id: SCORE_A.toUpperCase(),
      participant_count: '2',
      last_practiced_at: '2026-12-19T06:30:00.000Z',
    }]);
    expect(legacy[0]).toMatchObject({
      scoreId: SCORE_A,
      participantCount: 2,
      participantAvatars: [],
      participantNicknames: [],
    });
  });

  it('拒绝非法人数、重复曲谱、非法头像/昵称与错误时间', () => {
    expect(() => parseCommunityScorePracticeSummaries(null)).toThrow(copy.invalidData);
    expect(() => parseCommunityScorePracticeSummaries([{
      score_id: 'bad', participant_count: 1, participant_avatars: [], participant_nicknames: [],
      last_practiced_at: '2026-12-19T06:30:00.000Z',
    }])).toThrow(copy.invalidData);
    expect(() => parseCommunityScorePracticeSummaries([
      { score_id: SCORE_A, participant_count: 1, last_practiced_at: '2026-12-19T06:30:00.000Z' },
      { score_id: SCORE_A, participant_count: 2, last_practiced_at: '2026-12-19T06:30:00.000Z' },
    ])).toThrow(copy.invalidData);
    expect(() => parseCommunityScorePracticeSummaries([{
      score_id: SCORE_A, participant_count: 0, last_practiced_at: '2026-12-19T06:30:00.000Z',
    }])).toThrow(copy.invalidData);
    expect(() => parseCommunityScorePracticeSummaries([{
      score_id: SCORE_A, participant_count: 1, participant_avatars: ['https://evil.example/a.jpg'],
      participant_nicknames: ['甲'], last_practiced_at: '2026-12-19T06:30:00.000Z',
    }])).toThrow(copy.invalidData);
    expect(() => parseCommunityScorePracticeSummaries([{
      score_id: SCORE_A, participant_count: 1, participant_avatars: [AVATAR_A],
      participant_nicknames: [], last_practiced_at: '2026-12-19T06:30:00.000Z',
    }])).toThrow(copy.invalidData);
    expect(() => parseCommunityScorePracticeSummaries([{
      score_id: SCORE_A, participant_count: 1, participant_avatars: [AVATAR_A],
      participant_nicknames: ['x'.repeat(33)], last_practiced_at: '2026-12-19T06:30:00.000Z',
    }])).toThrow(copy.invalidData);
    expect(() => parseCommunityScorePracticeSummaries([{
      score_id: SCORE_A, participant_count: 1, last_practiced_at: 'not-a-date',
    }])).toThrow(copy.invalidData);
  });
});

describe('社区曲谱练习 RPC 封装', () => {
  it('批量读取时去重并按小写传参，空列表不发请求', async () => {
    const abortSignal = rpcResponse([{
      score_id: SCORE_A,
      participant_count: 1,
      participant_avatars: [AVATAR_A],
      participant_nicknames: ['甲'],
      last_practiced_at: '2026-12-19T06:30:00.000Z',
    }]);
    const summaries = await getCommunityScorePracticeSummaries([SCORE_A.toUpperCase(), SCORE_A]);
    expect(apiCalledWith()).toEqual(['get_community_score_practice_summaries', { p_score_ids: [SCORE_A] }]);
    expect(abortSignal).toHaveBeenCalledWith(expect.any(AbortSignal));
    expect(summaries).toHaveLength(1);

    await expect(getCommunityScorePracticeSummaries([])).resolves.toEqual([]);
    expect(communityMock.rpc).toHaveBeenCalledTimes(1);
  });

  it('拒绝非法或超量曲谱 ID、服务端错误与未配置社区', async () => {
    await expect(getCommunityScorePracticeSummaries(['bad'])).rejects.toThrow(copy.invalidData);
    await expect(getCommunityScorePracticeSummaries(
      Array.from({ length: 61 }, (_, index) =>
        `00000000-0000-4000-8000-${index.toString(16).padStart(12, '0')}`),
    )).rejects.toThrow(copy.invalidData);
    expect(communityMock.rpc).not.toHaveBeenCalled();

    rpcResponse(null, new Error('summary failed'));
    await expect(getCommunityScorePracticeSummaries([SCORE_A])).rejects.toThrow('summary failed');

    communityMock.configured = false;
    await expect(getCommunityScorePracticeSummaries([SCORE_A])).rejects.toThrow(copy.loadError);
  });

  it('同步本设备按曲谱最近练习时间并校验参数', async () => {
    rpcResponse(true);
    await syncCommunityScorePractices(DEVICE, [
      { score_id: SCORE_A.toUpperCase(), last_practiced_at: '2026-12-19T06:30:00.000Z' },
      { score_id: SCORE_B, last_practiced_at: '2026-12-18T06:30:00.000Z' },
    ]);
    expect(apiCalledWith()).toEqual(['sync_community_practice_scores', {
      p_device_id: DEVICE,
      p_scores: [
        { score_id: SCORE_A, last_practiced_at: '2026-12-19T06:30:00.000Z' },
        { score_id: SCORE_B, last_practiced_at: '2026-12-18T06:30:00.000Z' },
      ],
    }]);

    await expect(syncCommunityScorePractices('bad', [])).rejects.toThrow(copy.invalidPracticeEntry);
    await expect(syncCommunityScorePractices(DEVICE, [
      { score_id: SCORE_A, last_practiced_at: 'bad' },
    ])).rejects.toThrow(copy.invalidPracticeEntry);
    await expect(syncCommunityScorePractices(DEVICE, [
      { score_id: SCORE_A, last_practiced_at: '2026-12-19T06:30:00.000Z' },
      { score_id: SCORE_A, last_practiced_at: '2026-12-19T06:30:00.000Z' },
    ])).rejects.toThrow(copy.invalidPracticeEntry);
    expect(communityMock.rpc).toHaveBeenCalledTimes(1);

    rpcResponse(null, new Error('sync failed'));
    await expect(syncCommunityScorePractices(DEVICE, [])).rejects.toThrow('sync failed');
  });
});

function apiCalledWith(): unknown[] | undefined {
  const calls = communityMock.rpc.mock.calls;
  return calls[calls.length - 1];
}
