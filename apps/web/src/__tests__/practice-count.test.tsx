import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import PracticeCount from '../components/MyScores/PracticeCount';

describe('PracticeCount', () => {
  it('用最终次数做不可见占位，hover 重播计数时外层尺寸保持稳定', () => {
    const html = renderToStaticMarkup(<PracticeCount count={123} />);
    expect(html).toMatch(/practice-count-sizer[^>]*>123</);
    expect(html).toContain('aria-label="练习 123 遍"');
  });

  it('没有练习记录时不渲染', () => {
    expect(renderToStaticMarkup(<PracticeCount count={0} />)).toBe('');
  });
});
