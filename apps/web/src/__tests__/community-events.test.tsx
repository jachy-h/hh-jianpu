import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';

vi.mock('../components/ui/Tooltip', () => ({
  default: ({ content, children }: { content: React.ReactNode; children: React.ReactElement }) =>
    React.cloneElement(children as React.ReactElement<Record<string, unknown>>, {
      'data-tooltip': typeof content === 'string' ? content : '',
    }),
}));

vi.mock('react-router-dom', () => ({
  Link: ({ to, children, ...rest }: { to: string; children?: React.ReactNode } & Record<string, unknown>) => (
    <a href={to} {...rest}>{children}</a>
  ),
}));

import { CommunityAccountButtonView } from '../components/CommunityScores/CommunityAccountButton';
import {
  notifyCommunityAccountChanged,
  notifyCommunityPracticeChanged,
  notifyCommunityScoresChanged,
  subscribeCommunityAccountChanged,
  subscribeCommunityPracticeChanged,
  subscribeCommunityScoresChanged,
} from '../services/communityEvents';

const AVATAR_URL = 'https://images.xxapi.cn/images/head/entry.jpg';
const noop = () => undefined;

describe('顶栏社区账号入口悬浮提示', () => {
  it('未登录提示登录社区账号', () => {
    const html = renderToStaticMarkup(
      <CommunityAccountButtonView visible nickname="" avatarUrl={null} onClick={noop} />,
    );
    expect(html).toContain('data-tooltip="登录社区账号"');
  });

  it('hover 显示昵称而非「社区账号 · 昵称」', () => {
    const html = renderToStaticMarkup(
      <CommunityAccountButtonView visible nickname=" 小星星 " avatarUrl={AVATAR_URL} onClick={noop} />,
    );
    expect(html).toContain('data-tooltip="小星星"');
    expect(html).not.toContain('data-tooltip="社区账号 · 小星星"');
  });
});

describe('社区变更事件', () => {
  it('通知与订阅按事件类型配对，取消订阅后不再触发', () => {
    const target = new EventTarget();
    vi.stubGlobal('window', target);
    try {
      let account = 0;
      let scores = 0;
      let practice = 0;
      const unsubscribeAccount = subscribeCommunityAccountChanged(() => { account += 1; });
      const unsubscribeScores = subscribeCommunityScoresChanged(() => { scores += 1; });
      const unsubscribePractice = subscribeCommunityPracticeChanged(() => { practice += 1; });

      notifyCommunityAccountChanged();
      notifyCommunityScoresChanged();
      notifyCommunityPracticeChanged();
      expect([account, scores, practice]).toEqual([1, 1, 1]);

      unsubscribeAccount();
      unsubscribeScores();
      unsubscribePractice();
      notifyCommunityAccountChanged();
      notifyCommunityScoresChanged();
      notifyCommunityPracticeChanged();
      expect([account, scores, practice]).toEqual([1, 1, 1]);
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
