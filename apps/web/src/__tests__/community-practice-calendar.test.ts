import { describe, expect, it, vi } from 'vitest';
import {
  buildCommunityPracticeCalendar,
  communityPracticeWeeksHaveData,
  createCommunityPracticeCalendarLoader,
  getCommunityPracticeCalendar,
  parseCommunityPracticeCalendar,
  type CommunityPracticeCalendarDayRow,
} from '../services/communityPracticeCalendar';
import {
  communityPracticeCalendarText as copy,
  communityPracticeLevel,
  formatCommunityPracticeDaySummary,
  formatCommunityPracticeParticipantNickname,
} from '../communityPracticeCalendarConfig';

const communityMock = vi.hoisted(() => ({
  configured: true,
  rpc: vi.fn(),
  getClient: vi.fn(),
}));

vi.mock('../services/communityScores', () => ({
  get communityConfigured() { return communityMock.configured; },
  getCommunityClient: (...args: unknown[]) => communityMock.getClient(...args),
}));

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

function rpcResult(result: { data?: unknown; error?: unknown }) {
  const abortSignal = vi.fn(async () => ({ data: result.data ?? null, error: result.error ?? null }));
  communityMock.rpc.mockReturnValueOnce({ abortSignal });
  return abortSignal;
}

const AVATAR_A = 'https://images.xxapi.cn/images/head/calendar_a.jpg';
const AVATAR_B = 'https://images.xxapi.cn/images/head/calendar_b.png';

