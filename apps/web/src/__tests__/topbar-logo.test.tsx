import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const routerState = vi.hoisted(() => ({ pathname: '/' }));
const storeState = vi.hoisted(() => ({
  pagePetHidden: false,
  setPagePetHidden: vi.fn(),
}));

vi.mock('react-router-dom', () => ({
  Link: ({ to, children, ...rest }: { to: string; children?: React.ReactNode } & Record<string, unknown>) => (
    <a href={to} {...rest}>{children}</a>
  ),
  useLocation: () => ({ pathname: routerState.pathname }),
  useNavigate: () => vi.fn(),
}));

vi.mock('../components/Layout/TopBarActions', () => ({
  default: () => null,
}));

vi.mock('../store/useStore', () => ({
  useStore: (selector: (state: typeof storeState) => unknown) => selector(storeState),
}));

import TopBar from '../components/Layout/TopBar';

describe('顶栏 Logo 图标与隐藏小猫', () => {
  beforeEach(() => {
    routerState.pathname = '/';
    storeState.pagePetHidden = false;
    storeState.setPagePetHidden.mockReset();
  });

  it('Logo 使用 🎵 表情且不渲染矢量音符组件', () => {
    const html = renderToStaticMarkup(<TopBar />);
    expect(html).toContain('🎵');
    expect(html).not.toContain('beamed-notes');
    expect(html).not.toContain('page-pet-den__tail');
  });

  it('列表页小猫隐藏后不在 Logo 旁渲染尾巴', () => {
    storeState.pagePetHidden = true;
    const html = renderToStaticMarkup(<TopBar />);
    expect(html).toContain('🎵');
    expect(html).not.toContain('beamed-notes');
    expect(html).not.toContain('page-pet-den');
    expect(html).not.toContain('page-pet-den__tail');
  });

  it('非首页即使隐藏小猫也不渲染 Logo 尾巴', () => {
    storeState.pagePetHidden = true;
    routerState.pathname = '/labs';
    const html = renderToStaticMarkup(<TopBar />);
    expect(html).toContain('🎵');
    expect(html).not.toContain('page-pet-den__tail');
  });
});
