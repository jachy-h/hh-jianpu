import { describe, expect, it } from 'vitest';
import {
  addDaysToKey,
  buildPracticeMilestones,
  buildPracticePeriodReport,
  buildCommunityPracticeExport,
  buildSiteUsageHistory,
  findLatestRecordedDate,
  formatPeriodRange,
  formatPracticeSummaryText,
  formatRecordedPracticeDuration,
  formatUsageRatio,
  isValidDateKey,
  listCompletePeriods,
  normalizeSiteUsageSnapshot,
  previousCompletePeriod,
  serializeCommunityPracticeExport,
  shiftPeriod,
  summarizePracticePeriod,
  summarizeSiteUsage,
  type PracticeReportDay,
  type SiteUsageSnapshot,
} from '../practiceReport/index.js';

function daysFor(
  startKey: string,
  entries: Readonly<Record<string, { participants: number; practiceCount: number; durationSeconds: number }>>,
): readonly PracticeReportDay[] {
  return Object.entries(entries).map(([offset, entry]) => ({
    date: addDaysToKey(startKey, Number(offset)),
    ...entry,
  }));
}

describe('练习报表日期口径', () => {
  it('默认上周是上一个完整周一到周日，上月是上一个完整自然月', () => {
    const monday = new Date(2026, 11, 21, 12);
    expect(previousCompletePeriod('week', monday)).toEqual({
      kind: 'week',
      startKey: '2026-12-14',
      endKey: '2026-12-20',
    });
    expect(previousCompletePeriod('month', monday)).toEqual({
      kind: 'month',
      startKey: '2026-11-01',
      endKey: '2026-11-30',
    });
    expect(previousCompletePeriod('month', new Date(2027, 0, 15, 8))).toEqual({
      kind: 'month',
      startKey: '2026-12-01',
      endKey: '2026-12-31',
    });
    // 2024 是闰年，2 月 29 天。
    expect(previousCompletePeriod('month', new Date(2024, 2, 1))).toEqual({
      kind: 'month',
      startKey: '2024-02-01',
      endKey: '2024-02-29',
    });
    // 跨年周。
    expect(previousCompletePeriod('week', new Date(2027, 0, 1))).toEqual({
      kind: 'week',
      startKey: '2026-12-21',
      endKey: '2026-12-27',
    });
  });

  it('校验真实日期并排除范围边缘的残缺周期', () => {
    expect(isValidDateKey('2026-12-21')).toBe(true);
    expect(isValidDateKey('2026-02-30')).toBe(false);
    expect(isValidDateKey('2026-2-1')).toBe(false);
    const periods = listCompletePeriods('week', '2026-12-15', '2026-12-21');
    // 起点是周二，12/14 所在周残缺；12/21 所在周进行中，不能参与。
    expect(periods).toEqual([]);
    const full = listCompletePeriods('week', '2026-12-07', '2026-12-21');
    expect(full.map(period => period.startKey)).toEqual(['2026-12-07', '2026-12-14']);
    expect(shiftPeriod(full[0]!, 1).startKey).toBe('2026-12-14');
    expect(formatPeriodRange({ kind: 'week', startKey: '2025-12-29', endKey: '2026-01-04' }, 2026))
      .toBe('2025年12月29日至2026年1月4日');
    expect(formatPeriodRange({ kind: 'week', startKey: '2026-12-14', endKey: '2026-12-20' }, 2026))
      .toBe('12月14日至20日');
  });
});

