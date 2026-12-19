import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';

vi.mock('react-router-dom', () => ({
  Link: ({ to, children, ...rest }: { to: string; children?: React.ReactNode } & Record<string, unknown>) => (
    <a href={to} {...rest}>{children}</a>
  ),
}));

import ComponentsLabPage from '../pages/ComponentsLabPage';

describe('全局组件实验室', () => {
  it('展示全部全局组件分节与组件初始状态', () => {
    const html = renderToStaticMarkup(<ComponentsLabPage />);

    expect(html).toContain('components-lab');
    expect(html).toContain('href="/labs"');
    expect(html).toContain('HH JIANPU / LAB 14');
    expect(html).toContain('全局组件');
    for (const id of ['tooltip', 'button-tip', 'modal', 'select', 'tag', 'tag-input', 'receipt', 'loading']) {
      expect(html).toContain(`id="${id}"`);
    }
    expect(html).toContain('静态预览');
    expect(html).toContain('打开小票 Popover');
    expect(html).toContain('data-hh-receipt');
    expect(html).toContain('role="combobox"');
    expect(html).toContain('aria-haspopup="listbox"');
    expect(html).toContain('曲谱标签');
    expect(html).toContain('正在加载曲谱…');
    expect(html).toContain('打开 dialog 弹窗');
    expect(html).toContain('打开 overlay 弹窗');
    expect(html).not.toContain('role="dialog"');
    expect(html).not.toContain('aria-modal="true"');
  });
});
