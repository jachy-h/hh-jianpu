import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import { BUILTIN_SCORES } from '../catalog';
import { ScoreRow } from '../components/ScoreRow';

function renderWithRouter(node: React.ReactNode): string {
  const consoleError = vi.spyOn(console, 'error').mockImplementation(() => undefined);
  try {
    return renderToStaticMarkup(<MemoryRouter>{node}</MemoryRouter>);
  } finally {
    consoleError.mockRestore();
  }
}

describe('M 站曲谱行组件', () => {
  it('输出真实曲谱信息、收藏语义与可访问链接', () => {
    const score = BUILTIN_SCORES[0]!;
    const toggle = vi.fn();
    const html = renderWithRouter(<ScoreRow score={score} favorite onToggleFavorite={toggle} />);
    expect(html).toContain('茉莉花');
    expect(html).toContain('江苏民歌');
    expect(html).toContain('八孔洞箫');
    expect(html).toContain(`href="/score/${score.id}"`);
    expect(html).toContain('aria-label="取消收藏"');
    expect(html).toContain('aria-pressed="true"');
  });

  it('跟练模式带直达参数且不出现收藏控件', () => {
    const score = BUILTIN_SCORES[0]!;
    const html = renderWithRouter(<ScoreRow score={score} favorite={false} mode="practice" compactMeta />);
    expect(html).toContain(`href="/score/${score.id}?mode=practice"`);
    expect(html).not.toContain('aria-label="收藏"');
    expect(html).not.toContain('aria-label="取消收藏"');
    expect(html).toContain('chevron_right');
  });
});