describe('社区练习周报与月报', () => {
  const week = { kind: 'week' as const, startKey: '2026-12-14', endKey: '2026-12-20' };

  it('生成多人练习周摘要与副标题，保留七天每日明细', () => {
    // 12/14 周一 … 12/19 周六有记录，共 6 天，其中 5 天多人。
    const entries: Record<string, { participants: number; practiceCount: number; durationSeconds: number }> = {
      0: { participants: 2, practiceCount: 6, durationSeconds: 1800 },
      1: { participants: 1, practiceCount: 3, durationSeconds: 600 },
      2: { participants: 3, practiceCount: 8, durationSeconds: 2400 },
      3: { participants: 2, practiceCount: 5, durationSeconds: 1200 },
      4: { participants: 4, practiceCount: 9, durationSeconds: 3000 },
      5: { participants: 2, practiceCount: 11, durationSeconds: 1800 },
    };
    const rows = daysFor(week.startKey, entries);
    const report = buildPracticePeriodReport(rows, week, { referenceYear: 2026 });
    expect(report.recordedDays).toBe(6);
    expect(report.multiParticipantDays).toBe(5);
    expect(report.practiceCount).toBe(42);
    expect(report.durationSeconds).toBe(10_800);
    expect(report.summaryText).toBe('上周有 6 天留下了练习记录，其中 5 天有多个账号练习。');
    expect(report.rangeLabel).toBe('12月14日至20日');
    expect(report.subline).toBe('12月14日至20日 · 共 42 遍 · 已记录 3 小时');
    expect(report.days).toHaveLength(7);
    expect(report.days[6]).toMatchObject({ date: '2026-12-20', recorded: false });
    expect(report.days[5]).toMatchObject({
      date: '2026-12-19', recorded: true, participants: 2, practiceCount: 11,
    });
  });

  it('只有一两天有数据时写成具体周几，并省略无多人练习的说法', () => {
    const rows = daysFor(week.startKey, {
      5: { participants: 1, practiceCount: 3, durationSeconds: 18 * 60 },
    });
    const report = buildPracticePeriodReport(rows, week, { referenceYear: 2026 });
    expect(report.summaryText).toBe('上周六有 3 遍练习记录，已记录 18 分钟。');
    expect(report.summaryText).not.toContain('多个账号');
    expect(report.subline).toBe('12月14日至20日 · 共 3 遍 · 已记录 18 分钟');
  });

  it('无记录时写暂无公开练习记录，时长合计为 0 时隐藏已记录时长', () => {
    expect(buildPracticePeriodReport([], week).summaryText).toBe('上周暂无公开练习记录。');
    const rows = daysFor(week.startKey, {
      0: { participants: 2, practiceCount: 4, durationSeconds: 0 },
      1: { participants: 3, practiceCount: 5, durationSeconds: 0 },
      2: { participants: 1, practiceCount: 6, durationSeconds: 0 },
    });
    const report = buildPracticePeriodReport(rows, week);
    expect(report.summaryText).toBe('上周有 3 天留下了练习记录，其中 2 天有多个账号练习。');
    expect(report.subline).toBe('12月14日至20日 · 共 15 遍');
    expect(report.durationText).toBeNull();
  });

  it('月报按上一个月汇总并支持更早周期文案', () => {
    const month = { kind: 'month' as const, startKey: '2026-11-01', endKey: '2026-11-30' };
    const rows = daysFor('2026-11-01', {
      0: { participants: 2, practiceCount: 10, durationSeconds: 600 },
      3: { participants: 1, practiceCount: 5, durationSeconds: 300 },
      9: { participants: 3, practiceCount: 8, durationSeconds: 420 },
    });
    const report = buildPracticePeriodReport(rows, month, { referenceYear: 2026 });
    expect(report.summaryText).toBe('上月有 3 天留下了练习记录，其中 2 天有多个账号练习。');
    expect(formatPracticeSummaryText(summarizePracticePeriod(rows, month), '这个月'))
      .toBe('这个月有 3 天留下了练习记录，其中 2 天有多个账号练习。');
    expect(formatRecordedPracticeDuration(0)).toBe('0 秒');
    expect(formatRecordedPracticeDuration(65)).toBe('1 分钟 5 秒');
    expect(formatRecordedPracticeDuration(3665)).toBe('1 小时 1 分钟');
  });

  it('可以查找更早的最近记录日期', () => {
    const rows = daysFor('2026-11-01', {
      1: { participants: 1, practiceCount: 2, durationSeconds: 20 },
      15: { participants: 2, practiceCount: 3, durationSeconds: 30 },
    });
    expect(findLatestRecordedDate(rows, '2026-12-01')).toBe('2026-11-16');
    expect(findLatestRecordedDate(rows, '2026-11-16')).toBe('2026-11-16');
    expect(findLatestRecordedDate(rows, '2026-11-01')).toBeNull();
  });
});

