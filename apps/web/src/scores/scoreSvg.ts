// ============================================================
// scoreSvg.ts — 静态页面和分享预览共用的谱面布局
// ============================================================
import { createLayout } from '@hh-jianpu/core';
import type { Score, ScoreLayout } from '@hh-jianpu/core';

export interface ScoreSvgOptions {
  readonly width?: number;
  readonly noteFontSize?: number;
  readonly measuresPerLine?: number;
  readonly lineLimit?: number;
}

export interface ScoreSvgModel {
  readonly layout: ScoreLayout;
  readonly width: number;
  readonly height: number;
  readonly lineLimit: number;
  readonly totalLines: number;
  readonly noteFontSize: number;
  readonly truncated: boolean;
}

/** 用同一份 Core 布局生成静态 SVG 的尺寸与截取范围；节选始终从第一小节起。 */
export function createScoreSvgModel(score: Score, options: ScoreSvgOptions = {}): ScoreSvgModel {
  const width = options.width ?? 760;
  const noteFontSize = options.noteFontSize ?? 20;
  const measuresPerLine = options.measuresPerLine ?? 4;
  const layout = createLayout(score, {
    width,
    noteFontSize,
    marginTop: 32,
    measuresPerLine,
    respectSourceLineBreaks: false,
  });
  const totalLines = layout.lines.length;
  const lineLimit = Math.max(1, Math.min(totalLines, options.lineLimit ?? totalLines));
  const lastLine = layout.lines[lineLimit - 1];
  const hasLyrics = layout.lines.slice(0, lineLimit).some(line =>
    [...line.measures, ...(line.secondaryMeasures ?? [])].some(measure =>
      (measure.lyrics?.length ?? 0) > 0 || (measure.measure.lyricLines?.length ?? 0) > 0));
  const bottomPadding = hasLyrics ? noteFontSize * 2.2 : noteFontSize * 1.2;
  const height = lineLimit >= totalLines
    ? layout.height
    : lastLine ? lastLine.y + lastLine.height + bottomPadding : 160;
  return {
    layout,
    width: Math.max(width, layout.width),
    height: Math.ceil(height),
    lineLimit,
    totalLines,
    noteFontSize,
    truncated: lineLimit < totalLines,
  };
}
