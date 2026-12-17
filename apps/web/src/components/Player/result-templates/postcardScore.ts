import {
  createLayout, getMeasureTimeSignatures, LAYOUT_TUNING,
  type LineLayout, type Measure, type MeasureLayout, type Score, type ScoreLayout, type TimeSignature,
} from '@hh-jianpu/core';
import { centerPostcardLines } from './postcardHorizontalLayout';
import { DEFAULT_RECORDING_RESULT } from '../recordingResultDefaults';
import { spacePostcardLyrics } from './postcardLyrics';

import {
  DEFAULT_POSTCARD_GEOMETRY, POSTCARD_COMPACT_SCORE_TOP, POSTCARD_FOOTER_HEIGHT, POSTCARD_SCORE_TOP,
  getPostcardPaperScale, type PostcardPaper,
} from './postcardGeometry';
export { getPostcardPaperScale } from './postcardGeometry';

export const POSTCARD_POSTER_WIDTH = DEFAULT_POSTCARD_GEOMETRY.poster.width;
export const POSTCARD_WIDTH = DEFAULT_POSTCARD_GEOMETRY.paper.width;
export const POSTCARD_HEIGHT = DEFAULT_POSTCARD_GEOMETRY.height;
export { POSTCARD_EXPORT_SCALE, POSTCARD_FOOTER_HEIGHT, POSTCARD_SCORE_TOP } from './postcardGeometry';
export const POSTCARD_DESKTOP_QUERY = '(min-width: 768px)';
export const POSTCARD_MARGIN = DEFAULT_RECORDING_RESULT.margin;
export const POSTCARD_NOTE_SIZE = DEFAULT_RECORDING_RESULT.noteSize;
const MAX_MEASURES = 80;

export const DEFAULT_POSTCARD_SCORE_OPTIONS = {
  margin: POSTCARD_MARGIN,
  noteSize: POSTCARD_NOTE_SIZE,
  columns: DEFAULT_RECORDING_RESULT.columns,
  showLyrics: true,
};

interface PostcardScoreOptions {
  readonly paper: PostcardPaper;
  readonly margin: number;
  readonly noteSize: number;
  readonly columns: number;
  readonly showLyrics: boolean;
}

const DEFAULT_FORMAT = { ...DEFAULT_POSTCARD_SCORE_OPTIONS, paper: DEFAULT_POSTCARD_GEOMETRY.paper };

interface PostcardFormat extends PostcardScoreOptions {
  readonly layoutWidth: number;
  readonly aligned: boolean;
}

export interface PostcardScore {
  readonly score: Score;
  readonly layout: ScoreLayout;
  readonly scale: number;
  readonly start: number;
  readonly count: number;
  readonly total: number;
  readonly settings: PostcardScoreOptions;
}
const POSTCARD_TUNING = {
  ...LAYOUT_TUNING,
  duet: {
    ...LAYOUT_TUNING.duet,
    minMarginRatio: 0.45,
    noteGapRatio: 0.48,
    measurePadding: 7,
    topPaddingRatio: 1.1,
    bottomPaddingRatio: 1.0,
    minLineGap: 14,
  },
  natural: {
    ...LAYOUT_TUNING.natural,
    measurePaddingRatio: 0.3,
    minLineHeight: 43,
    lineHeightRatio: 2.1,
    minLineGap: 18,
    lineGapRatio: 0.9,
  },
};

function cropExcerpt(score: Score, start: number, count: number, showLyrics: boolean, timeSignature?: TimeSignature): Score {
  const crop = (measures: Measure[]) => measures.slice(start, start + count).map(measure => {
    const lyrics = showLyrics ? measure.lyricLines?.[0] ?? measure.lyrics : undefined;
    return { ...measure, lyrics, lyricLines: undefined };
  });
  return {
    metadata: {
      ...score.metadata,
      timeSignature: timeSignature ?? getMeasureTimeSignatures(score.measures.slice(0, start + 1), score.metadata.timeSignature)[start]
        ?? score.metadata.timeSignature,
    },
    measures: crop(score.measures),
    secondaryVoice: score.secondaryVoice && { id: 'lower', measures: crop(score.secondaryVoice.measures) },
  };
}

