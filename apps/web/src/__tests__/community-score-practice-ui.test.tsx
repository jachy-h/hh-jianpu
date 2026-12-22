import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';

vi.mock('react-dom', async () => {
  const actual = await vi.importActual<typeof import('react-dom')>('react-dom');
  return { ...actual, createPortal: (node: React.ReactNode) => node };
});

import CommunityScorePracticeAvatars, {
  CommunityScorePracticeReceipt,
} from '../components/CommunityScores/CommunityScorePracticeAvatars';
import type { CommunityScorePracticeSummary } from '../services/communityScorePractice';
import { communityScorePracticeText as copy } from '../communityScorePracticeConfig';

const AVATAR_A = 'https://images.xxapi.cn/images/head/practice_a.jpg';
const AVATAR_B = 'https://images.xxapi.cn/images/head/practice_b.png';
const AVATAR_C = 'https://images.xxapi.cn/images/head/practice_c.png';

function summary(overrides: Partial<CommunityScorePracticeSummary> = {}): CommunityScorePracticeSummary {
  return {
    scoreId: '00000000-0000-4000-8000-0000000000a1',
    participantCount: 2,
    participantAvatars: [AVATAR_A, AVATAR_B],
    participantNicknames: ['Jachy', 'Amy'],
    lastPracticedAt: '2026-12-19T06:30:00.000Z',
    ...overrides,
  };
}

describe('社区曲谱卡片练习者头像栈', () => {
  it('最多显示 3 个头像，超过 3 人显示 +N 徽标与完整无障碍说明', () => {
    const html = renderToStaticMarkup(
      <CommunityScorePracticeAvatars summary={summary({
        participantCount: 7,
        participantAvatars: [AVATAR_A, null, AVATAR_B, AVATAR_C],
        participantNicknames: ['Jachy', null, '张三', '第四'],
      })} />,
    );
    expect(html).toContain('data-community-score-practice-stack');
    expect(html.match(/<img/g)).toHaveLength(2);
    expect(html.match(/<svg/g)).toHaveLength(1);
    expect(html).toContain('data-community-score-practice-more');
    expect(html).toContain(copy.avatarMore(4));
    expect(html).toContain(`aria-label="${copy.participantStackAriaLabel(7)}：`);
    expect(html).toContain('Jachy、社区乐友、张三 等 7 人练习过，最近一次 2026-12-19 14:30 练习');
    expect(html).not.toContain('第四');
  });

  it('3 人及以下不显示 +N，0 人或无摘要不渲染', () => {
    const three = renderToStaticMarkup(
      <CommunityScorePracticeAvatars summary={summary({
        participantCount: 3,
        participantAvatars: [AVATAR_A, null, AVATAR_B],
        participantNicknames: ['Jachy', 'Amy', '张三'],
      })} />,
    );
    expect(three.match(/<img/g)).toHaveLength(2);
    expect(three.match(/<svg/g)).toHaveLength(1);
    expect(three).not.toContain('data-community-score-practice-more');

    expect(renderToStaticMarkup(
      <CommunityScorePracticeAvatars summary={summary({ participantCount: 0, participantAvatars: [], participantNicknames: [] })} />,
    )).toBe('');
    expect(renderToStaticMarkup(<CommunityScorePracticeAvatars />)).toBe('');
  });

  it('小票展示名单人数与北京时间最近练习，含小票结构与 time 语义', () => {
    const html = renderToStaticMarkup(
      <CommunityScorePracticeReceipt summary={summary({
        participantCount: 12,
        participantAvatars: [AVATAR_A, AVATAR_B],
        participantNicknames: ['Jachy', 'Amy', '张三'],
      })} />,
    );
    expect(html).toContain('data-hh-receipt');
    expect(html).toContain('data-hh-receipt-head');
    expect(html).toContain('data-hh-receipt-body');
    expect(html).toContain('data-hh-receipt-foot');
    expect(html).toContain(copy.receiptTitle);
    expect(html).toContain('Jachy、Amy、张三 等 12 人练习过');
    expect(html).toContain(copy.recentPracticeLabel);
    expect(html).toContain('dateTime="2026-12-19T06:30:00.000Z"');
    expect(html).toContain('2026-12-19 14:30');
    expect(html).toContain(copy.recentPracticeSuffix);
    expect(html).toContain('hh-receipt-names');
    expect(html).toContain('hh-receipt-label');
    expect(html.match(/class="hh-receipt-rule"/g)).toHaveLength(2);
    expect(html).not.toContain('data-community-score-practice-change');
  });

  it('主动查看详情时可在小票内显示相对上次查看的增长提示', () => {
    const html = renderToStaticMarkup(
      <CommunityScorePracticeReceipt
        summary={summary({ participantCount: 7 })}
        changeNotice={copy.participantChange(2)}
      />,
    );
    expect(html).toContain('data-community-score-practice-change');
    expect(html).toContain('比上次查看多 2 个账号练过');
  });
});
