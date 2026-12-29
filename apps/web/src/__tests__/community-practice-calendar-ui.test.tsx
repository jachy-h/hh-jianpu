import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';

vi.mock('@radix-ui/react-dialog', async importOriginal => ({
  ...await importOriginal<typeof import('@radix-ui/react-dialog')>(),
  Portal: ({ children }: { children: React.ReactNode }) => children,
}));

vi.mock('react-dom', async () => {
  const actual = await vi.importActual<typeof import('react-dom')>('react-dom');
  return { ...actual, createPortal: (node: React.ReactNode) => node };
});

import CommunityPracticeCalendar, {
  CommunityPracticeAboutDialog,
  CommunityPracticeCalendarView,
  CommunityPracticeParticipantProfile,
  type CommunityPracticeCalendarViewProps,
} from '../components/CommunityScores/CommunityPracticeCalendar';
import MyScoresPracticePanel from '../components/MyScores/MyScoresPracticePanel';
import { shouldShowCommunityPracticeCalendar } from '../communityScoresConfig';
import { shouldShowPracticePanel } from '../practicePanelConfig';

vi.mock('../services/communityScores', () => ({
  communityConfigured: false,
  getCommunityClient: vi.fn(async () => { throw new Error('unused'); }),
}));

import { communityPracticeCalendarText as copy } from '../communityPracticeCalendarConfig';
import { buildCommunityPracticeCalendar } from '../services/communityPracticeCalendar';
import { buildPracticeHeatmap } from '../services/practiceLog';

const TODAY = new Date(2026, 11, 19, 12);
const AVATAR_A = 'https://images.xxapi.cn/images/head/calendar_a.jpg';
const AVATAR_B = 'https://images.xxapi.cn/images/head/calendar_b.png';
const noop = () => undefined;

function buildProps(overrides: Partial<CommunityPracticeCalendarViewProps> = {}): CommunityPracticeCalendarViewProps {
  const rows = [{
    date: '2026-12-18',
    participant_count: 3,
    practice_count: 10,
    duration_seconds: 50,
    participant_avatars: [AVATAR_A, null, AVATAR_B],
    participant_nicknames: ['小甲', null, '小丙'],
  }];
  const calendar = buildCommunityPracticeCalendar(rows, TODAY);
  return {
    status: 'ready',
    calendar,
    visibleWeeks: calendar.weeks,
    today: TODAY,
    selectedDateKey: '2026-12-19',
    activeDateKey: '2026-12-19',
    canPrevDay: true,
    canNextDay: false,
    isTodaySelected: true,
    onRetry: noop,
    onSelectDate: noop,
    onHoverDate: noop,
    onPrevDay: noop,
    onNextDay: noop,
    onBackToToday: noop,
    onOpenAbout: noop,
    onGridKeyDown: noop,
    ...overrides,
  };
}

