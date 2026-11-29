/**
 * MusicSymbol 支持展示的音符类型。
 *
 * 第一版只包含六个基本时值的音符，后续可在此联合类型上扩展休止符、升降号等。
 */
export type MusicSymbolType =
  | 'whole'
  | 'half'
  | 'quarter'
  | 'eighth'
  | 'sixteenth'
  | 'thirtySecond';

/** 连音符组中允许的单个音符时值（带符杠的音符不会长于八分音符） */
export type BeamedNoteValue = 'eighth' | 'sixteenth' | 'thirtySecond';

export interface BeamedNotesProps {
  /**
   * 组成连音符的音符时值列表。
   *
   * 至少需要两个音符；混合时值会按照符杠数量生成主符杠和次级符杠，
   * 例如 `['eighth', 'sixteenth', 'eighth']`。
   */
  readonly notes: readonly BeamedNoteValue[];
  /**
   * 符号高度，数字按 px 处理，字符串可传任意 CSS 长度（如 `3rem`）。
   * 默认值：`1.5em`
   */
  readonly size?: number | string;
  /** 符号颜色。默认继承当前文本颜色（`currentColor`）。 */
  readonly color?: string;
  /**
   * 相邻音符原点之间的水平距离，单位为谱间（staff space）。
   * 默认 3.2，最小 2。
   */
  readonly spacing?: number;
  /** 附加到根 SVG 元素的类名 */
  readonly className?: string;
}

export interface MusicSymbolProps {
  /** 要展示的音符类型 */
  readonly type: MusicSymbolType;
  /**
   * 符号高度，数字按 px 处理，字符串可传任意 CSS 长度（如 `3rem`）。
   * 默认值：`1.5em`
   */
  readonly size?: number | string;
  /**
   * 符号颜色。默认继承当前文本颜色（`currentColor`）。
   */
  readonly color?: string;
  /** 附加到根 SVG 元素的类名 */
  readonly className?: string;
}
