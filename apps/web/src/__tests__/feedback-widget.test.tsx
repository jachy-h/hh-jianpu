import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { FeedbackDialogContent } from '../components/Feedback/FeedbackWidget';
import { FEEDBACK_SURVEY_URL } from '../components/Feedback/feedbackConfig';

describe('反馈弹窗', () => {
  it('提供问卷入口并在新标签页打开', () => {
    const html = renderToStaticMarkup(<FeedbackDialogContent onClose={vi.fn()} />);
    expect(html).toContain(`href="${FEEDBACK_SURVEY_URL}"`);
    expect(html).toContain('target="_blank"');
    expect(html).toContain('rel="noopener noreferrer"');
    expect(html).toContain('填写反馈问卷');
  });

  it('保留小红书二维码反馈方式', () => {
    const html = renderToStaticMarkup(<FeedbackDialogContent onClose={vi.fn()} />);
    expect(html).toContain('src="/xhs.jpg"');
    expect(html).toContain('Jachy出发了');
  });
});
