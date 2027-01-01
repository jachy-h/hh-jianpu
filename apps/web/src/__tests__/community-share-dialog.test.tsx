import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';

vi.mock('@radix-ui/react-dialog', async importOriginal => ({
  ...await importOriginal<typeof import('@radix-ui/react-dialog')>(),
  Portal: ({ children }: { children: React.ReactNode }) => children,
}));

vi.mock('react-dom', async () => {
  const actual = await vi.importActual<typeof import('react-dom')>('react-dom');
  return { ...actual, createPortal: (node: React.ReactNode) => node };
});

vi.mock('react-router-dom', () => ({
  Link: ({ to, children, ...rest }: { to: string; children?: React.ReactNode } & Record<string, unknown>) => (
    <a href={to} {...rest}>{children}</a>
  ),
}));

import CommunityShareDialog from '../components/CommunityScores/CommunityShareDialog';
import { communityText as copy } from '../communityScoresConfig';

const SCORE = {
  id: 'm_abc',
  title: '分享测试曲',
  source: '1 2 3 4 |',
  createdAt: 1,
  updatedAt: 2,
};

describe('分享曲谱弹窗', () => {
  it('首屏展示分享方式选择与统一关闭入口，不包含退出社区账号按钮', () => {
    vi.stubGlobal('document', { body: {} });
    try {
      const html = renderToStaticMarkup(
        <CommunityShareDialog
          score={SCORE}
          onClose={() => undefined}
          onPracticeCard={() => undefined}
          onViewCommunity={() => undefined}
        />,
      );
      expect(html).toContain(copy.share);
      expect(html).toContain('分享测试曲');
      expect(html).toContain('role="tablist"');
      expect(html).toContain('role="tab"');
      expect(html).toContain('aria-selected="true"');
      expect(html).toContain('aria-controls="community-share-panel-community"');
      expect(html).toContain('aria-controls="community-share-panel-card"');
      expect(html).toContain(copy.shareToCommunity);
      expect(html).toContain(copy.practiceCard);
      expect(html).not.toMatch(/id="community-share-tab-card"[^>]*disabled/);
      expect(html).toContain(copy.shareToCommunityHint);
      expect(html).toContain(copy.shareStepCommunity);
      expect(html).toContain('hh-underline-tab');
      expect(html).not.toContain('border-b-2');
      expect(html).toContain(`aria-label="${copy.close}"`);
      expect(html).not.toContain('生成分享卡');
      expect(html).not.toContain('生成图片卡片');
      expect('openPracticeCard' in copy).toBe(false);
      expect('practiceCardNotice' in copy).toBe(false);
      expect('shareStepCard' in copy).toBe(false);
      expect(html).not.toContain(copy.switchAccount);
      expect(html).not.toContain('退出社区账号');
      expect(copy.immutableNotice).toContain('更新');
      expect(copy.immutableNotice).toContain('新的社区曲谱');
      expect('overwrite' in copy).toBe(false);
      expect('saveAs' in copy).toBe(false);
      expect(copy.editConfirmBody).not.toContain('血缘');
      expect(copy.editConfirmBody).not.toContain('自动跟随');
      expect(copy.editConfirmBody).toContain('不会覆盖你的修改');
      expect(copy.editConfirmBody).toContain('来源信息');
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
