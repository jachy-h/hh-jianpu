import { calculateNoteBoundingBox, type MeasureLayout, type ScoreLayout } from '@hh-jianpu/core';

const LYRIC_ASCENT_RATIO = 0.85;
const LYRIC_DESCENT_RATIO = 0.25;
const LYRIC_GAP = 4;
const STAFF_GAP = 9;
const SLUR_HEADROOM = 12;

/** 行内歌词共用基线，行间距离按每行真正占用的空间计算。 */
export function spacePostcardLyrics(layout: ScoreLayout, noteFontSize: number): ScoreLayout {
  const lyricFontSize = noteFontSize * 0.85;
  let cursor = 0;
  const spaceStaff = (measures: MeasureLayout[]) => {
    const staffTop = measures[0].y;
    const notes = measures.flatMap(measure => measure.notes);
    const boxes = notes.map(({ note, x, y }) => calculateNoteBoundingBox(note, noteFontSize, x, y).vertical);
    const slurRoom = notes.some(note => note.slurGroup !== undefined || note.introGroup !== undefined) ? SLUR_HEADROOM : 0;
    const top = Math.min(staffTop, ...boxes.map(box => box.top - slurRoom));
    const bottom = Math.max(staffTop, ...boxes.map(box => box.bottom));
    const lyrics = measures.flatMap(measure => measure.lyrics ?? []).filter(lyric => !lyric.isPlaceholder);
    const baseline = lyrics.length ? Math.max(...lyrics.map(lyric => lyric.y), bottom + LYRIC_GAP + lyricFontSize * LYRIC_ASCENT_RATIO) : bottom;
    const end = Math.max(bottom, lyrics.length ? baseline + lyricFontSize * LYRIC_DESCENT_RATIO : bottom);
    const dy = cursor - top;
    const height = end - staffTop + 8;
    cursor += end - top + STAFF_GAP;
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
