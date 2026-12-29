import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';

vi.mock('react-router-dom', () => ({
  Link: ({ to, children, reloadDocument, ...rest }: { to: string; children?: React.ReactNode } & Record<string, unknown>) => (
    <a href={to} data-reload={reloadDocument || undefined} {...rest}>{children}</a>
  ),
}));

import { filterExperiments } from '../features/labs/catalog';
import { LabHeader } from '../components/Labs/LabHeader';
import LabsPage from '../pages/LabsPage';

describe('实验室画廊', () => {
  it('面包屑只链接上级页面，并标记当前位置', () => {
    const gallery = renderToStaticMarkup(<LabHeader home title="实验室" />);
    expect(gallery).toContain('href="/">首页</a>');
    expect(gallery).toContain('aria-current="page">实验室</li>');
    expect(gallery).not.toContain('href="/labs"');
    const detail = renderToStaticMarkup(<LabHeader title="冲突对比" />);
    expect(detail).toContain('href="/labs">实验室</a>');
    expect(detail).toContain('aria-current="page">冲突对比</li>');
  });

  it('以网格画廊展示全部实验并为每项提供装饰封面', () => {
    const html = renderToStaticMarkup(<LabsPage />);
    expect(html).toContain('labs-gallery-page');
    expect(html).toContain('class="labs-list labs-gallery"');
    expect((html.match(/class="labs-item"/g) ?? [])).toHaveLength(20);
    expect((html.match(/class="labs-cover labs-cover--/g) ?? [])).toHaveLength(20);
    expect(html).not.toContain('href="/labs/difficulty"');
    expect(html).not.toContain('href="/labs/magnetic-arc-menu"');
    expect(html).not.toContain('磁吸弧形菜单');
    expect(html).toContain('href="/labs/components"');
    expect(html).toContain('href="/labs/conflicts"');
    expect(html).toContain('冲突对比');
    expect(html).toContain('href="/labs/accompaniment"');
    expect(html).toContain('href="/labs/folk"');
    expect(html).toContain('href="/labs/recording-enhancement"');
    expect(html).toContain('href="/labs/video"');
    expect(html).toContain('制作视频');
    expect(html).toContain('href="/labs/reading"');
    expect(html).toContain('href="/labs/staff"');
    expect(html).toContain('href="/labs/solfege"');
    expect(html).toContain('href="/labs/sing-score"');
    expect(html).toContain('href="/classroom/" data-reload="true"');
    expect(html).not.toContain('target="_blank"');
    expect(html.match(/class="labs-tag"/g)).toHaveLength(20);
    expect(html).toContain('class="labs-tag">音乐与演奏</span>');
    expect(html).toContain('class="labs-tag">学习</span>');
    expect(html).not.toContain('href="/classroom/harmonica/"');
    expect(html).not.toContain('href="/classroom/xiao/"');
    expect(html).not.toContain('打开外部实验');
    expect(html).toContain('labs-experiment-note');
    expect(html).toContain('BETA');
    expect(html).toContain('这里收录的都是仍在探索中的实验性功能');
  });
});

describe('实验室筛选', () => {
  it('按分类和关键词取交集，忽略大小写及多余空格', () => {
    expect(filterExperiments('NOTATION', '  图片  docker ').map(item => item.path)).toEqual(['/labs/recognition']);
    expect(filterExperiments('MUSIC', '图片识谱')).toHaveLength(0);
  });

  it('支持中文分类搜索和清空条件', () => {
    expect(filterExperiments('', '音乐与演奏')).toEqual(filterExperiments('MUSIC', ''));
    expect(filterExperiments('MUSIC', '').length).toBeGreaterThan(0);
    expect(filterExperiments('', '  ')).toHaveLength(20);
  });
});
