import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import CommunityPracticeReport from '../components/CommunityScores/CommunityPracticeReport';
import { communityPracticeReportText as reportCopy } from '../communityPracticeReportConfig';
import { buildCommunityPracticeCalendar, type CommunityPracticeCalendarDayRow } from '../services/communityPracticeCalendar';
import { communityPracticeCalendarText as calendarCopy } from '../communityPracticeCalendarConfig';

const TODAY = new Date(2026, 11, 21, 12);
const AVATAR = 'https://images.xxapi.cn/images/head/report_a.jpg';

function sampleRows(): readonly CommunityPracticeCalendarDayRow[] {
  const entries: [string, number, number, number][] = [
    ['2026-12-14', 2, 6, 1800],
    ['2026-12-15', 1, 3, 600],
    ['2026-12-16', 3, 8, 2400],
    ['2026-12-17', 2, 5, 1200],
    ['2026-12-18', 4, 9, 3000],
    ['2026-12-19', 2, 11, 1800],
  ];
  return entries.map(([date, participants, practiceCount, durationSeconds]) => ({
    date,
    participant_count: participants,
    practice_count: practiceCount,
    duration_seconds: durationSeconds,
    participant_avatars: [AVATAR],
    participant_nicknames: ['小甲'],
  }));
}

describe('社区练习周报 / 月报', () => {
  it('默认展示上周摘要与副标题，可切换周月、查看每天与导出公开汇总', () => {
    const rows = sampleRows();
    const calendar = buildCommunityPracticeCalendar(rows, TODAY);
    const html = renderToStaticMarkup(
      <CommunityPracticeReport status="ready" rows={rows} today={TODAY} calendar={calendar} />,
    );
    expect(html).toContain(reportCopy.heading);
    expect(html).toContain('上周有 6 天留下了练习记录，其中 5 天有多个账号练习。');
    expect(html).toContain('12月14日至20日 · 共 42 遍 · 已记录 3 小时');
    expect(html).toContain(reportCopy.viewDaily);
    expect(html).toContain(reportCopy.weekTab);
    expect(html).toContain(reportCopy.monthTab);
    expect(html).toContain(reportCopy.exportButton);
    expect(html).toContain('aria-pressed="true"');
    expect(html).not.toContain(AVATAR);
    expect(html).not.toContain('小甲');
    expect(html).not.toContain(' nickname');
  });

  it('空周期显示暂无公开记录与最近记录回看入口', () => {
    const rows: CommunityPracticeCalendarDayRow[] = [{
      date: '2026-11-30',
      participant_count: 2,
      practice_count: 4,
      duration_seconds: 60,
      participant_avatars: [AVATAR],
      participant_nicknames: ['小甲'],
    }];
    const calendar = buildCommunityPracticeCalendar(rows, TODAY);
    const html = renderToStaticMarkup(
      <CommunityPracticeReport status="ready" rows={rows} today={TODAY} calendar={calendar} />,
    );
    expect(html).toContain('上周暂无公开练习记录。');
    expect(html).toContain(reportCopy.latestRecordedPrefix);
    expect(html).toContain(reportCopy.jumpLatest);
    expect(html).not.toContain('无人使用');
  });

  it('加载、失败与未配置沿用原有状态，不展示假数字', () => {
    const loading = renderToStaticMarkup(
      <CommunityPracticeReport status="loading" rows={[]} today={TODAY} calendar={null} />,
    );
    expect(loading).toContain(calendarCopy.loading);
    const failed = renderToStaticMarkup(
      <CommunityPracticeReport status="error" rows={[]} today={TODAY} calendar={null} />,
    );
    expect(failed).toContain(calendarCopy.loadError);
    expect(failed).toContain('role="alert"');
    const unavailable = renderToStaticMarkup(
      <CommunityPracticeReport status="unavailable" rows={[]} today={TODAY} calendar={null} />,
    );
    expect(unavailable).toContain('社区分享暂不可用。');
  });
});
