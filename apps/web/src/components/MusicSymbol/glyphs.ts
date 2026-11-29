import type { MusicSymbolType } from './types';

/**
 * 一个音符类型对应的 SMuFL 字形信息。
 *
 * Bravura 遵循 SMuFL 标准，字符编码与字形名称固定，因此这里直接使用
 * SMuFL 的预组合音符字形（noteWhole / noteHalfUp / ...），无需自行拼接
 * 符头、符干和符尾，显示形态与标准乐谱一致。
 */
export interface MusicSymbolGlyph {
  /** SMuFL 码位 */
  readonly codepoint: number;
  /** SMuFL 字形名称，便于检索与维护 */
  readonly smuflName: string;
  /** 中文可访问名称 */
  readonly label: string;
}

/**
 * 音符类型 → SMuFL 字形映射。
 *
 * 码位参考 SMuFL 1.4 的 `glyphnames.json`：
 * - https://www.w3.org/TR/smufl/
 */
export const MUSIC_SYMBOL_GLYPHS: Readonly<Record<MusicSymbolType, MusicSymbolGlyph>> = {
  whole: { codepoint: 0xE1D2, smuflName: 'noteWhole', label: '全音符' },
  half: { codepoint: 0xE1D3, smuflName: 'noteHalfUp', label: '二分音符' },
  quarter: { codepoint: 0xE1D5, smuflName: 'noteQuarterUp', label: '四分音符' },
  eighth: { codepoint: 0xE1D7, smuflName: 'note8thUp', label: '八分音符' },
  sixteenth: { codepoint: 0xE1D9, smuflName: 'note16thUp', label: '十六分音符' },
  thirtySecond: { codepoint: 0xE1DB, smuflName: 'note32ndUp', label: '三十二分音符' },
};

/**
 * 所有字形共用的 SVG viewBox。
 *
 * 坐标系以「一个谱间（staff space）」为 1 个单位，字体大小设为 4，
 * 即 1 em = 4 个谱间。六个预组合字形共用同一基线，因此符头会自然对齐。
 * 高度覆盖最高音（三十二分音符的符尾）到最低的符头下缘。
 */
export const MUSIC_SYMBOL_VIEWBOX = '-0.05 -4.15 2.45 4.75';

/** viewBox 的宽高比，用于 CSS 计算 SVG 宽度 */
export const MUSIC_SYMBOL_ASPECT_RATIO = 2.45 / 4.75;

export function getMusicSymbolGlyph(type: MusicSymbolType): MusicSymbolGlyph {
  return MUSIC_SYMBOL_GLYPHS[type];
}
