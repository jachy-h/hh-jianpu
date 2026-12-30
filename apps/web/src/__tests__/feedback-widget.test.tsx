import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';

vi.mock('react-router-dom', () => ({
  Link: ({ to, children, ...rest }: { to: string; children?: React.ReactNode } & Record<string, unknown>) => (
    <a href={to} {...rest}>{children}</a>
  ),
}));

import FeedbackWidget, { FeedbackDialogContent } from '../components/Feedback/FeedbackWidget';
import { FEEDBACK_SURVEY_URL } from '../components/Feedback/feedbackConfig';

describe('反馈弹窗', () => {
  it('提供问卷入口并在新标签页打开', () => {
    const html = renderToStaticMarkup(<FeedbackDialogContent onClose={vi.fn()} />);
    expect(html).toContain(`href="${FEEDBACK_SURVEY_URL}"`);
    expect(html).toContain('target="_blank"');
    expect(html).toContain('rel="noopener noreferrer"');
    expect(html).toContain('填写反馈问卷');
  });

  it('顶栏「文档」指向帮助页并在新标签页打开', () => {
    const html = renderToStaticMarkup(<FeedbackWidget />);
    expect(html).toContain('href="/help"');
    expect(html).toContain('target="_blank"');
    expect(html).toContain('rel="noopener noreferrer"');
    expect(html).toContain('aria-label="文档"');
  });

  it('展示新的邀请文案，并保留原问卷与小红书反馈渠道', () => {
    const html = renderToStaticMarkup(<FeedbackDialogContent onClose={vi.fn()} />);
    expect(html).toContain('今天，哈哈简谱帮你做成了哪件小事？');
    expect(html).toContain('填写反馈问卷');
    expect(html).toContain('Jachy出发了');
    expect(html).not.toContain('<iframe');
    expect(html).not.toContain('<script');
  });
});
