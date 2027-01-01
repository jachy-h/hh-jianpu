import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import CommunityAvatar from '../components/CommunityScores/CommunityAvatar';
import CommunityIdentityCard from '../components/CommunityScores/CommunityIdentityCard';
import CommunityProfileEditor from '../components/CommunityScores/CommunityProfileEditor';
import {
  communityAvatarText as avatarCopy,
  isCommunityAvatarUrl,
  parseCommunityAvatarApiResponse,
} from '../communityAvatars';
import { fetchRandomCommunityAvatar } from '../services/communityAvatarApi';
import { communityText as copy, formatCommunityAccountLabel } from '../communityScoresConfig';
import { CommunityAccountButtonView } from '../components/CommunityScores/CommunityAccountButton';

vi.mock('react-router-dom', () => ({
  Link: ({ to, children, ...rest }: { to: string; children?: React.ReactNode } & Record<string, unknown>) => (
    <a href={to} {...rest}>{children}</a>
  ),
}));

const noop = () => undefined;
const AVATAR_URL = 'https://images.xxapi.cn/images/head/5379702217.jpg';

describe('xxapi 随机头像接口', () => {
  it('校验只接受 xxapi 返回的 https 图片地址', () => {
    expect(isCommunityAvatarUrl(AVATAR_URL)).toBe(true);
    expect(isCommunityAvatarUrl('https://images.xxapi.cn/images/head/2726174921.png')).toBe(true);
    expect(isCommunityAvatarUrl('http://images.xxapi.cn/images/head/1.jpg')).toBe(false);
    expect(isCommunityAvatarUrl('https://evil.example/images/head/1.jpg')).toBe(false);
    expect(isCommunityAvatarUrl('https://images.xxapi.cn/images/head/../1.jpg')).toBe(false);
    expect(isCommunityAvatarUrl('https://images.xxapi.cn/images/head/1.svg')).toBe(false);
    expect(isCommunityAvatarUrl('https://images.xxapi.cn/images/head/1.jpg\n')).toBe(false);
    expect(isCommunityAvatarUrl(null)).toBe(false);
  });

  it('解析接口 JSON 响应，拒绝非 200 或非法图片地址', () => {
    expect(parseCommunityAvatarApiResponse({
      code: 200, msg: '数据请求成功', data: AVATAR_URL,
    })).toBe(AVATAR_URL);
    expect(parseCommunityAvatarApiResponse({ code: 500, data: AVATAR_URL })).toBeNull();
    expect(parseCommunityAvatarApiResponse({ code: 200, data: 'https://evil.example/1.jpg' })).toBeNull();
    expect(parseCommunityAvatarApiResponse(null)).toBeNull();
  });

  it('调用随机头像接口并正确处理成功与失败', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    try {
      fetchMock.mockResolvedValueOnce({
        ok: true,
        json: async () => ({ code: 200, data: AVATAR_URL }),
      });
      await expect(fetchRandomCommunityAvatar()).resolves.toBe(AVATAR_URL);
      expect(fetchMock).toHaveBeenCalledWith('https://v2.xxapi.cn/api/head', expect.objectContaining({
        method: 'GET',
        referrerPolicy: 'no-referrer',
      }));

      fetchMock.mockResolvedValueOnce({ ok: false, json: async () => ({}) });
      await expect(fetchRandomCommunityAvatar()).rejects.toThrow(avatarCopy.randomAvatarError);

      fetchMock.mockResolvedValueOnce({ ok: true, json: async () => ({ code: 200, data: 'https://evil.example/a.jpg' }) });
      await expect(fetchRandomCommunityAvatar()).rejects.toThrow(avatarCopy.randomAvatarError);

      fetchMock.mockRejectedValueOnce(new Error('network down'));
      await expect(fetchRandomCommunityAvatar()).rejects.toThrow('network down');
    } finally {
      vi.unstubAllGlobals();
    }
  });
});

