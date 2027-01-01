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
  it('输出真实曲谱信息与可访问链接', () => {
    const score = BUILTIN_SCORES[0]!;
    const html = renderWithRouter(<ScoreRow score={score} />);
    expect(html).toContain('茉莉花');
    expect(html).toContain('江苏民歌');
    expect(html).toContain('八孔洞箫');
    expect(html).toContain(`href="/score/${score.id}"`);
  });

  it('跟练模式带直达参数与进入箭头', () => {
    const score = BUILTIN_SCORES[0]!;
    const html = renderWithRouter(<ScoreRow score={score} mode="practice" compactMeta />);
    expect(html).toContain(`href="/score/${score.id}?mode=practice"`);
    expect(html).toContain('chevron_right');
  });
});