describe('社区练习记录解析与构建', () => {
  it('校验公开汇总：至少 1 个账号即可展示，过滤 0 人、接受数字字符串与 0 时长', () => {
    const rows = parseCommunityPracticeCalendar([
      { practice_date: '2026-12-19', participant_count: 1, practice_count: 10, duration_seconds: 0, participant_avatars: [null], participant_nicknames: [' 甲 '] },
      { practice_date: '2026-12-18', participant_count: '6', practice_count: '20', duration_seconds: '3600', participant_avatars: [AVATAR_A, null], participant_nicknames: ['乙', null] },
      { practice_date: '2026-12-17', participant_count: 2, practice_count: 3, duration_seconds: 30 },
      { practice_date: '2026-12-16', participant_count: 0, practice_count: 1, duration_seconds: 10, participant_avatars: [AVATAR_A], participant_nicknames: ['丙'] },
    ]);
    expect(rows).toEqual([
      { date: '2026-12-17', participant_count: 2, practice_count: 3, duration_seconds: 30, participant_avatars: [], participant_nicknames: [] },
      { date: '2026-12-18', participant_count: 6, practice_count: 20, duration_seconds: 3600, participant_avatars: [AVATAR_A, null], participant_nicknames: ['乙', null] },
      { date: '2026-12-19', participant_count: 1, practice_count: 10, duration_seconds: 0, participant_avatars: [null], participant_nicknames: ['甲'] },
    ]);
  });

  it('兼容旧 RPC 缺少头像与昵称列，并最多保留 5 个头像与昵称、拒绝非法值', () => {
    const legacy = parseCommunityPracticeCalendar([
      { practice_date: '2026-12-19', participant_count: 2, practice_count: 3, duration_seconds: 30 },
    ]);
    expect(legacy[0]?.participant_avatars).toEqual([]);
    expect(legacy[0]?.participant_nicknames).toEqual([]);
    expect(formatCommunityPracticeParticipantNickname(null)).toBe(copy.participantFallbackNickname);
    expect(formatCommunityPracticeParticipantNickname('   ')).toBe(copy.participantFallbackNickname);
    expect(formatCommunityPracticeParticipantNickname(' 小甲 ')).toBe('小甲');

    const capped = parseCommunityPracticeCalendar([{
      practice_date: '2026-12-19',
      participant_count: 7,
      practice_count: 9,
      duration_seconds: 90,
      participant_avatars: [AVATAR_A, null, AVATAR_B, AVATAR_A, null, AVATAR_B, AVATAR_A],
      participant_nicknames: ['甲', '乙', '丙', '丁', '戊', '己', '庚'],
    }]);
    expect(capped[0]?.participant_avatars).toEqual([AVATAR_A, null, AVATAR_B, AVATAR_A, null]);
    expect(capped[0]?.participant_nicknames).toEqual(['甲', '乙', '丙', '丁', '戊']);

    const blankNickname = parseCommunityPracticeCalendar([{
      practice_date: '2026-12-19',
      participant_count: 1,
      practice_count: 1,
      duration_seconds: 0,
      participant_avatars: [null],
      participant_nicknames: ['   '],
    }]);
    expect(blankNickname[0]?.participant_nicknames).toEqual([null]);

    expect(() => parseCommunityPracticeCalendar([{
      practice_date: '2026-12-19',
      participant_count: 1,
      practice_count: 1,
      duration_seconds: 0,
      participant_avatars: 'not-array',
    }])).toThrow(copy.loadError);
    expect(() => parseCommunityPracticeCalendar([{
      practice_date: '2026-12-19',
      participant_count: 1,
      practice_count: 1,
      duration_seconds: 0,
      participant_avatars: ['https://evil.example/a.jpg'],
    }])).toThrow(copy.loadError);
    expect(() => parseCommunityPracticeCalendar([{
      practice_date: '2026-12-19',
      participant_count: 1,
      practice_count: 1,
      duration_seconds: 0,
      participant_nicknames: 'not-array',
    }])).toThrow(copy.loadError);
    expect(() => parseCommunityPracticeCalendar([{
      practice_date: '2026-12-19',
      participant_count: 1,
      practice_count: 1,
      duration_seconds: 0,
      participant_nicknames: [7],
    }])).toThrow(copy.loadError);
    expect(() => parseCommunityPracticeCalendar([{
      practice_date: '2026-12-19',
      participant_count: 1,
      practice_count: 1,
      duration_seconds: 0,
      participant_nicknames: ['x'.repeat(33)],
    }])).toThrow(copy.loadError);
  });

  it('拒绝非数组、非法日期、重复日期与非法数字', () => {
    expect(() => parseCommunityPracticeCalendar(null)).toThrow(copy.loadError);
    expect(() => parseCommunityPracticeCalendar({})).toThrow(copy.loadError);
    expect(() => parseCommunityPracticeCalendar([null])).toThrow(copy.loadError);
    expect(() => parseCommunityPracticeCalendar([
      { practice_date: '2026-02-30', participant_count: 3, practice_count: 1, duration_seconds: 0 },
    ])).toThrow(copy.loadError);
    expect(() => parseCommunityPracticeCalendar([
      { practice_date: '2026-12-19', participant_count: 3, practice_count: 1, duration_seconds: 0 },
      { practice_date: '2026-12-19', participant_count: 4, practice_count: 1, duration_seconds: 0 },
    ])).toThrow(copy.loadError);
    expect(() => parseCommunityPracticeCalendar([
      { practice_date: '2026-12-19', participant_count: 3, practice_count: 0, duration_seconds: 0 },
    ])).toThrow(copy.loadError);
    expect(() => parseCommunityPracticeCalendar([
      { practice_date: '2026-12-19', participant_count: 3, practice_count: 1, duration_seconds: -1 },
    ])).toThrow(copy.loadError);
    expect(() => parseCommunityPracticeCalendar([
      { practice_date: '2026-12-19', participant_count: 3.5, practice_count: 1, duration_seconds: 0 },
    ])).toThrow(copy.loadError);
  });

  it('按账号人数划分四档蓝色色阶，0 人为灰格', () => {
    expect(communityPracticeLevel(0)).toBe(0);
    expect(communityPracticeLevel(1)).toBe(1);
    expect(communityPracticeLevel(2)).toBe(1);
    expect(communityPracticeLevel(5)).toBe(1);
    expect(communityPracticeLevel(6)).toBe(2);
    expect(communityPracticeLevel(10)).toBe(2);
    expect(communityPracticeLevel(11)).toBe(3);
    expect(communityPracticeLevel(20)).toBe(3);
    expect(communityPracticeLevel(21)).toBe(4);
    expect(communityPracticeLevel(Number.NaN)).toBe(0);
  });

  it('铺进 53 周本地网格，忽略未来日期并记录可见区是否有数据', () => {
    const endDate = new Date(2026, 11, 19, 12);
    const rows: CommunityPracticeCalendarDayRow[] = [
      { date: '2026-12-19', participant_count: 3, practice_count: 10, duration_seconds: 0, participant_avatars: [AVATAR_A], participant_nicknames: ['小甲'] },
      { date: '2026-12-18', participant_count: 21, practice_count: 60, duration_seconds: 3600, participant_avatars: [AVATAR_A, null, AVATAR_B], participant_nicknames: ['甲', '乙', '丙'] },
      { date: '2026-12-20', participant_count: 6, practice_count: 20, duration_seconds: 60, participant_avatars: [AVATAR_B], participant_nicknames: ['丁'] },
    ];
    const calendar = buildCommunityPracticeCalendar(rows, endDate);
    expect(calendar.weeks).toHaveLength(53);
    expect(calendar.todayKey).toBe('2026-12-19');
    const today = calendar.byDateKey.get('2026-12-19');
    expect(today).toMatchObject({
      participants: 3,
      practiceCount: 10,
      durationSeconds: 0,
      participantAvatars: [AVATAR_A],
      participantNicknames: ['小甲'],
      level: 1,
      isToday: true,
    });
    expect(calendar.byDateKey.get('2026-12-18')).toMatchObject({
      participants: 21,
      level: 4,
      participantAvatars: [AVATAR_A, null, AVATAR_B],
      participantNicknames: ['甲', '乙', '丙'],
    });
    expect(calendar.byDateKey.get('2026-12-20')).toMatchObject({
      participants: 0,
      practiceCount: 0,
      isFuture: true,
      level: 0,
      participantAvatars: [],
      participantNicknames: [],
    });
    expect(communityPracticeWeeksHaveData(calendar.weeks)).toBe(true);

    const emptyCalendar = buildCommunityPracticeCalendar([], endDate);
    expect(communityPracticeWeeksHaveData(emptyCalendar.weeks)).toBe(false);
  });

  it('摘要文案区分今天、日期、无公开数据与旧数据缺时长', () => {
    const reference = new Date(2026, 11, 19, 12);
    const base = {
      dateKey: '2026-12-19',
      date: new Date(2026, 11, 19),
      isToday: true,
      isFuture: false,
      participants: 28,
      practiceCount: 126,
      durationSeconds: 12 * 3600 + 36 * 60,
    };
    expect(formatCommunityPracticeDaySummary(base, reference))
      .toBe('今天　28 人 · 126 遍 · 12 小时 36 分钟');
    expect(formatCommunityPracticeDaySummary({ ...base, durationSeconds: 0 }, reference))
      .toBe('今天　28 人 · 126 遍 · 时长未记录');
    expect(formatCommunityPracticeDaySummary({ ...base, participants: 1, practiceCount: 2, durationSeconds: 40 }, reference))
      .toBe('今天　1 人 · 2 遍 · 40 秒');
    expect(formatCommunityPracticeDaySummary({ ...base, participants: 0, practiceCount: 0 }, reference))
      .toBe('今天　暂无公开数据');
    expect(formatCommunityPracticeDaySummary({
      ...base,
      dateKey: '2025-12-31',
      date: new Date(2025, 11, 31),
      isToday: false,
      participants: 6,
      practiceCount: 12,
      durationSeconds: 65,
    }, reference)).toBe('2025年12月31日　6 人 · 12 遍 · 1 分钟 5 秒');
  });
});