describe('社区练习记录卡片', () => {
  it('有历史数据但今天未达门槛时仍显示网格，并展示公开汇总与读屏语义', () => {
    const html = renderToStaticMarkup(<CommunityPracticeCalendarView {...buildProps()} />);
    expect(html).toContain(copy.heading);
    expect(html).toContain('今天　暂无公开数据');
    expect(html).toContain('role="slider"');
    expect(html).toContain(`aria-label="${copy.gridAriaLabel}"`);
    expect(html).toContain('aria-valuetext="今天　暂无公开数据"');
    expect(html).toContain('aria-valuenow="');
    expect(html).toContain('aria-valuemax="');
    expect(html).toContain(`aria-label="${copy.prevDay}"`);
    expect(html).toContain('lucide-chevron-left');
    expect(html).toContain('lucide-chevron-right');
    expect(html).toContain(`aria-label="${copy.nextDay}"`);
    expect(html.match(/data-date-key="/g)).toHaveLength(53 * 7);
    expect(html).toContain(copy.scope);
    expect(html).toContain(copy.about);
    expect(html).toContain(copy.legendPeople);
    expect(html).toContain(copy.legendAriaLabel);
    expect(html).not.toContain(copy.empty);
    expect(html).not.toContain('下载练习记录');
  });

  it('悬停/选中其他日期显示当天人数、遍数与时长，并可回到今天', () => {
    const html = renderToStaticMarkup(
      <CommunityPracticeCalendarView
        {...buildProps({
          selectedDateKey: '2026-12-18',
          activeDateKey: '2026-12-18',
          isTodaySelected: false,
          canNextDay: true,
        })}
      />,
    );
    expect(html).toContain('12月18日　3 人');
    expect(html).toContain(' · 10 遍 · 50 秒');
    expect(html.match(/data-community-practice-avatar="/g)).toHaveLength(3);
    expect(html.match(/data-community-practice-avatar-more="/g)).toBeNull();
    expect(html).toContain(`src="${AVATAR_A}"`);
    expect(html).toContain(`src="${AVATAR_B}"`);
    expect(html).toContain('type="button"');
    expect(html).toContain(`aria-label="${copy.participantAvatarAriaLabel('小甲')}"`);
    expect(html).toContain(`aria-label="${copy.participantAvatarAriaLabel(copy.participantFallbackNickname)}"`);
    expect(html).toContain(`aria-label="${copy.participantAvatarAriaLabel('小丙')}"`);
    expect(html).toContain(`aria-label="${copy.participantStackAriaLabel}"`);
    expect(html).not.toContain('aria-hidden="true"><button type="button" data-community-practice-avatar=""');
    expect(html).toContain(copy.backToToday);
    expect(html).toContain('practice-calendar-fit');
    expect(html).toContain('bg-success-fill/20');
    expect(html).toContain('ring-1 ring-link');
  });

  it('超过 5 个参与者时最多渲染 5 个头像，并显示 +N 省略徽标', () => {
    const rows = [{
      date: '2026-12-18',
      participant_count: 8,
      practice_count: 20,
      duration_seconds: 80,
      participant_avatars: [AVATAR_A, null, AVATAR_B, AVATAR_A, null],
      participant_nicknames: ['甲', '乙', '丙', '丁', '戊'],
    }];
    const calendar = buildCommunityPracticeCalendar(rows, TODAY);
    const html = renderToStaticMarkup(
      <CommunityPracticeCalendarView
        {...buildProps({
          calendar,
          visibleWeeks: calendar.weeks,
          selectedDateKey: '2026-12-18',
          activeDateKey: '2026-12-18',
          isTodaySelected: false,
        })}
      />,
    );
    expect(html.match(/data-community-practice-avatar="/g)).toHaveLength(5);
    expect(html.match(/data-community-practice-avatar-more="/g)).toHaveLength(1);
    expect(html).toContain(copy.avatarMore(3));
    expect(html).toContain(`aria-label="${copy.participantAvatarAriaLabel('甲')}"`);
    expect(html).toContain(`aria-label="${copy.participantAvatarAriaLabel('戊')}"`);
    expect(html).not.toContain(copy.participantAvatarAriaLabel(copy.avatarMore(3)));
    expect(html).toContain('12月18日　8 人');
    expect(html).toContain(' · 20 遍 · 1 分钟 20 秒');
  });

  it('旧响应没有头像列表时不渲染头像栈与省略徽标', () => {
    const calendar = buildCommunityPracticeCalendar([{
      date: '2026-12-18',
      participant_count: 8,
      practice_count: 20,
      duration_seconds: 80,
      participant_avatars: [],
      participant_nicknames: [],
    }], TODAY);
    const html = renderToStaticMarkup(
      <CommunityPracticeCalendarView
        {...buildProps({
          calendar,
          visibleWeeks: calendar.weeks,
          selectedDateKey: '2026-12-18',
          activeDateKey: '2026-12-18',
          isTodaySelected: false,
        })}
      />,
    );
    expect(html).not.toContain('data-community-practice-avatar');
    expect(html).toContain('12月18日　8 人');
  });

  it('旧数据当日时长为 0 时显示「时长未记录」', () => {
    const calendar = buildCommunityPracticeCalendar([
      { date: '2026-12-18', participant_count: 3, practice_count: 10, duration_seconds: 0, participant_avatars: [AVATAR_A], participant_nicknames: ['小甲'] },
    ], TODAY);
    const html = renderToStaticMarkup(
      <CommunityPracticeCalendarView
        {...buildProps({
          calendar,
          visibleWeeks: calendar.weeks,
          selectedDateKey: '2026-12-18',
          activeDateKey: '2026-12-18',
          isTodaySelected: false,
        })}
      />,
    );
    expect(html).toContain('12月18日　3 人');
    expect(html).toContain(' · 10 遍 · 时长未记录');
  });

  it('可见区没有任何公开数据时显示空状态提示，仍可打开统计说明', () => {
    const emptyCalendar = buildCommunityPracticeCalendar([], TODAY);
    const html = renderToStaticMarkup(
      <CommunityPracticeCalendarView
        {...buildProps({ calendar: emptyCalendar, visibleWeeks: emptyCalendar.weeks })}
      />,
    );
    expect(html).toContain(copy.empty);
    expect(html).toContain(copy.about);
    expect(html).toContain(copy.scope);
    expect(html).not.toContain('practice-heatmap-cell');
    expect(html).not.toContain('下载练习记录');
  });

  it('加载中保留卡片高度；失败显示重试；未配置社区沿用不可用提示', () => {
    const loading = renderToStaticMarkup(
      <CommunityPracticeCalendarView
        {...buildProps({ status: 'loading', calendar: null, visibleWeeks: [] })}
      />,
    );
    expect(loading).toContain(copy.loading);
    expect(loading).toContain('community-skeleton-bar');
    expect(loading).not.toContain('animate-spin');
    expect(loading).toContain('min-h-[122px]');
    expect(loading).toContain(copy.heading);

    const failed = renderToStaticMarkup(
      <CommunityPracticeCalendarView
        {...buildProps({ status: 'error', calendar: null, visibleWeeks: [] })}
      />,
    );
    expect(failed).toContain(copy.loadError);
    expect(failed).toContain(copy.retry);
    expect(failed).toContain('role="alert"');
    expect(failed).not.toContain('practice-heatmap-cell');
    expect(failed).not.toContain('下载练习记录');

    const unavailable = renderToStaticMarkup(
      <CommunityPracticeCalendarView
        {...buildProps({ status: 'unavailable', calendar: null, visibleWeeks: [] })}
      />,
    );
    expect(unavailable).toContain('社区分享暂不可用。');
    expect(unavailable).toContain('<svg');
    expect(unavailable).not.toContain('下载练习记录');
  });

  it('头像资料气泡展示较大头像与昵称，昵称缺失回退「社区乐友」', () => {
    const withNickname = renderToStaticMarkup(
      <CommunityPracticeParticipantProfile nickname=" 小甲 " avatarUrl={AVATAR_A} />,
    );
    expect(withNickname).toContain('data-community-practice-popover');
    expect(withNickname).toContain(`src="${AVATAR_A}"`);
    expect(withNickname).toContain('data-community-practice-nickname');
    expect(withNickname).toContain('>小甲<');
    expect(withNickname).toContain('h-9 w-9');

    const withoutNickname = renderToStaticMarkup(
      <CommunityPracticeParticipantProfile nickname={null} avatarUrl={null} />,
    );
    expect(withoutNickname).not.toContain('<img');
    expect(withoutNickname).toContain('<svg');
    expect(withoutNickname).toContain(`>${copy.participantFallbackNickname}<`);

    const legacyAvatarsOnly = buildCommunityPracticeCalendar([{
      date: '2026-12-18',
      participant_count: 1,
      practice_count: 2,
      duration_seconds: 10,
      participant_avatars: [AVATAR_A],
      participant_nicknames: [],
    }], TODAY);
    const html = renderToStaticMarkup(
      <CommunityPracticeCalendarView
        {...buildProps({
          calendar: legacyAvatarsOnly,
          visibleWeeks: legacyAvatarsOnly.weeks,
          selectedDateKey: '2026-12-18',
          activeDateKey: '2026-12-18',
          isTodaySelected: false,
        })}
      />,
    );
    expect(html).toContain(`aria-label="${copy.participantAvatarAriaLabel(copy.participantFallbackNickname)}"`);
  });

  it('统计说明写明范围、日期、人数门槛与管理路径', () => {
    vi.stubGlobal('document', { body: {} });
    try {
      const html = renderToStaticMarkup(<CommunityPracticeAboutDialog open onClose={noop} />);
      expect(html).toContain(copy.aboutTitle);
      for (const paragraph of copy.aboutParagraphs) {
        expect(html).toContain(paragraph);
      }
      expect(html).toContain('所有曲谱');
      expect(html).toContain('本地日期');
      expect(html).toContain('至少有 1 个账号');
      expect(html).toContain('参与社区统计');
      expect(html).toContain('昵称与头像');
      expect(html).toContain(copy.participantFallbackNickname);
      expect(html).toContain(copy.aboutClose);
    } finally {
      vi.unstubAllGlobals();
    }
  });
});

describe('我的谱子底部练习记录切换', () => {
  it('社区分类选中且未搜索时才显示社区记录', () => {
    expect(shouldShowCommunityPracticeCalendar('community', false)).toBe(true);
    expect(shouldShowCommunityPracticeCalendar('community', true)).toBe(false);
    expect(shouldShowCommunityPracticeCalendar('mine', false)).toBe(false);
    expect(shouldShowCommunityPracticeCalendar('examples', false)).toBe(false);
  });

  it('社区分类不显示个人下载入口与个人数据；搜索与个人分类保留个人热力图', () => {
    const personalData = buildPracticeHeatmap({ '2026-12-19': 7, '2026-12-18': 2 }, TODAY);

    const community = renderToStaticMarkup(
      <MyScoresPracticePanel libraryTab="community" isSearching={false} personalData={personalData} />,
    );
    expect(community).toContain(copy.heading);
    expect(community).not.toContain('practice-heatmap-heading');
    expect(community).not.toContain('下载练习记录');
    expect(community).not.toContain('练习 9 遍');

    const searching = renderToStaticMarkup(
      <MyScoresPracticePanel libraryTab="community" isSearching personalData={personalData} />,
    );
    expect(searching).toContain('practice-heatmap-heading');
    expect(searching).toContain('下载练习记录');
    expect(searching).toContain('过去一年练习 9 遍 · 坚持 2 天');
    expect(searching).not.toContain('community-practice-heading');

    const mine = renderToStaticMarkup(
      <MyScoresPracticePanel libraryTab="mine" isSearching={false} personalData={personalData} />,
    );
    expect(mine).toContain('下载练习记录');
    expect(mine).not.toContain('community-practice-heading');
  });

  it('示例曲谱与竹笛入门不显示练习记录', () => {
    const personalData = buildPracticeHeatmap({ '2026-12-19': 7 }, TODAY);

    expect(shouldShowPracticePanel('examples')).toBe(false);
    expect(shouldShowPracticePanel('bamboo')).toBe(false);
    expect(shouldShowPracticePanel('mine')).toBe(true);
    expect(shouldShowPracticePanel('community')).toBe(true);

    const examples = renderToStaticMarkup(
      <MyScoresPracticePanel libraryTab="examples" isSearching={false} personalData={personalData} />,
    );
    expect(examples).toBe('');
    const bamboo = renderToStaticMarkup(
      <MyScoresPracticePanel libraryTab="bamboo" isSearching={false} personalData={personalData} />,
    );
    expect(bamboo).toBe('');
  });

  it('未挂载搜索时社区卡片只渲染自己的加载/不可用状态，不回退个人数据', () => {
    const html = renderToStaticMarkup(<CommunityPracticeCalendar />);
    expect(html).toContain(copy.heading);
    expect(html).not.toContain('下载练习记录');
    expect(html).not.toContain('>练习记录</h2>');
  });
});
