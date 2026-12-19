import type { ShareCardFormat } from '@hh-jianpu/score-view';

export const SHARE_CARD_BRAND = '哈哈简谱 · 动态简谱';
export const SHARE_CARD_TAGLINE = '粘贴简谱，跟着音符一起练。';
export const SHARE_CARD_SITE_URL = 'hh-jianpu.jinyu.cool';
export const PRACTICE_CARD_BRAND = '哈哈简谱';
export const PRACTICE_CARD_STAMP_LABEL = '月下练谱';
export const PRACTICE_CARD_TITLE = '分享练习卡';
export const PRACTICE_CARD_DESCRIPTION = '本地生成，包含完整曲谱，不会上传曲谱。';
export const PRACTICE_CARD_UNAVAILABLE = '这首曲谱无法排入练习卡，请检查是否有过宽的小节。';
export const PRACTICE_CARD_NO_ARTWORK = '当前没有可用插画，请稍后再试。';
export const PRACTICE_CARD_ARTWORK_TITLE = '选择插画';
export const PRACTICE_CARD_ARTWORK_HINT = '点击切换邮票上的插画';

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
function safeFileTitle(title: string): string {
  return Array.from(title.trim() || '未命名曲谱')
    .map(character => character.charCodeAt(0) < 32 || /[\\/:*?"<>|]/.test(character) ? '_' : character)
    .join('')
    .slice(0, 40) || '未命名曲谱';
}

export function shareCardFileName(title: string, format: ShareCardFormat = 'portrait'): string {
  return `${safeFileTitle(title)}-分享卡-${FORMAT_FILE_SUFFIX[format]}.png`;
}

export function practiceCardFileName(title: string, pageIndex = 0, pageCount = 1): string {
  return `${safeFileTitle(title)}-练习卡${pageCount > 1 ? `-${pageIndex + 1}` : ''}.png`;
}
