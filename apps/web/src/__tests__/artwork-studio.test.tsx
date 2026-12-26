import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';

vi.mock('react-router-dom', () => ({
  Link: ({ to, children, reloadDocument, ...rest }: { to: string; children?: React.ReactNode } & Record<string, unknown>) => (
    <a href={to} data-reload={reloadDocument || undefined} {...rest}>{children}</a>
  ),
}));

import ArtworkStudioLabPage from '../pages/ArtworkStudioLabPage';
import LabsPage from '../pages/LabsPage';
import {
  ARTWORK_ID_PATTERN, ARTWORK_STUDIO_COPY, ARTWORK_STUDIO_DESCRIPTION, ARTWORK_STUDIO_PATH, ARTWORK_STUDIO_TITLE,
  BATCH_ID_PATTERN, DEFAULT_BASE_PROMPT, MAX_STYLES, SAMPLE_STYLES, SLUG_PATTERN, defaultBasePromptFor, defaultBatchIdFor,
  formatBatchDate, getArtworkInstrumentLabel, isArtworkIdForInstrument, nextNumberForStatus, suggestArtworkId,
} from '../features/artwork-studio/config';
import { ARTWORK_POOLS } from '../components/Player/result-templates/artworkPools';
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
    expect(suggestArtworkId(1, 'night', 'harmonica')).toBe('harmonica-01-night');
    expect(suggestArtworkId(2, 'keys', 'piano')).toBe('piano-02-keys');
    expect(ARTWORK_ID_PATTERN.test('xiao-09-ink')).toBe(true);
    expect(ARTWORK_ID_PATTERN.test('harmonica-01-night')).toBe(true);
    expect(ARTWORK_ID_PATTERN.test('piano-02-keys')).toBe(true);
    expect(ARTWORK_ID_PATTERN.test('bad-09-ink')).toBe(false);
    expect(isArtworkIdForInstrument('harmonica-01-night', 'harmonica')).toBe(true);
    expect(isArtworkIdForInstrument('xiao-01-night', 'harmonica')).toBe(false);
    expect(DEFAULT_BASE_PROMPT).toContain('竖吹');
    expect(defaultBasePromptFor('harmonica')).toContain('口琴');
    expect(defaultBasePromptFor('piano')).toContain('钢琴');
    expect(defaultBatchIdFor('piano', new Date(2026, 11, 18))).toBe('2026-12-18-piano');
    expect(getArtworkInstrumentLabel('harmonica')).toBe('口琴');
    expect(nextNumberForStatus({ nextArtworkNumber: 9, nextArtworkNumbers: { xiao: 9, harmonica: 1, piano: 3 } }, 'piano')).toBe(3);
    expect(nextNumberForStatus({ nextArtworkNumber: 9 }, 'harmonica')).toBe(1);
    expect(ARTWORK_POOLS.harmonica[0]).toMatchObject({ id: 'harmonica', label: '月下口琴' });
    expect(ARTWORK_POOLS.piano).toEqual([]);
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

  it('页面服务端渲染出步骤节点且默认只显示第 1 步', () => {
    const html = renderWithRouter(<ArtworkStudioLabPage />);
    expect(html).toContain(`<h1>${ARTWORK_STUDIO_TITLE}</h1>`);
    expect(html).toContain('role="tablist"');
    expect(html).toContain('插画制作');
    expect(html).toContain('直接上传');
    expect(html).toContain('历史插画');
    expect(html).toContain('artwork-studio-stepper');
    expect(html).toContain('aria-label="插画制作步骤"');
    expect(html).toContain('aria-current="step"');
    for (const label of ['风格预览', '风格确认', '高清放大', '导入资源']) expect(html).toContain(label);
    expect(html).toContain('1. 批次与风格预览');
    expect(html).toContain('artwork-step-1-title');
    expect(html).not.toContain('artwork-step-2-title');
    expect(html).not.toContain('artwork-step-3-title');
    expect(html).not.toContain('artwork-step-4-title');
    expect(html).not.toContain('高清放大已确认');
    expect(html).not.toContain('导入到结算页');
    expect(html).toContain('填入示例风格（6 个）');
    expect(html).toContain('生成预览');
    expect(html).toContain('本机服务状态');
    expect(html).toContain('href="/labs/recording-result"');
    expect(html).toContain('本地 Pi 风格构思');
    expect(html).toContain('让本地 Pi 构思');
    expect(html).toContain('还没有风格：');
    expect(html).toContain('aria-label="目标乐器"');
    expect(html).toMatch(/aria-pressed="true"[^>]*>箫<\/button>/);
    expect(html).toMatch(/aria-pressed="false"[^>]*>口琴<\/button>/);
    expect(html).toMatch(/aria-pressed="false"[^>]*>钢琴<\/button>/);
    expect(html).toContain(`value="${defaultBatchIdFor('xiao')}"`);
    expect(html).toContain(defaultBasePromptFor('xiao'));
    expect(MAX_STYLES).toBe(9);
  });

  it('initialStep 只渲染指定步骤面板', () => {
    const step2 = renderWithRouter(<ArtworkStudioLabPage initialStep={1} />);
    expect(step2).toContain('artwork-step-2-title');
    expect(step2).not.toContain('artwork-step-1-title');
    expect(step2).not.toContain('artwork-step-3-title');
    expect(step2).not.toContain('artwork-step-4-title');
    expect(step2).toContain('高清放大已确认');
    const step3 = renderWithRouter(<ArtworkStudioLabPage initialStep={2} />);
    expect(step3).toContain('artwork-step-3-title');
    expect(step3).toContain('下一步：导入结算页资源');
    expect(step3).not.toContain('artwork-step-2-title');
    const step4 = renderWithRouter(<ArtworkStudioLabPage initialStep={3} />);
    expect(step4).toContain('artwork-step-4-title');
    expect(step4).toContain('导入到结算页');
  });

  it('直接上传视图展示图片选择、提示词与提交入口', () => {
    const html = renderWithRouter(<ArtworkStudioLabPage initialView="upload" />);
    expect(html).toContain('直接上传插画与提示词');
    expect(html).toContain('选择插画图片');
    expect(html).toContain('type="file"');
    expect(html).toContain('image/png,image/jpeg,image/webp');
    expect(html).toContain('还没有选择图片');
    expect(html).toContain('提示词');
    expect(html).toContain('上传并导入结算页');
    expect(html).toContain('资源 ID');
    expect(html).toContain('展示名称');
    expect(html).toContain('aria-label="目标乐器"');
    expect(html).toMatch(/aria-pressed="true"[^>]*>箫<\/button>/);
    expect(html).toMatch(/aria-pressed="false"[^>]*>钢琴<\/button>/);
    expect(html).not.toContain('artwork-step-1-title');
  });

  it('历史插画视图展示全部乐器池、筛选与历史提示词', () => {
    const html = renderWithRouter(<ArtworkStudioLabPage initialView="history" />);
    expect(html).toContain('历史插画与提示词');
    expect(html).toContain(ARTWORK_STUDIO_COPY.historyPoolTitle);
    expect(html).toContain('本地生成批次');
    expect(html).toContain('aria-label="目标乐器"');
    expect(html).toMatch(/aria-pressed="true"[^>]*>全部<\/button>/);
    for (const artwork of XIAO_ARTWORKS) {
      expect(html).toContain(artwork.id);
      expect(html).toContain(artwork.label);
      if (artwork.prompt) expect(html).toContain(artwork.prompt);
    }
    expect(html).toContain('harmonica');
    expect(html).toContain('月下口琴');
    expect(html).toContain('原始素材，无生成提示词记录。');
    expect(html).not.toContain('artwork-step-1-title');
  });

  it('历史插画可按口琴/钢琴筛选并显示原始素材与空池状态', () => {
    const harmonica = renderWithRouter(<ArtworkStudioLabPage initialView="history" initialHistoryInstrument="harmonica" />);
    expect(harmonica).toContain('月下口琴');
    expect(harmonica).toContain('原始素材，无生成提示词记录。');
    expect(harmonica).not.toContain('xiao-01-ink');
    const piano = renderWithRouter(<ArtworkStudioLabPage initialView="history" initialHistoryInstrument="piano" />);
    expect(piano).toContain('钢琴插画池暂无插画。');
    expect(piano).toContain('钢琴暂无本地生成批次。');
    expect(piano).not.toContain('月下口琴');
  });

  it('实验室列表包含插画工坊入口', () => {
    const html = renderWithRouter(<LabsPage />);
    expect(html).toContain(ARTWORK_STUDIO_PATH);
    expect(html).toContain(ARTWORK_STUDIO_TITLE);
    expect(html).toContain(ARTWORK_STUDIO_DESCRIPTION);
    expect(html).not.toContain('labs-number');
    expect(html).toContain('>设计</span>');
  });
});
