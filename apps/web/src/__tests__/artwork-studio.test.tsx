import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';

vi.mock('react-router-dom', () => ({
  Link: ({ to, children, ...rest }: { to: string; children?: React.ReactNode } & Record<string, unknown>) => (
    <a href={to} {...rest}>{children}</a>
  ),
}));

import ArtworkStudioLabPage from '../pages/ArtworkStudioLabPage';
import LabsPage from '../pages/LabsPage';
import {
  ARTWORK_ID_PATTERN, ARTWORK_STUDIO_COPY, ARTWORK_STUDIO_DESCRIPTION, ARTWORK_STUDIO_PATH, ARTWORK_STUDIO_TITLE,
  BATCH_ID_PATTERN, DEFAULT_BASE_PROMPT, MAX_STYLES, SAMPLE_STYLES, SLUG_PATTERN, formatBatchDate, suggestArtworkId,
} from '../features/artwork-studio/config';
import { XIAO_ARTWORKS } from '../components/Player/result-templates/xiaoArtworks';
import { ARTWORK_LABELS } from '../features/recording-result-lab/config';

function renderWithRouter(element: React.ReactElement) {
  return renderToStaticMarkup(element);
}

describe('插画工坊 Lab', () => {
  it('示例风格、批次与资源 ID 规则符合工作流约束', () => {
    expect(SAMPLE_STYLES).toHaveLength(6);
    expect(new Set(SAMPLE_STYLES.map(style => style.slug)).size).toBe(SAMPLE_STYLES.length);
    expect(SAMPLE_STYLES.map(style => style.name)).toEqual(['水墨写意', '青绿工笔', '治愈水彩', '日系动画', '套色木刻', '厚涂油画']);
    for (const style of SAMPLE_STYLES) {
      expect(style.prompt.length).toBeGreaterThan(0);
      expect(SLUG_PATTERN.test(style.slug)).toBe(true);
    }
    expect(formatBatchDate(new Date(2026, 11, 17))).toBe('2026-12-17');
    expect(BATCH_ID_PATTERN.test('2026-12-17')).toBe(true);
    expect(BATCH_ID_PATTERN.test('../2026')).toBe(false);
    expect(suggestArtworkId(9, 'ink')).toBe('xiao-09-ink');
    expect(ARTWORK_ID_PATTERN.test('xiao-09-ink')).toBe(true);
    expect(ARTWORK_ID_PATTERN.test('bad-09-ink')).toBe(false);
    expect(DEFAULT_BASE_PROMPT).toContain('竖吹');
    expect(ARTWORK_STUDIO_COPY.costPreview(6)).toContain('96 积分');
    expect(ARTWORK_STUDIO_COPY.costEnhance(2)).toContain('16 积分');
  });

  it('新增插画会自动出现在结算展示 Lab 的箫插画选项中', () => {
    for (const artwork of XIAO_ARTWORKS) {
      expect(ARTWORK_LABELS[artwork.id]).toContain(artwork.label);
    }
    expect(Object.keys(ARTWORK_LABELS).filter(key => key.startsWith('xiao-'))).toHaveLength(XIAO_ARTWORKS.length);
  });

  it('首批 01–07 插画带有对应提示词，原始月下箫声无提示词记录', () => {
    for (const artwork of XIAO_ARTWORKS.slice(0, 7)) {
      expect(artwork.prompt).toBeTruthy();
      expect(artwork.prompt).toContain('箫');
      expect(artwork.prompt).toContain('无文字');
    }
    const original = XIAO_ARTWORKS.find(artwork => artwork.id === 'xiao-08-moonlit-roof');
    expect(original?.prompt).toBeUndefined();
    expect(ARTWORK_STUDIO_COPY.historyOriginalNote).toContain('无生成提示词');
  });

  it('页面服务端渲染出四步流程、历史入口与本地 Pi 构思区域', () => {
    const html = renderWithRouter(<ArtworkStudioLabPage />);
    expect(html).toContain(`<h1>${ARTWORK_STUDIO_TITLE}</h1>`);
    expect(html).toContain('1. 批次与风格预览');
    expect(html).toContain('2. 风格确认');
    expect(html).toContain('3. 高清放大');
    expect(html).toContain('4. 导入结算页资源');
    expect(html).toContain('填入示例风格（6 个）');
    expect(html).toContain('生成预览');
    expect(html).toContain('高清放大已确认');
    expect(html).toContain('导入到结算页');
    expect(html).toContain('本机服务状态');
    expect(html).toContain('href="/labs/recording-result"');
    expect(html).toContain('role="tablist"');
    expect(html).toContain('插画制作');
    expect(html).toContain('历史插画');
    expect(html).toContain('本地 Pi 风格构思');
    expect(html).toContain('让本地 Pi 构思');
    expect(html).toContain('还没有风格：');
    expect(MAX_STYLES).toBe(9);
  });

  it('实验室列表包含插画工坊入口', () => {
    const html = renderWithRouter(<LabsPage />);
    expect(html).toContain(ARTWORK_STUDIO_PATH);
    expect(html).toContain(ARTWORK_STUDIO_TITLE);
    expect(html).toContain(ARTWORK_STUDIO_DESCRIPTION);
    expect(html).toContain('<span class="labs-number">12</span>');
    expect(html).toContain('<span class="labs-tag">DESIGN</span>');
  });
});