function layoutExcerpt(score: Score, start: number, count: number, format: PostcardFormat, columns: number): PostcardScore | null {
  const excerpt = cropExcerpt(score, start, count, format.showLyrics);
  const baseLayout = createLayout(excerpt, {
    width: format.layoutWidth,
    layoutMode: format.aligned ? 'aligned' : 'natural',
    marginLeft: 8,
    marginTop: 1,
    noteFontSize: format.noteSize,
    lyricsOffset: 8,
    tuning: POSTCARD_TUNING,
    measuresPerLine: columns,
    respectSourceLineBreaks: false,
  });
  const layout = spacePostcardLyrics(baseLayout, format.noteSize);
  const scale = (format.paper.width - 2 * format.margin) / format.layoutWidth;
  const maxScoreHeight = format.paper.height - (POSTCARD_SCORE_TOP + POSTCARD_FOOTER_HEIGHT) * getPostcardPaperScale(format.paper);
  const lines = [];
  let shown = 0;
  for (const [index, line] of layout.lines.entries()) {
    const measures = [...line.measures, ...(line.secondaryMeasures ?? [])];
    const fitsWidth = measures.every(measure => measure.x + measure.width <= format.layoutWidth - 7.99);
    const fitsHeight = (line.y + line.height) * scale <= maxScoreHeight;
    const finalLine = index === layout.lines.length - 1;
    if (!fitsWidth || !fitsHeight || (format.aligned && !finalLine && line.measures.length !== columns)) break;
    lines.push(line);
    shown += line.measures.length;
  }
  if (!shown) return null;

  const last = lines[lines.length - 1];
  const height = last.y + last.height;
  const centeredLines = centerPostcardLines(lines, format.layoutWidth, scale);
  return {
    score: excerpt,
    layout: {
      ...layout, lines: centeredLines, height,
      allNotes: centeredLines.flatMap(line => [...line.measures, ...(line.secondaryMeasures ?? [])])
        .flatMap(measure => measure.notes).sort((a, b) => a.index - b.index),
    },
    scale, settings: format,
    start, count: shown, total: score.measures.length,
  };
}

function fitScore(score: Score, start: number, format: PostcardFormat) {
  const limit = Math.min(score.measures.length - start, MAX_MEASURES);
  let best: PostcardScore | null = null;
  for (let columns = format.columns; columns >= (format.aligned ? 1 : format.columns); columns--) {
    const candidate = layoutExcerpt(score, start, limit, format, columns);
    if (candidate && (!best || candidate.count > best.count)) best = candidate;
    if (best?.count === limit) break;
  }
  return best ?? (limit > 1 ? layoutExcerpt(score, start, 1, format, 1) : null);
}

export function getPracticedMeasureIndex(score: Score, firstPracticedNote?: number): number {
  if (firstPracticedNote === undefined) return 0;
  let noteOffset = 0;
  return Math.max(0, score.measures.findIndex(measure => {
    noteOffset += measure.notes.length;
    return firstPracticedNote < noteOffset;
  }));
}

export function createPostcardScore(score: Score, firstPracticedNote?: number, desktop = false, selectedMeasure?: number, options: PostcardScoreOptions = DEFAULT_FORMAT) {
  const total = score.measures.length;
  if (!total || !score.measures.some(measure => measure.notes.length)) return null;
  const format: PostcardFormat = {
    ...options,
    aligned: desktop,
    layoutWidth: desktop ? options.paper.width : Math.round(options.paper.width * 600 / POSTCARD_WIDTH),
  };
  if (selectedMeasure !== undefined) {
    if (!Number.isInteger(selectedMeasure) || selectedMeasure < 0 || selectedMeasure >= total) return null;
    return fitScore(score, selectedMeasure, format);
  }

  const fromBeginning = fitScore(score, 0, format);
  if (fromBeginning?.count === total) return fromBeginning;
  const practicedMeasure = getPracticedMeasureIndex(score, firstPracticedNote);
  return practicedMeasure > 0 ? fitScore(score, practicedMeasure, format) : fromBeginning;
}


export function formatPostcardRange({ start, count, total }: PostcardScore): string {
  const range = count === 1 ? String(start + 1) : `${start + 1}–${start + count}`;
  return `第 ${range} 小节 / 共 ${total} 小节`;
}

// === 完整谱面练习卡分页 ===

export interface PracticePostcardPage extends PostcardScore {
  /** 0 起始页码。 */
  readonly index: number;
  readonly pageCount: number;
  /** 续页使用紧凑页眉。 */
  readonly compact: boolean;
}

export interface PracticePostcardPageOptions extends PostcardScoreOptions {
  readonly fullScoreTop?: number;
  readonly continuationScoreTop?: number;
}

