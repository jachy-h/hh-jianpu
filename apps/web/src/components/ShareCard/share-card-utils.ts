export const SHARE_CARD_SITE_URL = 'hh-jianpu.jinyu.cool';
export const PRACTICE_CARD_BRAND = '哈哈简谱';
export const PRACTICE_CARD_STAMP_LABEL = '月下练谱';
export const PRACTICE_CARD_TITLE = '分享/打印-练习卡';
export const PRACTICE_CARD_DESCRIPTION = '本地生成，包含完整曲谱，不会上传曲谱。';
export const PRACTICE_CARD_UNAVAILABLE = '这首曲谱无法排入练习卡，请检查是否有过宽的小节。';
export const PRACTICE_CARD_NO_ARTWORK = '当前没有可用插画，请稍后再试。';
export const PRACTICE_CARD_ARTWORK_TITLE = '选择插画';
export const PRACTICE_CARD_ARTWORK_HINT = '点击切换邮票上的插画';
export const PRACTICE_CARD_SHOW_STAMP_LABEL = '显示邮票插画';
export const PRACTICE_CARD_SHOW_STAMP_HINT = '关闭后不显示邮票、插画和邮戳，谱面与页眉仍保留。';
export const PRACTICE_CARD_STAMP_HIDDEN_HINT = '邮票已关闭，开启后可选择插画或上传自己的邮票。';
export const PRACTICE_CARD_CUSTOM_STAMPS_TITLE = '我的邮票';
export const PRACTICE_CARD_CUSTOM_STAMPS_HINT = '仅保存在本机浏览器，不会上传。';
export const PRACTICE_CARD_CUSTOM_STAMPS_EMPTY = '还没有上传邮票，可上传 3:4 图片作为邮票。';
export const PRACTICE_CARD_UPLOAD_STAMP_LABEL = '上传邮票';
export const PRACTICE_CARD_UPLOAD_STAMP_BUSY = '正在处理…';
export const PRACTICE_CARD_CUSTOM_STAMP_REMOVE = '移除邮票';
export const PRACTICE_CARD_CUSTOM_STAMP_MAX = 8;
export const PRACTICE_CARD_CUSTOM_STAMP_FILE_LIMIT = 8 * 1024 * 1024;
export const PRACTICE_CARD_CUSTOM_STAMP_TYPE_ERROR = '请选择 PNG、JPEG 或 WebP 图片。';
export const PRACTICE_CARD_CUSTOM_STAMP_SIZE_ERROR = '图片大小不能超过 8 MB。';
export const PRACTICE_CARD_CUSTOM_STAMP_DECODE_ERROR = '无法读取这张图片，请换一张重试。';
export const PRACTICE_CARD_CUSTOM_STAMP_LIMIT_ERROR = `最多保存 ${PRACTICE_CARD_CUSTOM_STAMP_MAX} 张自定义邮票，请先移除一张。`;
export const PRACTICE_CARD_CUSTOM_STAMP_SAVE_ERROR = '本地存储空间不足，未能保存这张邮票，请移除旧邮票后重试。';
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