describe('社区练习记录请求', () => {
  it('调用公开 RPC 并校验结果；未配置社区或返回异常时失败', async () => {
    communityMock.configured = true;
    const abortSignal = rpcResult({
      data: [{
        practice_date: '2026-12-18',
        participant_count: 3,
        practice_count: 10,
        duration_seconds: 90,
        participant_avatars: [AVATAR_A, null],
        participant_nicknames: ['小甲', null],
      }],
    });
    communityMock.getClient.mockResolvedValueOnce({ rpc: communityMock.rpc });
    const rows = await getCommunityPracticeCalendar();
    expect(communityMock.rpc).toHaveBeenCalledWith('get_community_practice_calendar');
    expect(abortSignal).toHaveBeenCalledWith(expect.any(AbortSignal));
    expect(rows).toEqual([{
      date: '2026-12-18',
      participant_count: 3,
      practice_count: 10,
      duration_seconds: 90,
      participant_avatars: [AVATAR_A, null],
      participant_nicknames: ['小甲', null],
    }]);

    communityMock.getClient.mockResolvedValueOnce({ rpc: communityMock.rpc });
    rpcResult({ error: new Error('network') });
    await expect(getCommunityPracticeCalendar()).rejects.toThrow('network');

    communityMock.getClient.mockResolvedValueOnce({ rpc: communityMock.rpc });
    rpcResult({ data: { invalid: true } });
    await expect(getCommunityPracticeCalendar()).rejects.toThrow(copy.loadError);

    communityMock.configured = false;
    communityMock.getClient.mockClear();
    await expect(getCommunityPracticeCalendar()).rejects.toThrow(copy.loadError);
    expect(communityMock.getClient).not.toHaveBeenCalled();
    communityMock.configured = true;
  });

  it('新请求会中止旧请求，过期响应不会覆盖最新结果', async () => {
    const first = deferred<readonly CommunityPracticeCalendarDayRow[]>();
    const second = deferred<readonly CommunityPracticeCalendarDayRow[]>();
    const signals: AbortSignal[] = [];
    const fetcher = vi.fn((signal: AbortSignal) => {
      signals.push(signal);
      return signals.length === 1 ? first.promise : second.promise;
    });
    const loader = createCommunityPracticeCalendarLoader(fetcher);
    const onFirstSuccess = vi.fn();
    const onFirstError = vi.fn();
    const onSecondSuccess = vi.fn();
    const onSecondError = vi.fn();

    loader.load({ onSuccess: onFirstSuccess, onError: onFirstError });
    loader.load({ onSuccess: onSecondSuccess, onError: onSecondError });
    expect(signals[0]?.aborted).toBe(true);
    expect(signals[1]?.aborted).toBe(false);

    const latestRows: readonly CommunityPracticeCalendarDayRow[] = [
      { date: '2026-12-19', participant_count: 3, practice_count: 10, duration_seconds: 50, participant_avatars: [], participant_nicknames: [] },
    ];
    second.resolve(latestRows);
    first.resolve([{ date: '2026-12-18', participant_count: 8, practice_count: 20, duration_seconds: 80, participant_avatars: [], participant_nicknames: [] }]);
    await Promise.resolve();
    await Promise.resolve();
    expect(onSecondSuccess).toHaveBeenCalledWith(latestRows);
    expect(onFirstSuccess).not.toHaveBeenCalled();
    expect(onFirstError).not.toHaveBeenCalled();
    expect(onSecondError).not.toHaveBeenCalled();
  });

  it('取消请求后不再回调；失败时只触发错误回调', async () => {
    const pending = deferred<readonly CommunityPracticeCalendarDayRow[]>();
    const onSuccess = vi.fn();
    const onError = vi.fn();
    const fetcher = vi.fn((_signal: AbortSignal) => pending.promise);
    const loader = createCommunityPracticeCalendarLoader(fetcher);
    loader.load({ onSuccess, onError });
    loader.cancel();
    expect(fetcher.mock.calls[0]?.[0]?.aborted).toBe(true);
    pending.resolve([]);
    await Promise.resolve();
    expect(onSuccess).not.toHaveBeenCalled();
    expect(onError).not.toHaveBeenCalled();

    const failing = deferred<readonly CommunityPracticeCalendarDayRow[]>();
    const errorLoader = createCommunityPracticeCalendarLoader(() => failing.promise);
    const failedSuccess = vi.fn();
    const failedError = vi.fn();
    errorLoader.load({ onSuccess: failedSuccess, onError: failedError });
    failing.reject(new Error('failed'));
    await Promise.resolve();
    await Promise.resolve();
    expect(failedSuccess).not.toHaveBeenCalled();
    expect(failedError).toHaveBeenCalledWith(expect.any(Error));
  });
});