describe('里程碑', () => {
  it('连续多个完整周每周都有多人练习日时给出近 N 周里程碑', () => {
    const weekStarts = ['2026-11-23', '2026-11-30', '2026-12-07', '2026-12-14'];
    const rows = weekStarts.flatMap(start => daysFor(start, {
      2: { participants: 2, practiceCount: 4, durationSeconds: 100 },
    }));
    const report = buildPracticePeriodReport(rows, {
      kind: 'week', startKey: '2026-12-14', endKey: '2026-12-20',
    });
    expect(report.milestone).toMatchObject({
      text: '近 4 个完整周，每周都有多个账号练习的日子',
      rangeStart: '2026-11-23',
      rangeEnd: '2026-12-20',
      achievedDate: '2026-12-16',
    });
    const snapshotMilestones = buildPracticeMilestones(rows, '2026-11-01', '2026-12-21');
    expect(snapshotMilestones.some(item => item.text.includes('近 4 个完整周'))).toBe(true);
  });

  it('月累计遍数达到阈值时按累计达成日展示', () => {
    const month = { kind: 'month' as const, startKey: '2026-11-01', endKey: '2026-11-30' };
    const rows = daysFor('2026-11-01', {
      0: { participants: 2, practiceCount: 60, durationSeconds: 600 },
      5: { participants: 1, practiceCount: 30, durationSeconds: 300 },
      9: { participants: 3, practiceCount: 25, durationSeconds: 300 },
    });
    const milestone = buildPracticePeriodReport(rows, month).milestone;
    expect(milestone).toMatchObject({
      text: '所选月份累计记录 100 遍',
      achievedDate: '2026-11-10',
      rangeStart: '2026-11-01',
      rangeEnd: '2026-11-30',
    });
  });

  it('月练习天数也能形成里程碑', () => {
    const month = { kind: 'month' as const, startKey: '2026-11-01', endKey: '2026-11-30' };
    const rows = daysFor('2026-11-01', {
      0: { participants: 1, practiceCount: 1, durationSeconds: 10 },
      1: { participants: 1, practiceCount: 1, durationSeconds: 10 },
      2: { participants: 1, practiceCount: 1, durationSeconds: 10 },
      3: { participants: 1, practiceCount: 1, durationSeconds: 10 },
    });
    expect(buildPracticePeriodReport(rows, month).milestone).toMatchObject({
      text: '所选月份累计记录 4 天练习',
      achievedDate: '2026-11-04',
    });
  });
});

