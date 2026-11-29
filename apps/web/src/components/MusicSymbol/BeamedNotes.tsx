import React from 'react';
import BeamedNotesFallback from './BeamedNotesFallback';
import {
  BEAMED_NOTES_NOTEHEAD_CODEPOINT,
  createBeamedNotesLayout,
  getBeamedNotesLabel,
} from './beamed-notes';
import { normalizeMusicSymbolSize } from './size';
import { useBravuraFontStatus } from './useBravuraFont';
import type { BeamedNotesProps } from './types';
import './MusicSymbol.css';

/**
 * BeamedNotes - 展示用连音符组。
 *
 * 支持混合时值（八分、十六分、三十二分），自动生成主符杠和次级符杠。
 * 第一版只做同音高、符干向上、水平符杠的简化连桁，不包含完整乐谱
 * 排版中的符杠斜率、断桁和不同音高处理。
 *
 * @example
 * <BeamedNotes notes={['eighth', 'eighth']} />
 * <BeamedNotes notes={['sixteenth', 'sixteenth', 'sixteenth', 'sixteenth']} size={48} />
 * <BeamedNotes notes={['eighth', 'sixteenth', 'eighth']} spacing={3.4} color="#333333" />
 */
const BeamedNotes: React.FC<BeamedNotesProps> = ({ notes, size, color, spacing, className }) => {
  const fontStatus = useBravuraFontStatus();

  if (notes.length < 2) return null;

  const layout = createBeamedNotesLayout(notes, spacing);
  const height = normalizeMusicSymbolSize(size);
  const aspectRatio = layout.width / layout.height;
  const rootClassName = className ? `beamed-notes ${className}` : 'beamed-notes';
  const shouldUseFallback = fontStatus === 'failed';

  return (
    <svg
      className={rootClassName}
      viewBox={layout.viewBox}
      role="img"
      aria-label={getBeamedNotesLabel(notes)}
      focusable="false"
      style={{
        height,
        width: `calc(${height} * ${aspectRatio})`,
        ...(color ? { color } : null),
      }}
    >
      {shouldUseFallback ? (
        <BeamedNotesFallback layout={layout} />
      ) : (
        <>
          {layout.stems.map((stem, index) => (
            <rect key={`stem-${index}`} {...stem} fill="currentColor" />
          ))}

          {layout.noteOrigins.map((origin, index) => (
            <text
              key={`notehead-${index}`}
              className="beamed-notes__notehead"
              x={origin}
              y="0"
              fontSize="4"
              fill="currentColor"
            >
              {String.fromCodePoint(BEAMED_NOTES_NOTEHEAD_CODEPOINT)}
            </text>
          ))}

          {layout.beams.map((beam, index) => (
            <rect key={`beam-${index}`} {...beam} fill="currentColor" />
          ))}
        </>
      )}
    </svg>
  );
};

export default BeamedNotes;
