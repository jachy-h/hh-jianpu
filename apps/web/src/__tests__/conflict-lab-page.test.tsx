import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';

vi.mock('react-router-dom', () => ({
  Link: ({ to, children, ...rest }: { to: string; children?: React.ReactNode } & Record<string, unknown>) => (
    <a href={to} {...rest}>{children}</a>
  ),
}));

import ConflictLabPage from '../pages/ConflictLabPage';

describe('冲突对比实验室', () => {
  it('展示标题、说明与只读读取中的初始状态', () => {
    const html = renderToStaticMarkup(<ConflictLabPage />);
    expect(html).toContain('lab-shell labs-page');
    expect(html).toContain('href="/labs"');
    expect(html).toContain('<h1>冲突对比</h1>');
    expect(html).toContain('并排比较本地曲谱的原版与冲突副本');
    expect(html).toContain('正在读取本地曲谱…');
    expect(html).toContain('刷新');
  });
});
