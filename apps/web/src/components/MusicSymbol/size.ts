/** 音乐符号组件的默认高度 */
export const DEFAULT_MUSIC_SYMBOL_SIZE = '1.5em';

/**
 * 把 `size` 归一化为 CSS 长度。
 *
 * - 数字：按 px 处理，非法或非正数回退到默认值
 * - 字符串：原样使用
 */
export function normalizeMusicSymbolSize(size?: number | string): string {
  if (typeof size === 'number') {
    return Number.isFinite(size) && size > 0 ? `${size}px` : DEFAULT_MUSIC_SYMBOL_SIZE;
  }
  if (typeof size === 'string' && size.trim() !== '') {
    return size;
  }
  return DEFAULT_MUSIC_SYMBOL_SIZE;
}
