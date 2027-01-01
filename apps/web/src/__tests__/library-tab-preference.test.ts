import { describe, expect, it } from 'vitest';
import {
  DEFAULT_LIBRARY_TAB_ID,
  resolveInitialLibraryTab,
} from '../services/libraryTabPreference';

const validTabIds = ['mine', 'community', 'examples'] as const;

describe('首页曲谱库初始标签', () => {
  it('首次进入没有标签记录时默认展示示例曲谱', () => {
    expect(resolveInitialLibraryTab(null, validTabIds)).toBe(DEFAULT_LIBRARY_TAB_ID);
    expect(DEFAULT_LIBRARY_TAB_ID).toBe('examples');
  });

  it('已有合法记录时保留上次选择的标签页', () => {
    expect(resolveInitialLibraryTab('mine', validTabIds)).toBe('mine');
    expect(resolveInitialLibraryTab('examples', validTabIds)).toBe('examples');
    expect(resolveInitialLibraryTab('community', validTabIds)).toBe('community');
  });

  it('记录为空或已不存在时回到示例曲谱', () => {
    expect(resolveInitialLibraryTab('', validTabIds)).toBe('examples');
    expect(resolveInitialLibraryTab('bamboo', validTabIds)).toBe('examples');
    expect(resolveInitialLibraryTab('removed-category', validTabIds)).toBe('examples');
  });
});