function layoutFullScore(score: Score, format: PostcardFormat, columns: number): ScoreLayout | null {
  const excerpt = cropExcerpt(score, 0, score.measures.length, format.showLyrics);
  const baseLayout = createLayout(excerpt, {
    width: format.layoutWidth,
    layoutMode: 'aligned',
    marginLeft: 8,
    marginTop: 1,
    noteFontSize: format.noteSize,
    lyricsOffset: 8,
    tuning: POSTCARD_TUNING,
    measuresPerLine: columns,
    respectSourceLineBreaks: false,
  });
  const spaced = spacePostcardLyrics(baseLayout, format.noteSize);
  const scale = (format.paper.width - 2 * format.margin) / format.layoutWidth;
  const centered = centerPostcardLines(spaced.lines, format.layoutWidth, scale);
  const fitsWidth = centered.every(line => [...line.measures, ...(line.secondaryMeasures ?? [])]
    .every(measure => measure.x + measure.width <= format.layoutWidth - 7.99));
  const fitsColumns = centered.slice(0, -1).every(line => line.measures.length === columns);
  if (!fitsWidth || !fitsColumns) return null;
  const allNotes = centered.flatMap(line => [...line.measures, ...(line.secondaryMeasures ?? [])])
    .flatMap(measure => measure.notes).sort((a, b) => a.index - b.index);
  return { ...spaced, lines: centered, allNotes };
}

function shiftLayoutLines(lines: readonly LineLayout[], offset: number): LineLayout[] {
  const shiftMeasure = (measure: MeasureLayout): MeasureLayout => ({
    ...measure,
    y: measure.y - offset,
    notes: measure.notes.map(note => ({ ...note, y: note.y - offset })),
    lyrics: measure.lyrics?.map(lyric => ({ ...lyric, y: lyric.y - offset })),
  });
  return lines.map(line => ({
    ...line,
    y: line.y - offset,
    measures: line.measures.map(shiftMeasure),
    secondaryMeasures: line.secondaryMeasures?.map(shiftMeasure),
  }));
}

/**
 * 将完整曲谱按 3:4 明信片纸张排版并按整行分页。
 * 返回空数组表示没有可排入的音符或单小节过宽无法排版。
 */
export function createPracticePostcardPages(
  score: Score,
  options: PracticePostcardPageOptions,
): PracticePostcardPage[] {
  const total = score.measures.length;
  if (!total || !score.measures.some(measure => measure.notes.length)) return [];
  const format: PostcardFormat = {
    ...options,
    aligned: true,
    layoutWidth: options.paper.width,
  };
  const headerScale = getPostcardPaperScale(options.paper);
  const fullScoreTop = options.fullScoreTop ?? POSTCARD_SCORE_TOP;
  const continuationScoreTop = options.continuationScoreTop ?? POSTCARD_COMPACT_SCORE_TOP;
  let layout: ScoreLayout | null = null;
  for (let columns = options.columns; columns >= 1; columns--) {
    layout = layoutFullScore(score, format, columns);
    if (layout) break;
  }
  if (!layout?.lines.length) return [];
  const scale = (options.paper.width - 2 * options.margin) / format.layoutWidth;
  const pages: Array<Omit<PracticePostcardPage, 'pageCount'>> = [];
  let cursor = 0;
  while (cursor < layout.lines.length) {
    const index = pages.length;
    const scoreTop = (index === 0 ? fullScoreTop : continuationScoreTop) * headerScale;
    const maxHeight = options.paper.height - scoreTop - POSTCARD_FOOTER_HEIGHT * headerScale;
    const pageTop = layout.lines[cursor].y;
    let end = cursor;
    while (end < layout.lines.length
      && (layout.lines[end].y + layout.lines[end].height - pageTop) * scale <= maxHeight) end++;
    if (end === cursor) end = cursor + 1;
    const pageLines = shiftLayoutLines(layout.lines.slice(cursor, end), pageTop);
    const firstUpper = pageLines[0].measures[0];
    const lastLine = pageLines[pageLines.length - 1];
    const lastUpper = lastLine.measures[lastLine.measures.length - 1];
    const foundStart = score.measures.findIndex(measure => measure.number === firstUpper.measure.number);
    const start = foundStart >= 0 ? foundStart : 0;
    const foundEnd = score.measures.findIndex(measure => measure.number === lastUpper.measure.number);
    const endMeasure = foundEnd >= 0 ? foundEnd : score.measures.length - 1;
    const count = Math.max(1, endMeasure - start + 1);
    const timeSignature = getMeasureTimeSignatures(score.measures.slice(0, start + 1), score.metadata.timeSignature)[start]
      ?? score.metadata.timeSignature;
    const pageScore = cropExcerpt(score, start, count, format.showLyrics, timeSignature);
    const last = pageLines[pageLines.length - 1];
    pages.push({
      score: pageScore,
      layout: {
        ...layout,
        lines: pageLines,
        height: last.y + last.height,
        allNotes: layout.allNotes.map(note => ({ ...note, y: note.y - pageTop })),
      },
      scale,
      settings: format,
      start,
      count,
      total,
      index,
      compact: index > 0,
    });
    cursor = end;
  }
  return pages.map(page => ({ ...page, pageCount: pages.length }));
}
