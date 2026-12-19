import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import CommunityAvatar from '../components/CommunityScores/CommunityAvatar';
import CommunityIdentityCard from '../components/CommunityScores/CommunityIdentityCard';
import {
  communityAvatarText as avatarCopy,
  isCommunityAvatarUrl,
  parseCommunityAvatarApiResponse,
} from '../communityAvatars';
import { fetchRandomCommunityAvatar } from '../services/communityAvatarApi';
import { communityText as copy, formatCommunityAccountLabel } from '../communityScoresConfig';
import CommunityAccountButtonContent from '../components/CommunityScores/CommunityAccountButtonContent';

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
  it('已登录时在「社区账号 · 昵称」后展示随机头像', () => {
    const html = renderToStaticMarkup(
      <CommunityAccountButtonContent nickname="小星星" avatarUrl={AVATAR_URL} />,
    );
    expect(html).toContain(`${copy.communityAccount} · 小星星`);
    expect(html).toContain(`src="${AVATAR_URL}"`);
    expect(html).toContain('h-[18px] w-[18px]');
  });

  it('已登录但未设置头像时在昵称后显示占位头像', () => {
    const html = renderToStaticMarkup(
      <CommunityAccountButtonContent nickname="小星星" avatarUrl={null} />,
    );
    expect(html).toContain(`${copy.communityAccount} · 小星星`);
    expect(html).not.toContain('<img');
    expect(html).toContain('<svg');
  });

  it('未登录时显示社区账号入口且不展示头像', () => {
    const html = renderToStaticMarkup(
      <CommunityAccountButtonContent nickname="" avatarUrl={AVATAR_URL} />,
    );
    expect(html).toContain(copy.communityAccount);
    expect(html).not.toContain('匿名乐友');
    expect(html).not.toContain('<img');
    expect(html).not.toContain('<svg');
  });

  it('悬浮提示与按钮共用带昵称的账号标签，未登录回退社区账号', () => {
    expect(formatCommunityAccountLabel(' 小星星 ')).toBe(`${copy.communityAccount} · 小星星`);
    expect(formatCommunityAccountLabel('')).toBe(copy.communityAccount);
    expect(formatCommunityAccountLabel(null)).toBe(copy.communityAccount);
  });
});

describe('社区账号身份卡', () => {
  const baseProps = {
    nickname: '小星星',
    avatarUrl: null,
    profileLoading: false,
    profileError: '',
    saveError: '',
    randomLoading: false,
    message: '',
    editing: false,
    onToggleEdit: noop,
    onRandomAvatar: noop,
    onRetryProfile: noop,
  } as const;

  it('展示昵称、社区账号标识、占位头像与编辑入口，默认不显示随机头像按钮', () => {
    const html = renderToStaticMarkup(<CommunityIdentityCard {...baseProps} />);
    expect(html).toContain(avatarCopy.cardAriaLabel);
    expect(html).toContain('小星星');
    expect(html).toContain(avatarCopy.cardBadge);
    expect(html).toContain(avatarCopy.editProfile);
    expect(html).not.toContain(avatarCopy.randomAvatar);
    expect(html).not.toContain('随机头像来自 xxapi.cn');
    expect(html).toContain(avatarCopy.avatarAlt(avatarCopy.defaultAvatarLabel));
    expect(html).not.toContain('aria-pressed');
  });

  it('点击编辑后才显示换一个随机头像按钮', () => {
    const html = renderToStaticMarkup(<CommunityIdentityCard {...baseProps} editing />);
    expect(html).toContain(avatarCopy.randomAvatar);
    expect(html).toContain(avatarCopy.finishEdit);
    expect(html).toContain('aria-expanded="true"');
  });

  it('已设置随机头像时展示图片且不显示占位图', () => {
    const html = renderToStaticMarkup(<CommunityIdentityCard {...baseProps} avatarUrl={AVATAR_URL} />);
    expect(html).toContain('<img');
    expect(html).toContain(`src="${AVATAR_URL}"`);
    expect(html).toContain(avatarCopy.avatarAlt(avatarCopy.randomAvatarLabel));
    expect(html).not.toContain(avatarCopy.avatarAlt(avatarCopy.defaultAvatarLabel));
  });

  it('展示加载、失败重试、保存中、保存错误与成功提示', () => {
    const loading = renderToStaticMarkup(<CommunityIdentityCard {...baseProps} profileLoading />);
    expect(loading).toContain(avatarCopy.loadingProfile);
    expect(loading).toContain('aria-busy="true"');

    const loadFailed = renderToStaticMarkup(
      <CommunityIdentityCard {...baseProps} profileError={avatarCopy.avatarLoadError} />,
    );
    expect(loadFailed).toContain(avatarCopy.avatarLoadError);
    expect(loadFailed).toContain(copy.retry);

    const saveFailed = renderToStaticMarkup(
      <CommunityIdentityCard {...baseProps} saveError={avatarCopy.randomAvatarError} />,
    );
    expect(saveFailed).toContain(avatarCopy.randomAvatarError);

    const fetching = renderToStaticMarkup(
      <CommunityIdentityCard {...baseProps} editing randomLoading message={avatarCopy.avatarSaved} />,
    );
    expect(fetching).toContain(avatarCopy.fetchingRandomAvatar);
    expect(fetching).toContain(avatarCopy.avatarSaved);
    expect(fetching).toContain('disabled=""');
  });
});
