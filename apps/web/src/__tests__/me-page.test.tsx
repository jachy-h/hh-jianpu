import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';

vi.mock('../components/Layout/TopBar', () => ({
  default: ({ backTo }: { readonly backTo?: string }) => (
    <div data-testid="topbar" data-back-to={backTo} />
  ),
}));
vi.mock('../components/CommunityScores/CommunityAccountCenter', () => ({
  default: () => <div data-testid="account-center" />,
}));

import MePage from '../pages/MePage';
import CommunityLoginPanel from '../components/CommunityScores/CommunityLoginPanel';
import { communityText as copy } from '../communityScoresConfig';

const noop = () => undefined;

describe('个人中心页面', () => {
  it('展示返回入口与账号中心内容，不再输出可见标题说明', () => {
    const html = renderToStaticMarkup(<MePage />);
    expect(html).toContain('data-testid="topbar"');
    expect(html).toContain('data-back-to="/"');
    expect(html).toContain(`<h1 class="sr-only">${copy.accountPageTitle}</h1>`);
    expect(html).not.toContain('ui-page-title');
    expect(html).not.toContain('管理社区账号资料、已分享的曲谱与个人练习记录');
    expect(html).toContain('data-testid="account-center"');
  });

  it('未登录登录面板展示标题说明、模式标签与字段规则', () => {
    const html = renderToStaticMarkup(<CommunityLoginPanel onAuthenticated={noop} />);
    expect(html).toContain(copy.accountAuthTitle);
    expect(html).toContain(copy.accountAuthDescription);
    expect(html).toContain('role="tablist"');
    expect(html).toContain(copy.login);
    expect(html).toContain(copy.register);
    expect(html).toContain(copy.loginIdentifier);
    expect(html).toContain(copy.loginIdentifierHint);
    expect(html).not.toContain('邀请码');
    expect(html).toContain(copy.practiceMergeOnLogin);
  });
});
