import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';

/** 路由依赖用轻量替身，只验证组件自己产出的链接与样式。 */
const routerState = vi.hoisted(() => ({ pathname: '/' }));

vi.mock('react-router-dom', () => ({
  Link: ({ to, children, ...rest }: { to: string; children?: React.ReactNode } & Record<string, unknown>) => (
    <a href={to} {...rest}>{children}</a>
  ),
  useLocation: () => ({ pathname: routerState.pathname }),
}));

import LabsButton from '../components/Layout/LabsButton';

const renderAt = (pathname: string): string => {
  routerState.pathname = pathname;
  return renderToStaticMarkup(<LabsButton />);
};

describe('顶栏实验室入口', () => {
  it('指向 /labs，带有无障碍名称与 BETA 标记', () => {
    const html = renderAt('/');
    expect(html).toContain('href="/labs"');
    expect(html).toContain('aria-label="实验室（Beta）');
    expect(html).toContain('>BETA</span>');
  });

  it('手机端隐藏，不占用顶栏空间', () => {
    expect(renderAt('/')).toContain('hidden sm:inline-flex');
  });

  it('在实验室页面及其子页面保持高亮', () => {
    expect(renderAt('/labs')).toContain('bg-selection text-link');
    expect(renderAt('/labs/transpose')).toContain('bg-selection text-link');
    expect(renderAt('/')).not.toContain('bg-selection text-link');
  });
});