describe('社区头像组件', () => {
  it('未设置头像时渲染通用占位图而非内置头像', () => {
    const html = renderToStaticMarkup(<CommunityAvatar />);
    expect(html).toContain('role="img"');
    expect(html).toContain(avatarCopy.avatarAlt(avatarCopy.defaultAvatarLabel));
    expect(html).toContain('<svg');
    expect(html).not.toContain('<img');
  });

  it('随机头像渲染为图片并禁止携带 referrer，非法地址回退占位图', () => {
    const external = renderToStaticMarkup(<CommunityAvatar avatarUrl={AVATAR_URL} />);
    expect(external).toContain('<img');
    expect(external).toContain(`src="${AVATAR_URL}"`);
    expect(external).toContain('referrerPolicy="no-referrer"');
    expect(external).toContain(avatarCopy.avatarAlt(avatarCopy.randomAvatarLabel));
    expect(external).not.toContain('<svg');

    const invalid = renderToStaticMarkup(<CommunityAvatar avatarUrl="https://evil.example/a.jpg" />);
    expect(invalid).toContain('<svg');
    expect(invalid).not.toContain('<img');
  });

  it('装饰性头像不暴露 img 语义', () => {
    const decorative = renderToStaticMarkup(<CommunityAvatar avatarUrl={AVATAR_URL} decorative />);
    expect(decorative).toContain('aria-hidden="true"');
    expect(decorative).not.toContain('role="img"');
  });
});

describe('社区账号按钮入口', () => {
  const noop = () => undefined;

  const renderWithRouter = (node: React.ReactElement) => renderToStaticMarkup(node);

  it('已登录时展示随机头像，昵称不直接铺在按钮上，并链接到个人中心', () => {
    const html = renderWithRouter(
      <CommunityAccountButtonView visible nickname="小星星" avatarUrl={AVATAR_URL} onClick={noop} />,
    );
    expect(html).toContain(`src="${AVATAR_URL}"`);
    expect(html).toContain('h-6 w-6');
    expect(html).toContain(`aria-label="${copy.communityAccount} · 小星星"`);
    expect(html).toContain('href="/me"');
    expect(html).not.toContain('md:inline">小星星');
    expect(html).not.toContain(copy.login);
  });

  it('已登录位于个人中心时显示选中态', () => {
    const html = renderWithRouter(
      <CommunityAccountButtonView visible nickname="小星星" avatarUrl={null} active onClick={noop} />,
    );
    expect(html).toContain('href="/me"');
    expect(html).toContain('data-active="true"');
  });

  it('已登录但未设置头像时显示占位头像', () => {
    const html = renderWithRouter(
      <CommunityAccountButtonView visible nickname="小星星" avatarUrl={null} onClick={noop} />,
    );
    expect(html).toContain(`aria-label="${copy.communityAccount} · 小星星"`);
    expect(html).not.toContain('<img');
    expect(html).toContain('<svg');
  });

  it('未登录时显示「登录」按钮且不展示头像', () => {
    const html = renderWithRouter(
      <CommunityAccountButtonView visible nickname="" avatarUrl={AVATAR_URL} onClick={noop} />,
    );
    expect(html).toContain('aria-label="登录"');
    expect(html).toContain(`>${copy.login}</span>`);
    expect(html).not.toContain('href="/me"');
    expect(html).not.toContain('<img');
    expect(html).toContain('<svg');
  });

  it('未加载或不显示时不渲染入口', () => {
    const hidden = renderWithRouter(
      <CommunityAccountButtonView visible={false} nickname="小星星" avatarUrl={AVATAR_URL} onClick={noop} />,
    );
    expect(hidden).toBe('');
  });

  it('无障碍标签已登录显示带昵称的账号标签，未登录回退登录', () => {
    expect(formatCommunityAccountLabel(' 小星星 ')).toBe(`${copy.communityAccount} · 小星星`);
    expect(formatCommunityAccountLabel('')).toBe(copy.login);
    expect(formatCommunityAccountLabel(null)).toBe(copy.login);
  });
});

