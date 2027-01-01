import { folkLayout } from '@hh-jianpu/core';
import React from 'react';
import { compactBeamOverhang, createNoteMetrics, lineCountForBase, lineOffset, lowOctaveOffset } from '@hh-jianpu/core';
import type { NoteElement, NotePosition } from '@hh-jianpu/core';
import { SCORE_COLORS } from './score-colors.js';

interface NoteViewProps {
  note: NoteElement;
  trillWidth?: number;
  x: number;
  y: number;
  index: number;
  isActive: boolean;
  isPlayed: boolean;
  /** 自然排版合并进度框生效时，由进度框替代原蓝色高亮框。 */
  suppressActiveHighlight?: boolean;
  beamGroup?: number;
  noteFontSize?: number;
  folkOffsetY?: number;
  compact?: NotePosition['compact'];
  onClick?: (index: number) => void;
}

/**
 * 将音符数据渲染为 SVG 元素
 */
function getNoteDisplay(note: NoteElement): string {
  switch (note.type) {
    case 'note':
      return String(note.pitch);
    case 'rest':
      return '0';
    case 'tie':
      return '—';
    case 'breath':
      return 'v';
    default:
      return '?';
  }
}

const NoteView: React.FC<NoteViewProps> = ({ note, x, y, trillWidth, index, isActive, isPlayed, suppressActiveHighlight = false, beamGroup, noteFontSize = 18, compact, folkOffsetY = 0, onClick }) => {
  const display = getNoteDisplay(note);
  const accidental = note.type === 'note'
    ? note.accidental === 'sharp' ? '♯' : note.accidental === 'flat' ? '♭' : ''
    : '';

  // 确定样式类
  const fillColor = isActive ? SCORE_COLORS.active : isPlayed ? SCORE_COLORS.played : SCORE_COLORS.ink;

  // 换气符号特殊渲染
  if (note.type === 'breath') {
    return (
      <g
        className="score-breath"
        onClick={(event) => { if (onClick) { event.stopPropagation(); onClick(index); } }}
        role={onClick ? 'button' : undefined}
        tabIndex={onClick ? 0 : undefined}
        aria-label={onClick ? `选择音符 ${display}` : undefined}
        aria-current={isActive ? "true" : undefined}
        onKeyDown={event => {
          if (onClick && (event.key === 'Enter' || event.key === ' ')) {
            event.preventDefault(); event.stopPropagation(); onClick(index);
          }
        }}
        style={{ cursor: 'pointer' }}
      >
        <text
          x={x}
          y={y - 8 - (note.barlineSide ? 0 : noteFontSize * 0.18)}
          textAnchor="middle"
          dominantBaseline="central"
          fontFamily="'JetBrains Mono', monospace"
          fontSize={noteFontSize * 0.85}
          fontWeight={600}
          fill={fillColor}
        >
          v
        </text>
      </g>
    );
  }

  // 倚音（装饰音）特殊渲染：小号字体，位置左上（已在 layout 中使用主音符的X坐标）
  const isGrace = note.type === 'note' && note.isGrace;
  const fontSize = isGrace ? Math.max(10, noteFontSize - 6) : compact?.fontSize ?? noteFontSize;
  const metrics = createNoteMetrics(fontSize);
  const noteMetrics = createNoteMetrics(noteFontSize);
  const dot = (compact && !isGrace ? metrics : noteMetrics).dot;
  const dotCount = !isGrace && (note.type === 'note' || note.type === 'rest')
    ? Math.min(2, note.duration.dots > 0 ? note.duration.dots : (note.type === 'note' && note.dot ? 1 : 0))
    : 0;
  const underline = compact ? noteMetrics : metrics;
  const underlineHalfWidth = compact ? compactBeamOverhang(compact.fontSize, true) : metrics.line.halfWidth;
  const highlightWidth = compact?.highlightWidth ?? 28;
  const graceOffsetX = isGrace ? noteMetrics.grace.offsetX : 0;
  const graceOffsetY = isGrace ? noteMetrics.grace.offsetY : 0;

  // 波音标记
  const hasTrill = note.type === 'note' && note.trillType;

  // 减时线数量与低八度点位置统一由 note-metrics 计算。
  const lineCount = !isGrace && (note.type === 'note' || note.type === 'rest')
    ? lineCountForBase(note.duration.base)
    : 0;
  const baseOctaveYOffset = isGrace ? metrics.octaveDot.upOffset : lowOctaveOffset(underline, lineCount);

  // 波音折线的位置与宽度随字号缩放。
  const trillBaseY = y - metrics.trill.baseOffset;
  const waveWidth = trillWidth ?? noteFontSize;
  const waves = Math.max(1, Math.round(waveWidth / (noteFontSize * 0.44)));
  const quarter = waveWidth / (4 * waves);
  const wave = `q${quarter} ${-metrics.trill.amplitude} ${2 * quarter} 0 t${2 * quarter} 0 `;
  const trillValleyY = trillBaseY + metrics.trill.amplitude;
  const createTrillPath = (halfWidth: number, step: number): string => {
    const segments = Math.max(2, Math.round((halfWidth * 2) / step));
    return Array.from({ length: segments + 1 }, (_, i) => {
      const px = x - halfWidth + i * step;
      const py = i % 2 === 0 ? trillBaseY : trillValleyY;
      return `${i === 0 ? 'M' : 'L'} ${px},${py}`;
    }).join(' ');
  };

  return (
    <g
      className="score-note"
      onClick={(event) => { if (onClick) { event.stopPropagation(); onClick(index); } }}
        role={onClick ? 'button' : undefined}
        tabIndex={onClick ? 0 : undefined}
        aria-label={onClick ? `选择音符 ${accidental}${display}` : undefined}
        aria-current={isActive ? "true" : undefined}
        onKeyDown={event => {
          if (onClick && (event.key === 'Enter' || event.key === ' ')) {
            event.preventDefault(); event.stopPropagation(); onClick(index);
          }
        }}
      style={{ cursor: 'pointer' }}
    >
      {/* 高亮背景（自然排版合并进度框模式下由进度框替代） */}
      {isActive && !suppressActiveHighlight && highlightWidth > 0 && (
        <rect
          x={x - highlightWidth / 2}
          y={y - 16}
          width={highlightWidth}
          height={28}
          rx={4}
          fill={SCORE_COLORS.activeBackground}
          stroke={SCORE_COLORS.noteOutline}
          strokeWidth={1}
          pointerEvents="none"
        />
      )}

      {(trillWidth !== undefined || (note.type === 'note' && note.trillType === 'sustained')) && (
        <g transform={`translate(${x} ${trillBaseY - Math.max(0, note.type === 'note' ? note.octave : 0) * metrics.octaveDot.step})`}>
          {note.type === 'note' && <text x={0} y={metrics.trill.amplitude} textAnchor="end" fill={fillColor}
            fontFamily="Georgia, serif" fontStyle="italic" fontWeight="bold" fontSize={noteFontSize * 0.72}>tr</text>}
          <path d={`M0 0 ${wave.repeat(waves)}`}
            stroke={fillColor} strokeWidth={metrics.trill.strokeWidth} fill="none" />
        </g>
      )}
      {/* 波音符号（在音符上方） */}
      {hasTrill && note.type === 'note' && (
        <>
          {note.trillType === 'single' && (
            // 单波音：一个波浪
            <path
              d={createTrillPath(metrics.trill.halfWidth, metrics.trill.halfWidth / 2)}
              stroke={fillColor}
              strokeWidth={metrics.trill.strokeWidth}
              fill="none"
              strokeLinecap="round"
              strokeLinejoin="round"
              opacity={0.8}
            />
          )}
          {note.trillType === 'double' && (
            // 复波音：两个波浪
            <path
              d={createTrillPath(metrics.trill.doubleHalfWidth, metrics.trill.doubleHalfWidth / 3)}
              stroke={fillColor}
              strokeWidth={metrics.trill.strokeWidth}
              fill="none"
              strokeLinecap="round"
              strokeLinejoin="round"
              opacity={0.8}
            />
          )}
          {note.trillType === 'lower' && (
            // 下波音：一个波浪加中间垂直线
            <>
              <path
                d={createTrillPath(metrics.trill.halfWidth, metrics.trill.halfWidth / 2)}
                stroke={fillColor}
                strokeWidth={metrics.trill.strokeWidth}
                fill="none"
                strokeLinecap="round"
                strokeLinejoin="round"
                opacity={0.8}
              />
              <line
                x1={x}
                y1={y - metrics.trill.lowerLineTop}
                x2={x}
                y2={y - metrics.trill.lowerLineBottom}
                stroke={fillColor}
                strokeWidth={metrics.trill.strokeWidth}
                opacity={0.8}
              />
            </>
          )}
        </>
      )}

      {/* 短顿音实心倒三角 */}
      {note.type === 'note' && folkLayout(note, metrics.fontSize).map(mark => (
        <text key={mark.name} fill={fillColor} textAnchor="middle" dominantBaseline="central"
          fontSize={mark.size} transform={'translate(' + (x + mark.x) + ' ' + (y + mark.y + folkOffsetY) + ') rotate(' + mark.angle + ')'}>
          {mark.name}
        </text>
      ))}
      {note.type === 'note' && note.articulation === 'staccatissimo' && (
        <path
          d={`M ${x - metrics.fontSize * 0.25},${y - metrics.articulation.topOffset} L ${x + metrics.fontSize * 0.25},${y - metrics.articulation.topOffset} L ${x},${y - metrics.articulation.topOffset + metrics.fontSize * 0.35} Z`}
          fill={fillColor}
          opacity={0.9}
        />
      )}

      {/* 升降号位于数字左上方，数字仍与八度点、减时线居中对齐。 */}
      {accidental && (
        <text
          x={x + graceOffsetX - metrics.accidental.offsetX}
          y={y + graceOffsetY - metrics.accidental.offsetY}
          textAnchor="end"
          dominantBaseline="central"
          fontFamily="'JetBrains Mono', monospace"
          fontSize={metrics.accidental.fontSize}
          fontWeight={isActive ? 600 : 400}
          fill={fillColor}
          opacity={isGrace ? 0.7 : 1}
        >
          {accidental}
        </text>
      )}

      {/* 音符数字 */}
      <text
        x={x + graceOffsetX}
        y={y + graceOffsetY}
        textAnchor="middle"
        dominantBaseline="central"
        fontFamily="'JetBrains Mono', monospace"
        fontSize={fontSize}
        fontWeight={isActive ? 600 : 400}
        fill={fillColor}
        opacity={isGrace ? 0.7 : 1}
      >
        {display}
      </text>

      {/* 高八度点 */}
      {note.type === 'note' && note.octave > 0 && (
        <>
          {Array.from({ length: note.octave }).map((_, i) => (
             <circle
               key={`up-${i}`}
               cx={x + graceOffsetX}
               cy={y + graceOffsetY - metrics.octaveDot.upOffset - i * metrics.octaveDot.step}
               r={metrics.octaveDot.radius}
               fill={fillColor}
               opacity={isGrace ? 0.7 : 1}
             />
          ))}
        </>
      )}

      {/* 低八度点 */}
      {note.type === 'note' && note.octave < 0 && (
        <>
          {Array.from({ length: Math.abs(note.octave) }).map((_, i) => (
            <circle
              key={`down-${i}`}
              cx={x + graceOffsetX}
              cy={y + graceOffsetY + baseOctaveYOffset + i * metrics.octaveDot.step}
              r={metrics.octaveDot.radius}
              fill={fillColor}
              opacity={isGrace ? 0.7 : 1}
            />
          ))}
        </>
      )}

      {/* 减时线（八分音符及更短，但不在连音组中的才单独渲染，倚音不显示） */}
      {!isGrace && lineCount > 0 && beamGroup === undefined && (
        <>
          {Array.from({ length: lineCount }).map((_, i) => (
            <line
              key={`underline-${i}`}
              x1={x - underlineHalfWidth}
              y1={y + lineOffset(underline, i + 1)}
              x2={x + underlineHalfWidth}
              y2={y + lineOffset(underline, i + 1)}
              stroke={fillColor}
              strokeWidth={underline.line.strokeWidth}
            />
          ))}
        </>
      )}

      {/* 倚音下划线：长倚音单下划线，短倚音双下划线 */}
      {isGrace && (
        <>
          {/* 第一条下划线（所有倚音都有） */}
          <line
            x1={x + graceOffsetX - metrics.line.halfWidth}
            y1={y + graceOffsetY + metrics.line.firstOffset}
            x2={x + graceOffsetX + metrics.line.halfWidth}
            y2={y + graceOffsetY + metrics.line.firstOffset}
            stroke={fillColor}
            strokeWidth={metrics.line.strokeWidth}
            opacity={0.7}
          />
          {/* 第二条下划线（仅短倚音有） */}
          {note.graceType === 'short' && (
            <line
              x1={x + graceOffsetX - metrics.line.halfWidth}
              y1={y + graceOffsetY + lineOffset(metrics, 2)}
              x2={x + graceOffsetX + metrics.line.halfWidth}
              y2={y + graceOffsetY + lineOffset(metrics, 2)}
              stroke={fillColor}
              strokeWidth={metrics.line.strokeWidth}
              opacity={0.7}
            />
          )}
        </>
      )}

      {/* 附点：单附点与双附点共用统一度量，第二点紧邻第一点。 */}
      {Array.from({ length: dotCount }, (_, i) => (
        <circle
          key={`dot-${i}`}
          cx={x + dot.offsetX + i * dot.radius * 3}
          cy={y}
          r={dot.radius}
          fill={fillColor}
        />
      ))}
    </g>
  );
};

export default React.memo(NoteView);
