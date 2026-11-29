import React from 'react';
import type { BeamedNotesLayout } from './beamed-notes';

interface BeamedNotesFallbackProps {
  readonly layout: BeamedNotesLayout;
}

/**
 * Bravura 字体不可用时的连音符几何降级图形。
 *
 * 符头用椭圆近似，符干和符杠用矩形绘制，保持与字体版本一致的
 * 基线和间距，不会出现方框或空白。
 */
const BeamedNotesFallback: React.FC<BeamedNotesFallbackProps> = ({ layout }) => (
  <g aria-hidden="true">
    {layout.stems.map((stem, index) => (
      <rect key={`stem-${index}`} {...stem} fill="currentColor" />
    ))}

    {layout.noteOrigins.map((origin, index) => (
      <ellipse
        key={`notehead-${index}`}
        cx={origin + 0.59}
        cy="0"
        rx="0.57"
        ry="0.45"
        fill="currentColor"
        transform={`rotate(-16 ${origin + 0.59} 0)`}
      />
    ))}

    {layout.beams.map((beam, index) => (
      <rect key={`beam-${index}`} {...beam} fill="currentColor" />
    ))}
  </g>
);

export default BeamedNotesFallback;
