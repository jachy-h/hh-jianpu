import { calculateNoteBoundingBox, type MeasureLayout, type ScoreLayout } from '@hh-jianpu/core';

const LYRIC_ASCENT_RATIO = 0.85;
const LYRIC_DESCENT_RATIO = 0.25;
const LYRIC_GAP = 4;
const STAFF_GAP = 9;
const SLUR_HEADROOM = 12;

export interface PostcardLyricSpacing {
  readonly lyricGap?: number;
  readonly staffGap?: number;
  readonly slurHeadroom?: number;
  readonly solfegeSpace?: number;
  readonly rhythmSpace?: number;
}

/** 谱行实际符号边界，供歌词和静态唱名共用。 */
export function postcardStaffBounds(measures: readonly MeasureLayout[], noteFontSize: number, slurHeadroom = SLUR_HEADROOM) {
  const staffTop = measures[0].y;
  const notes = measures.flatMap(measure => measure.notes);
  const boxes = notes.map(({ note, x, y }) => calculateNoteBoundingBox(note, noteFontSize, x, y).vertical);
  const slurRoom = notes.some(note => note.slurGroup !== undefined || note.tieGroup !== undefined || note.introGroup !== undefined) ? slurHeadroom : 0;
  return {
    top: Math.min(staffTop, ...boxes.map(box => box.top - slurRoom)),
    bottom: Math.max(staffTop, ...boxes.map(box => box.bottom)),
  };
}

/** 行内歌词共用基线，行间距离按每行真正占用的空间计算；可传入紧凑间距覆盖默认值。 */
export function spacePostcardLyrics(
  layout: ScoreLayout,
  noteFontSize: number,
  spacing: PostcardLyricSpacing = {},
): ScoreLayout {
  const lyricFontSize = noteFontSize * 0.85;
  const lyricGap = spacing.lyricGap ?? LYRIC_GAP;
  const staffGap = spacing.staffGap ?? STAFF_GAP;
  const slurHeadroom = spacing.slurHeadroom ?? SLUR_HEADROOM;
  const solfegeSpace = spacing.solfegeSpace ?? 0;
  const rhythmSpace = spacing.rhythmSpace ?? 0;
  let cursor = 0;
  const spaceStaff = (measures: MeasureLayout[]) => {
    const staffTop = measures[0].y;
    const { top, bottom } = postcardStaffBounds(measures, noteFontSize, slurHeadroom);
    const lyrics = measures.flatMap(measure => measure.lyrics ?? []).filter(lyric => !lyric.isPlaceholder);
    const baseline = lyrics.length ? Math.max(...lyrics.map(lyric => lyric.y), bottom + lyricGap + lyricFontSize * LYRIC_ASCENT_RATIO) : bottom;
    const end = Math.max(bottom, lyrics.length ? baseline + lyricFontSize * LYRIC_DESCENT_RATIO : bottom);
    const dy = cursor + solfegeSpace - top;
    const height = end - staffTop + 8;
    cursor += solfegeSpace + end - top + staffGap;
    return measures.map(measure => ({
      ...measure,
      y: measure.y + dy,
      height,
      notes: measure.notes.map(note => ({ ...note, y: note.y + dy })),
      lyrics: measure.lyrics?.map(lyric => ({ ...lyric, y: baseline + dy })),
    }));
  };
  const lines = layout.lines.map(line => {
    const y = cursor;
    const measures = spaceStaff(line.measures);
    const secondaryMeasures = line.secondaryMeasures?.length ? spaceStaff(line.secondaryMeasures) : undefined;
    cursor += rhythmSpace;
    return { y, height: cursor - y, measures, secondaryMeasures };
  });
  return {
    ...layout,
    height: cursor,
    lines,
    allNotes: lines.flatMap(line => [...line.measures, ...(line.secondaryMeasures ?? [])])
      .flatMap(measure => measure.notes).sort((a, b) => a.index - b.index),
  };
}
