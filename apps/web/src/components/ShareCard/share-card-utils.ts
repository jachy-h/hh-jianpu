import type { ShareCardFormat } from '@hh-jianpu/score-view';

export const SHARE_CARD_BRAND = '哈哈简谱 · 动态简谱';
export const SHARE_CARD_TAGLINE = '粘贴简谱，跟着音符一起练。';
export const SHARE_CARD_SITE_URL = 'hh-jianpu.jinyu.cool';

export const SHARE_CARD_FORMATS: readonly { id: ShareCardFormat; label: string; hint: string }[] = [
  { id: 'portrait', label: '3:4', hint: '小红书 / 朋友圈' },
  { id: 'square', label: '1:1', hint: '方图' },
  { id: 'story', label: '9:16', hint: '故事' },
];

const FORMAT_FILE_SUFFIX: Record<ShareCardFormat, string> = {
  portrait: '3x4',
  square: '1x1',
  story: '9x16',
};

/** 生成下载文件名；去掉文件系统不允许的字符，并限制长度。 */
export function shareCardFileName(title: string, format: ShareCardFormat = 'portrait'): string {
  const normalized = Array.from(title.trim() || '未命名曲谱')
    .map(character => character.charCodeAt(0) < 32 || /[\\/:*?"<>|]/.test(character) ? '_' : character)
    .join('')
    .slice(0, 40);
  return `${normalized || '未命名曲谱'}-分享卡-${FORMAT_FILE_SUFFIX[format]}.png`;
}
