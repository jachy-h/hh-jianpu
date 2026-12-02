import { describe, expect, it } from 'vitest';
import { getShareCardSize } from '../share-card.js';

describe('分享卡尺寸', () => {
  it('提供 3:4、1:1 和 9:16 三种尺寸', () => {
    expect(getShareCardSize()).toEqual({ width: 900, height: 1200 });
    expect(getShareCardSize('portrait')).toEqual({ width: 900, height: 1200 });
    expect(getShareCardSize('square')).toEqual({ width: 1080, height: 1080 });
    expect(getShareCardSize('story')).toEqual({ width: 1080, height: 1920 });
  });
});
