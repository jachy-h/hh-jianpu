import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';

/** 路由依赖用轻量替身，只验证实验室页面的初始结构。 */
vi.mock('react-router-dom', () => ({
  Link: ({ to, children, ...rest }: { to: string; children?: React.ReactNode } & Record<string, unknown>) => (
    <a href={to} {...rest}>{children}</a>
  ),
}));

import LayoutLabPage from '../pages/LayoutLabPage';

describe('曲谱排版实验室', () => {
  it('列出四种排版模式、参数面板与配置复制入口', () => {
    const html = renderToStaticMarkup(<LayoutLabPage />);
    expect(html).toContain('<h1>曲谱排版</h1>');
    expect(html).toContain('自然排版');
    expect(html).toContain('小节对齐');
    expect(html).toContain('时值排版');
    expect(html).toContain('分层排版');
    expect(html).toContain('左右边距');
    expect(html).toContain('复制当前模式配置');
    expect(html).toContain('复制全部配置');
  });
});
