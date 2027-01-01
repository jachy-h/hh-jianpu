import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';

vi.mock('../components/Feedback/FeedbackWidget', () => ({
  default: () => <button data-testid="feedback" type="button">反馈</button>,
}));
vi.mock('../components/MyRecordings/MyRecordingsButton', () => ({
  default: () => <button data-testid="recordings" type="button">我的练习</button>,
}));
vi.mock('../components/Layout/LabsButton', () => ({
  default: () => <button data-testid="labs" type="button">实验室</button>,
}));
vi.mock('../components/CommunityScores/CommunityAccountButton', () => ({
  default: () => <button data-testid="account" type="button">登录</button>,
}));

import TopBarActions from '../components/Layout/TopBarActions';

describe('顶栏动作组', () => {
  it('社区账号入口位于反馈右侧且不共用胶囊容器', () => {
    const html = renderToStaticMarkup(<TopBarActions />);
    const capsuleStart = html.indexOf('class="topbar-actions');
    const capsuleEnd = html.indexOf('</div>');
    const feedbackIndex = html.indexOf('data-testid="feedback"');
    const accountIndex = html.indexOf('data-testid="account"');

    expect(capsuleStart).toBeGreaterThanOrEqual(0);
    expect(feedbackIndex).toBeGreaterThan(capsuleStart);
    expect(feedbackIndex).toBeLessThan(capsuleEnd);
    expect(accountIndex).toBeGreaterThan(capsuleEnd);
    expect(html.slice(capsuleStart, capsuleEnd)).not.toContain('data-testid="account"');
  });
});
