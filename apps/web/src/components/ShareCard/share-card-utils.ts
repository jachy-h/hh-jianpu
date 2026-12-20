export const SHARE_CARD_SITE_URL = 'hh-jianpu.jinyu.cool';
export const PRACTICE_CARD_BRAND = '哈哈简谱';
export const PRACTICE_CARD_STAMP_LABEL = '月下练谱';
export const PRACTICE_CARD_TITLE = '分享/打印-练习卡';
export const PRACTICE_CARD_DESCRIPTION = '本地生成，包含完整曲谱，不会上传曲谱。';
export const PRACTICE_CARD_UNAVAILABLE = '这首曲谱无法排入练习卡，请检查是否有过宽的小节。';
export const PRACTICE_CARD_NO_ARTWORK = '当前没有可用插画，请稍后再试。';
export const PRACTICE_CARD_ARTWORK_TITLE = '选择插画';
export const PRACTICE_CARD_ARTWORK_HINT = '点击切换邮票上的插画';
export const PRACTICE_CARD_PDF_LABEL = '下载 PDF';
export const PRACTICE_CARD_PDF_BUSY = '正在生成 PDF…';
export const PRACTICE_CARD_PDF_DONE = '已下载 PDF';
export const PRACTICE_CARD_PDF_ERROR = 'PDF 生成失败，请重试';
export const PRACTICE_CARD_PDF_UNAVAILABLE = '当前没有可导出的练习卡页面。';
export const PRACTICE_CARD_PRINT_LABEL = '打印';
export const PRACTICE_CARD_PRINT_BUSY = '正在准备打印…';
export const PRACTICE_CARD_PRINT_ERROR = '打印失败，请重试';
export const PRACTICE_CARD_PRINT_UNAVAILABLE = '当前没有可打印的页面。';

/** 生成下载文件名；去掉文件系统不允许的字符，并限制长度。 */
function safeFileTitle(title: string): string {
  return Array.from(title.trim() || '未命名曲谱')
    .map(character => character.charCodeAt(0) < 32 || /[\\/:*?"<>|]/.test(character) ? '_' : character)
    .join('')
    .slice(0, 40) || '未命名曲谱';
}

export function practiceCardFileName(title: string, pageIndex = 0, pageCount = 1): string {
  return `${safeFileTitle(title)}-练习卡${pageCount > 1 ? `-${pageIndex + 1}` : ''}.png`;
}

export function practiceCardPdfFileName(title: string): string {
  return `${safeFileTitle(title)}-练习卡.pdf`;
}