describe('社区账号身份卡', () => {
  const baseProps = {
    nickname: '小星星',
    avatarUrl: null,
    profileLoading: false,
    profileError: '',
    editing: false,
    onToggleEdit: noop,
    onRetryProfile: noop,
  } as const;

  it('展示昵称、社区账号标识、占位头像与编辑入口，默认不显示随机头像按钮', () => {
    const html = renderToStaticMarkup(<CommunityIdentityCard {...baseProps} />);
    expect(html).toContain(avatarCopy.cardAriaLabel);
    expect(html).toContain('小星星');
    expect(html).toContain(avatarCopy.cardBadge);
    expect(html).toContain(copy.accountHeaderSubtitle);
    expect(html).toContain(avatarCopy.editProfile);
    expect(html).not.toContain(avatarCopy.randomAvatar);
    expect(html).not.toContain('aria-pressed');
  });

  it('编辑时隐藏头部编辑入口，由编辑面板提供保存与取消', () => {
    const html = renderToStaticMarkup(<CommunityIdentityCard {...baseProps} editing />);
    expect(html).not.toContain(avatarCopy.editProfile);
    expect(html).not.toContain(avatarCopy.editProfileTip);
  });

  it('已设置随机头像时展示图片且不显示占位图', () => {
    const html = renderToStaticMarkup(<CommunityIdentityCard {...baseProps} avatarUrl={AVATAR_URL} />);
    expect(html).toContain('<img');
    expect(html).toContain(`src="${AVATAR_URL}"`);
    expect(html).toContain(avatarCopy.avatarAlt(avatarCopy.randomAvatarLabel));
    expect(html).not.toContain(avatarCopy.avatarAlt(avatarCopy.defaultAvatarLabel));
  });

  it('展示加载、失败重试与资料加载状态', () => {
    const loading = renderToStaticMarkup(<CommunityIdentityCard {...baseProps} profileLoading />);
    expect(loading).toContain(avatarCopy.loadingProfile);
    expect(loading).toContain('aria-busy="true"');

    const loadFailed = renderToStaticMarkup(
      <CommunityIdentityCard {...baseProps} profileError={avatarCopy.avatarLoadError} />,
    );
    expect(loadFailed).toContain(avatarCopy.avatarLoadError);
    expect(loadFailed).toContain(copy.retry);
  });

  it('编辑面板展示随机头像按钮、昵称规则、保存与取消', () => {
    const html = renderToStaticMarkup(
      <CommunityProfileEditor
        nickname="小星星"
        accountNickname="小星星"
        busy={false}
        nicknameError=""
        randomLoading={false}
        randomError=""
        randomMessage=""
        onNicknameChange={noop}
        onRandomAvatar={noop}
        onCancel={noop}
        onSubmit={noop}
      />,
    );
    expect(html).toContain(avatarCopy.avatarSectionLabel);
    expect(html).toContain(avatarCopy.randomAvatar);
    expect(html).toContain(copy.editNickname);
    expect(html).toContain(copy.nicknameRule);
    expect(html).toContain(copy.saveNickname);
    expect(html).toContain(copy.cancel);
    expect(html).toContain('disabled=""');
  });

  it('编辑面板展示随机头像保存中、错误、成功与昵称错误', () => {
    const fetching = renderToStaticMarkup(
      <CommunityProfileEditor
        nickname="小星星"
        accountNickname="小星星"
        busy={false}
        nicknameError={copy.nicknameTooLong}
        randomLoading
        randomError={avatarCopy.randomAvatarError}
        randomMessage={avatarCopy.avatarSaved}
        onNicknameChange={noop}
        onRandomAvatar={noop}
        onCancel={noop}
        onSubmit={noop}
      />,
    );
    expect(fetching).toContain(avatarCopy.fetchingRandomAvatar);
    expect(fetching).toContain('aria-busy="true"');
    expect(fetching).toContain(avatarCopy.randomAvatarError);
    expect(fetching).toContain(avatarCopy.avatarSaved);
    expect(fetching).toContain(copy.nicknameTooLong);
  });
});
