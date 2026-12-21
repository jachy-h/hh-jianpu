import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';

vi.mock('react-router-dom', () => ({
  Link: ({ to, children, ...rest }: { to: string; children?: React.ReactNode } & Record<string, unknown>) => (
    <a href={to} {...rest}>{children}</a>
  ),
}));

vi.mock('../components/Layout/TopBar', () => ({
  default: () => null,
}));

import ChangelogPage from '../pages/ChangelogPage';
import changelogSource from '../../../../CHANGELOG.md?raw';
import { parseChangelog } from '../utils/changelog';

const LATEST_VERSION = parseChangelog(changelogSource)[0].version;

describe('更新日志页面：单版本复制', () => {
  it('每个版本都提供带版本号的复制按钮，包括默认折叠的旧版本', () => {
    const html = renderToStaticMarkup(<ChangelogPage />);
    expect(html).toContain(`aria-label="复制 v${LATEST_VERSION} 的更新内容：复制"`);
    expect(html).toContain('aria-label="复制 v0.29.0 的更新内容：复制"');
    expect(html).toContain('aria-label="复制 v0.28.7 的更新内容：复制"');
    const copyButtons = html.match(/aria-label="复制 v\d+\.\d+\.\d+ 的更新内容：复制"/g) ?? [];
    expect(copyButtons.length).toBeGreaterThan(3);
  });

  it('复制按钮只显示图标，并带可被朗读的状态文本', () => {
    const html = renderToStaticMarkup(<ChangelogPage />);
    const summaryStart = html.indexOf('<summary');
    const summaryEnd = html.indexOf('</summary>', summaryStart);
    const summary = html.slice(summaryStart, summaryEnd);
    expect(summary).toContain(`aria-label="复制 v${LATEST_VERSION} 的更新内容：复制"`);
    expect(summary).toContain(`title="复制 v${LATEST_VERSION} 的更新内容"`);
    const buttonStart = summary.indexOf('<button');
    const contentStart = summary.indexOf('>', buttonStart) + 1;
    const buttonEnd = summary.indexOf('</button>', buttonStart);
    const content = summary.slice(contentStart, buttonEnd);
    expect(content).toContain('<svg');
    expect(content.replace(/<svg[\s\S]*?<\/svg>/g, '').trim())
      .toBe('<span class="sr-only" aria-live="polite">复制</span>');
    expect(html).not.toContain(`aria-label="复制 v${LATEST_VERSION} 的更新内容：已复制"`);
  });
});