describe('站点使用汇总', () => {
  it('校验字段、日期与计数范围', () => {
    expect(normalizeSiteUsageSnapshot({
      as_of_date: '2026-12-20',
      enabled_date: '2026-12-01',
      visited_browsers: '120',
      used_browsers: 30,
      used_today: '4',
    })).toEqual({
      asOfDate: '2026-12-20',
      enabledDate: '2026-12-01',
      visitedBrowsers: 120,
      usedBrowsers: 30,
      usedToday: 4,
    });
    expect(normalizeSiteUsageSnapshot({
      as_of_date: '2026-12-20',
      enabled_date: null,
      visited_browsers: 0,
      used_browsers: 0,
      used_today: 0,
    }).enabledDate).toBeNull();
    expect(() => normalizeSiteUsageSnapshot({
      as_of_date: '2026-12-20', enabled_date: '2026-12-21',
      visited_browsers: 1, used_browsers: 0, used_today: 0,
    })).toThrow(/enabled_date/);
    expect(() => normalizeSiteUsageSnapshot({
      as_of_date: '2026-02-30', enabled_date: null,
      visited_browsers: 1, used_browsers: 0, used_today: 0,
    })).toThrow(/as_of_date/);
    expect(() => normalizeSiteUsageSnapshot({
      as_of_date: '2026-12-20', enabled_date: null,
      visited_browsers: 5, used_browsers: 6, used_today: 0,
    })).toThrow(/used_browsers/);
    expect(() => normalizeSiteUsageSnapshot({
      as_of_date: '2026-12-20', enabled_date: null,
      visited_browsers: 5, used_browsers: 3, used_today: 4,
    })).toThrow(/used_today/);
    expect(() => normalizeSiteUsageSnapshot({
      as_of_date: '2026-12-20', enabled_date: null,
      visited_browsers: -1, used_browsers: 0, used_today: 0,
    })).toThrow(/visited_browsers/);
    expect(() => normalizeSiteUsageSnapshot({
      as_of_date: '2026-12-20', enabled_date: null,
      visited_browsers: 5, used_browsers: 1, used_today: 0,
      nickname: '明细数据',
    })).toThrow(/nickname/);
  });

  it('访问数为 0 时不显示占比', () => {
    const zero = normalizeSiteUsageSnapshot({
      as_of_date: '2026-12-20', enabled_date: null,
      visited_browsers: 0, used_browsers: 0, used_today: 0,
    });
    expect(summarizeSiteUsage(zero).usageRatio).toBeNull();
    expect(formatUsageRatio(null)).toBe('');
    const normal = normalizeSiteUsageSnapshot({
      as_of_date: '2026-12-20', enabled_date: '2026-12-01',
      visited_browsers: 40, used_browsers: 10, used_today: 2,
    });
    expect(summarizeSiteUsage(normal).usageRatio).toBe(0.25);
    expect(formatUsageRatio(0.25)).toBe('25.0%');
  });

  it('相邻快照计算净增量；时间区间与起点/回退中断比较', () => {
    const snapshot = (
      asOfDate: string,
      enabledDate: string | null,
      visitedBrowsers: number,
      usedBrowsers: number,
    ): SiteUsageSnapshot => ({
      asOfDate, enabledDate, visitedBrowsers, usedBrowsers, usedToday: 1,
    });
    const history = buildSiteUsageHistory([
      snapshot('2026-12-20', '2026-12-01', 120, 30),
      snapshot('2026-12-15', '2026-12-01', 100, 25),
      snapshot('2026-12-21', '2026-12-01', 130, 31),
      snapshot('2026-12-22', '2026-12-02', 140, 32),
      snapshot('2026-12-23', '2026-12-02', 139, 33),
      snapshot('2026-12-24', null, 150, 34),
    ]);
    expect(history.map(entry => entry.snapshot.asOfDate)).toEqual([
      '2026-12-15', '2026-12-20', '2026-12-21', '2026-12-22', '2026-12-23', '2026-12-24',
    ]);
    expect(history[0]?.change).toBeNull();
    expect(history[1]?.change).toMatchObject({
      visitedBrowsers: 20,
      usedBrowsers: 5,
      intervalStart: '2026-12-15',
      intervalEnd: '2026-12-20',
      intervalDays: 5,
    });
    expect(history[2]?.change).toMatchObject({ visitedBrowsers: 10, usedBrowsers: 1 });
    expect(history[3]?.change).toBeNull();
    expect(history[3]?.breakReason).toContain('统计起点变化');
    expect(history[4]?.change).toBeNull();
    expect(history[4]?.breakReason).toContain('累计值回退');
    expect(history[5]?.change).toBeNull();
    expect(history[5]?.breakReason).toContain('统计起点缺失');
  });
});

describe('社区公开汇总导出', () => {
  it('只导出日期范围内的白名单字段，剔除头像、昵称、账号与设备信息', () => {
    const rows = [
      {
        date: '2026-12-14',
        participants: 2,
        practiceCount: 5,
        durationSeconds: 120,
        participantAvatars: ['https://images.xxapi.cn/images/head/a.jpg'],
        participantNicknames: ['小甲'],
        accountId: 'secret-account',
        deviceId: 'secret-device',
      },
      {
        date: '2026-12-20',
        participants: 1,
        practiceCount: 3,
        durationSeconds: 0,
        participantNicknames: ['小乙'],
      },
      { date: '2026-12-21', participants: 1, practiceCount: 1, durationSeconds: 10 },
    ];
    const exported = buildCommunityPracticeExport(
      rows,
      '2026-12-14',
      '2026-12-20',
      new Date('2026-12-21T00:00:00.000Z'),
    );
    expect(exported.format).toBe('hh-jianpu-community-practice');
    expect(exported.version).toBe(1);
    expect(exported.startDate).toBe('2026-12-14');
    expect(exported.endDate).toBe('2026-12-20');
    expect(exported.days).toEqual([
      { date: '2026-12-14', participants: 2, practiceCount: 5, durationSeconds: 120 },
      { date: '2026-12-20', participants: 1, practiceCount: 3, durationSeconds: 0 },
    ]);
    const text = serializeCommunityPracticeExport(exported);
    expect(text).not.toContain('avatar');
    expect(text).not.toContain('nickname');
    expect(text).not.toContain('小甲');
    expect(text).not.toContain('secret');
    expect(JSON.parse(text)).toEqual(exported);
  });
});
