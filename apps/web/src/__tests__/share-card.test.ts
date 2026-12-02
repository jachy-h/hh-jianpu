import { describe, expect, it } from 'vitest';
import { shareCardFileName } from '../components/ShareCard/share-card-utils';

describe('分享卡文件名', () => {
  it('保留正常标题并追加分享卡后缀', () => {
    expect(shareCardFileName('小星星')).toBe('小星星-分享卡-3x4.png');
  });

  it('按尺寸生成不同文件名', () => {
    expect(shareCardFileName('小星星', 'square')).toBe('小星星-分享卡-1x1.png');
    expect(shareCardFileName('小星星', 'story')).toBe('小星星-分享卡-9x16.png');
  });

  it('替换文件系统不允许的字符', () => {
    expect(shareCardFileName('a/b:c*?"<>|')).toBe('a_b_c______-分享卡-3x4.png');
  });

  it('空标题回退为未命名曲谱', () => {
    expect(shareCardFileName('   ')).toBe('未命名曲谱-分享卡-3x4.png');
  });

  it('限制标题长度，避免文件名过长', () => {
    const fileName = shareCardFileName('一'.repeat(60));
    expect(fileName).toBe(`${'一'.repeat(40)}-分享卡-3x4.png`);
  });
});
