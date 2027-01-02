import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import { HomePage } from '../pages/HomePage';
import {
  M_SEARCH_HIDE_SCROLL_TOP,
  M_SEARCH_PULL_THRESHOLD,
  shouldHideSearchOnPull,
  shouldHideSearchOnScroll,
  shouldRevealSearchOnPull,
} from '../searchReveal';

function renderHome(entry = '/'): string {
  const consoleError = vi.spyOn(console, 'error').mockImplementation(() => undefined);
  try {
    return renderToStaticMarkup(
      <MemoryRouter initialEntries={[entry]}>
        <HomePage />
      </MemoryRouter>,
    );
  } finally {
    consoleError.mockRestore();
  }
}

describe('M 站首页搜索框显隐', () => {
  it('默认隐藏搜索框，且不再渲染风格筛选标签', () => {
    const html = renderHome();
    expect(html).toContain('m-search-area');
    expect(html).not.toContain('m-search-area is-open');
    expect(html).toContain('aria-hidden="true"');
    expect(html).toContain('tabindex="-1"');
    expect(html).not.toContain('aria-label="曲谱分类"');
    expect(html).not.toContain('>民乐<');
    expect(html).not.toContain('>古风<');
    expect(html).toContain('精选曲谱');
    expect(html).toContain('社区曲谱');
  });

  it('URL 已带关键词时直接展开搜索框', () => {
    const html = renderHome('/?q=茉莉');
    expect(html).toContain('m-search-area is-open');
    expect(html).toContain('class="m-search-area is-open" aria-hidden="false"');
    expect(html).toContain('value="茉莉"');
    expect(html).toContain('搜索结果');
  });
});

describe('M 站首页搜索框手势阈值', () => {
  it('仅在列表顶部下拉超过阈值时展开', () => {
    expect(shouldRevealSearchOnPull(M_SEARCH_PULL_THRESHOLD, true)).toBe(true);
    expect(shouldRevealSearchOnPull(M_SEARCH_PULL_THRESHOLD - 1, true)).toBe(false);
    expect(shouldRevealSearchOnPull(M_SEARCH_PULL_THRESHOLD, false)).toBe(false);
  });

  it('没有关键词时向上滑动或向下滚动收起，有关键词时不收起', () => {
    expect(shouldHideSearchOnPull(-M_SEARCH_PULL_THRESHOLD, false)).toBe(true);
    expect(shouldHideSearchOnPull(-M_SEARCH_PULL_THRESHOLD, true)).toBe(false);
    expect(shouldHideSearchOnScroll(M_SEARCH_HIDE_SCROLL_TOP + 1, false)).toBe(true);
    expect(shouldHideSearchOnScroll(M_SEARCH_HIDE_SCROLL_TOP, false)).toBe(false);
    expect(shouldHideSearchOnScroll(M_SEARCH_HIDE_SCROLL_TOP + 1, true)).toBe(false);
  });
});
