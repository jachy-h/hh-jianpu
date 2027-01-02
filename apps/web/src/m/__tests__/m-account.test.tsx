import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import {
  COMMUNITY_EMAIL_MAX_LENGTH,
  COMMUNITY_PASSWORD_MIN_LENGTH,
  communityLoginEmail,
  communityText as copy,
} from '../../communityScoresConfig';
import { registerCommunityAccount, signInToCommunity } from '../../services/communityScores';
import { signOutCommunityAccount } from '../../services/communitySession';
import {
  notifyCommunityAccountChanged,
  notifyCommunityPracticeChanged,
} from '../../services/communityEvents';
import { authenticateMCommunity, signOutMCommunity } from '../account';
import { MAccountAuthForm } from '../components/AccountAuthForm';

vi.mock('../../services/communityScores', () => ({
  communityConfigured: true,
  getCommunityAccountProfileIfSignedIn: vi.fn(),
  signInToCommunity: vi.fn(),
  registerCommunityAccount: vi.fn(),
}));
vi.mock('../../services/communitySession', () => ({
  signOutCommunityAccount: vi.fn(),
}));
vi.mock('../../services/communityEvents', () => ({
  notifyCommunityAccountChanged: vi.fn(),
  notifyCommunityPracticeChanged: vi.fn(),
}));

describe('M 站社区账号凭据规则', () => {
  it('与主站共用邮箱、密码规则与账号标识映射', () => {
    expect(COMMUNITY_PASSWORD_MIN_LENGTH).toBe(10);
    expect(COMMUNITY_EMAIL_MAX_LENGTH).toBe(254);
    expect(communityLoginEmail('player_1')).toBe('player_1@community.hh-jianpu.invalid');
    expect(communityLoginEmail(' Name@Example.COM ')).toBe('name@example.com');
  });
});

describe('M 站登录 / 注册表单', () => {
  it('默认展示登录表单与模式切换', () => {
    const html = renderToStaticMarkup(<MAccountAuthForm onAuthenticated={() => undefined} />);
    expect(html).toContain(copy.login);
    expect(html).toContain('>注册</button>');
    expect(html).not.toContain('使用邮箱注册');
    expect(html).not.toContain('无需重复注册');
    expect(html).toContain(copy.loginIdentifier);
    expect(html).toContain(copy.loginIdentifierHint);
    expect(html).toContain(copy.password);
    const htmlLower = html.toLowerCase();
    expect(htmlLower).toContain('autocomplete="username"');
    expect(htmlLower).toContain('autocomplete="current-password"');
    expect(html).not.toContain(copy.emailHint);
  });

  it('注册模式展示邮箱字段与密码长度提示', () => {
    const html = renderToStaticMarkup(
      <MAccountAuthForm onAuthenticated={() => undefined} initialMode="register" />,
    );
    expect(html).toContain(copy.email);
    expect(html).toContain(copy.emailHint);
    expect(html).toContain(copy.passwordHint);
    expect(html).toContain(copy.createAccount);
    const htmlLower = html.toLowerCase();
    expect(htmlLower).toContain('type="email"');
    expect(htmlLower).toContain('inputmode="email"');
    expect(htmlLower).toContain('autocomplete="email"');
    expect(htmlLower).toContain(`maxlength="${COMMUNITY_EMAIL_MAX_LENGTH}"`);
    expect(htmlLower).toContain(`minlength="${COMMUNITY_PASSWORD_MIN_LENGTH}"`);
    expect(htmlLower).toContain('autocomplete="new-password"');
  });
});

describe('M 站社区账号操作', () => {
  it('登录成功返回昵称并广播账号变更', async () => {
    vi.mocked(signInToCommunity).mockResolvedValue('小七');
    await expect(authenticateMCommunity('login', {
      identifier: 'player@example.com', password: 'password-123',
    })).resolves.toBe('小七');
    expect(signInToCommunity).toHaveBeenCalledWith({
      identifier: 'player@example.com', password: 'password-123',
    });
    expect(registerCommunityAccount).not.toHaveBeenCalled();
    expect(notifyCommunityAccountChanged).toHaveBeenCalledTimes(1);
    expect(notifyCommunityPracticeChanged).toHaveBeenCalledTimes(1);
  });

  it('邮箱注册成功返回昵称并广播账号变更', async () => {
    vi.mocked(registerCommunityAccount).mockResolvedValue('新乐友');
    await expect(authenticateMCommunity('register', {
      email: 'new@example.com', password: 'password-123',
    })).resolves.toBe('新乐友');
    expect(registerCommunityAccount).toHaveBeenCalledWith({
      email: 'new@example.com', password: 'password-123',
    });
    expect(signInToCommunity).not.toHaveBeenCalled();
    expect(notifyCommunityAccountChanged).toHaveBeenCalledTimes(1);
    expect(notifyCommunityPracticeChanged).toHaveBeenCalledTimes(1);
  });

  it('登出调用社区会话退出并广播账号变更', async () => {
    vi.mocked(signOutCommunityAccount).mockResolvedValue(undefined);
    await signOutMCommunity();
    expect(signOutCommunityAccount).toHaveBeenCalledTimes(1);
    expect(notifyCommunityAccountChanged).toHaveBeenCalledTimes(1);
    expect(notifyCommunityPracticeChanged).toHaveBeenCalledTimes(1);
  });
});
