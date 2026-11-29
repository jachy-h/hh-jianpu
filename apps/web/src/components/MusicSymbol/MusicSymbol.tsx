import React from 'react';
import MusicSymbolFallback from './MusicSymbolFallback';
import { getMusicSymbolGlyph, MUSIC_SYMBOL_VIEWBOX } from './glyphs';
import { normalizeMusicSymbolSize } from './size';
import { useBravuraFontStatus } from './useBravuraFont';
import type { MusicSymbolProps } from './types';
import './MusicSymbol.css';

/**
 * MusicSymbol - 基于 SMuFL / Bravura 的音乐符号展示组件。
 *
 * 当前支持六种基本音符（全音符至三十二分音符）。组件只负责展示，
 * 不包含选择器、编辑或播放逻辑。字体加载失败时会自动切换到内置的
 * 几何降级图形，避免出现方框或空白。
 *
 * @example
 * <MusicSymbol type="quarter" />
 * <MusicSymbol type="eighth" size={48} color="#333333" />
 * <MusicSymbol type="sixteenth" size="3rem" color="tomato" />
 */
const MusicSymbol: React.FC<MusicSymbolProps> = ({ type, size, color, className }) => {
  const fontStatus = useBravuraFontStatus();
  const glyph = getMusicSymbolGlyph(type);

  const rootClassName = className ? `music-symbol ${className}` : 'music-symbol';
  const shouldUseFallback = fontStatus === 'failed';

  return (
    <svg
      className={rootClassName}
      viewBox={MUSIC_SYMBOL_VIEWBOX}
      role="img"
      aria-label={glyph.label}
      focusable="false"
      style={{
        height: normalizeMusicSymbolSize(size),
        ...(color ? { color } : null),
      }}
    >
      {shouldUseFallback ? (
        <MusicSymbolFallback type={type} />
      ) : (
        <text
          className="music-symbol__glyph"
          x="0"
          y="0"
          fontSize="4"
          fill="currentColor"
        >
          {String.fromCodePoint(glyph.codepoint)}
        </text>
      )}
    </svg>
  );
};

export default MusicSymbol;
