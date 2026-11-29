import React from 'react';
import type { MusicSymbolType } from './types';

interface MusicSymbolFallbackProps {
  readonly type: MusicSymbolType;
}

/** 符干：右上角起笔，向上延伸 3.5 个谱间 */
const STEM = { x: 1.06, width: 0.12, top: -3.5, bottom: -0.168 } as const;

const STEM_HEIGHT = STEM.bottom - STEM.top;

/** 符尾数量：八分 1 条、十六分 2 条、三十二分 3 条 */
const FLAG_COUNT: Readonly<Record<MusicSymbolType, number>> = {
  whole: 0,
  half: 0,
  quarter: 0,
  eighth: 1,
  sixteenth: 2,
  thirtySecond: 3,
};

const hasStem = (type: MusicSymbolType): boolean => type !== 'whole';

const isHollow = (type: MusicSymbolType): boolean => type === 'whole' || type === 'half';

/**
 * 构建一条符尾路径。
 *
 * 坐标使用与正文字体相同的 viewBox 单位（1 = 一个谱间），
 * y 轴向下，因此负值位于基线之上。
 */
function createFlagPath(attachY: number): string {
  return [
    `M ${STEM.x} ${attachY}`,
    `C 1.78 ${attachY + 0.02} 2.32 ${attachY + 0.36} 2.34 ${attachY + 1.22}`,
    `C 1.98 ${attachY + 0.72} 1.52 ${attachY + 0.5} ${STEM.x} ${attachY + 0.66}`,
    'Z',
  ].join(' ');
}

/**
 * Bravura 字体不可用时的几何降级图形。
 *
 * 只覆盖第一版支持的六种音符，保持符头、符干与符尾的基本记谱形态，
 * 确保任何设备上都不会出现方框或空白。
 */
const MusicSymbolFallback: React.FC<MusicSymbolFallbackProps> = ({ type }) => {
  const flags = FLAG_COUNT[type];
  const stemmed = hasStem(type);

  return (
    <g aria-hidden="true">
      {stemmed && (
        <rect
          x={STEM.x}
          y={STEM.top}
          width={STEM.width}
          height={STEM_HEIGHT}
          fill="currentColor"
        />
      )}

      {Array.from({ length: flags }, (_, index) => (
        <path
          key={index}
          d={createFlagPath(STEM.top + index * 0.72)}
          fill="currentColor"
        />
      ))}

      {type === 'whole' ? (
        <ellipse
          cx="0.9"
          cy="0"
          rx="0.78"
          ry="0.42"
          fill="none"
          stroke="currentColor"
          strokeWidth="0.3"
          transform="rotate(-8 0.9 0)"
        />
      ) : (
        <ellipse
          cx="0.59"
          cy="0"
          rx="0.54"
          ry="0.4"
          fill={isHollow(type) ? 'none' : 'currentColor'}
          stroke={isHollow(type) ? 'currentColor' : 'none'}
          strokeWidth={isHollow(type) ? '0.24' : undefined}
          transform="rotate(-16 0.59 0)"
        />
      )}
    </g>
  );
};

export default MusicSymbolFallback;
