import { afterEach, describe, expect, it, vi } from 'vitest';
import { entryFocusTarget, focusPlaybackArea, getPlaybackArea } from '../services/playbackFocus';

describe('进入 /score 的默认焦点', () => {
  it('编辑区折叠时默认聚焦播放区', () => {
    expect(entryFocusTarget(true)).toBe('playback');
  });

  it('编辑区展开时默认聚焦编辑区', () => {
    expect(entryFocusTarget(false)).toBe('editor');
  });
});

describe('播放区焦点', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('查找带 data-playback-area 的播放区并阻止聚焦滚动', () => {
    const focus = vi.fn();
    const area = { focus } as unknown as HTMLElement;
    const querySelector = vi.fn((selector: string) => selector === '[data-playback-area]' ? area : null);
    vi.stubGlobal('document', { querySelector });

    expect(getPlaybackArea()).toBe(area);
    expect(focusPlaybackArea()).toBe(true);
    expect(querySelector).toHaveBeenCalledWith('[data-playback-area]');
    expect(focus).toHaveBeenCalledWith({ preventScroll: true });
  });

  it('播放区尚未渲染时返回 false', () => {
    vi.stubGlobal('document', { querySelector: vi.fn(() => null) });

    expect(focusPlaybackArea()).toBe(false);
  });
});
