import {
  createLayout,
  KEY_SEMITONE_OFFSET,
  noteToAbsoluteMidi,
  transposeScore,
} from '@hh-jianpu/core';
import type { NoteElement, NotePosition, Score } from '@hh-jianpu/core';
import type { LayoutConfig } from '@hh-jianpu/core';

const REFERENCE_LAYOUT: Partial<LayoutConfig> = { width: 390, noteFontSize: 20 };
const SOLFEGE: Readonly<Record<number, string>> = { 1: 'do', 2: 're', 3: 'mi', 4: 'fa', 5: 'sol', 6: 'la', 7: 'si' };

export function effectiveScore(score: Score, transpose: number): Score {
  return transpose === 0 ? score : transposeScore(score, transpose);
}

export function hideScoreLyrics(score: Score): Score {
  const strip = <T extends { readonly lyrics?: unknown; readonly lyricLines?: unknown }>(measure: T): T => {
    const { lyrics: _lyrics, lyricLines: _lyricLines, ...rest } = measure;
    return rest as T;
  };
  return {
    ...score,
    measures: score.measures.map(strip),
    ...(score.secondaryVoice ? {
      secondaryVoice: { ...score.secondaryVoice, measures: score.secondaryVoice.measures.map(strip) },
    } : {}),
  };
}

export function layoutNotePositions(score: Score): readonly NotePosition[] {
  return createLayout(score, REFERENCE_LAYOUT).allNotes;
}

export function firstNoteIndexForMeasure(score: Score, measureNumber: number): number {
  const positions = layoutNotePositions(score);
  return positions.find(position => position.measureNumber === measureNumber)?.index ?? 0;
}

export function findNextPlayable(positions: readonly NotePosition[], index: number): NotePosition | null {
  for (let cursor = index + 1; cursor < positions.length; cursor += 1) {
    const position = positions[cursor];
    if (position && position.index > index && position.note.type === 'note') return position;
  }
  return null;
}

export function findPreviousPlayable(positions: readonly NotePosition[], index: number): NotePosition | null {
  for (let cursor = index - 1; cursor >= 0; cursor -= 1) {
    const position = positions[cursor];
    if (position && position.index < index && position.note.type === 'note') return position;
  }
  return null;
}

export function solfegeForNote(note: NoteElement): string {
  if (note.type !== 'note') return '';
  const base = SOLFEGE[note.pitch] ?? '';
  const accidental = note.accidental === 'sharp' ? '♯' : note.accidental === 'flat' ? '♭' : '';
  return `${base}${accidental}`;
}

export function midiForTargetNote(note: NoteElement, score: Score): number | null {
  if (note.type !== 'note') return null;
  return noteToAbsoluteMidi(note, KEY_SEMITONE_OFFSET[score.metadata.key]);
}

export function fmtPitch(note: NoteElement | null | undefined): string {
  if (!note || note.type === 'tie') return '—';
  if (note.type === 'rest') return '0';
  if (note.type !== 'note') return 'v';
  return `${note.pitch}${note.octave > 0 ? '˙'.repeat(note.octave) : note.octave < 0 ? 'ˌ'.repeat(-note.octave) : ''}`;
}

/** 选中某小节作为起播位置时构造一个单声部后段曲谱，使核心 Player 可以自然播到曲终。 */
export function sliceScoreFromMeasure(score: Score, measureNumber: number): Score | null {
  if (score.secondaryVoice) return null;
  const measures = score.measures.filter(measure => measure.number >= measureNumber);
  if (measures.length === 0 || measures.length === score.measures.length) return score;
  return {
    ...score,
    measures: measures.map(measure => ({ ...measure, repeatStart: false })),
  };
}

export function effectiveKeyLabel(key: string): string {
  return key === 'C#' ? 'Db' : key === 'D#' ? 'Eb' : key === 'F#' ? 'Gb' : key === 'G#' ? 'Ab' : key === 'A#' ? 'Bb' : key;
}

const FIELD_LABELS = { title: '标题', key: '调号', timeSignature: '拍号', tempo: '速度' } as const;
export type EditableMetadataField = keyof typeof FIELD_LABELS;

export function updateSourceMetadata(source: string, field: EditableMetadataField, value: string): string {
  const safeValue = value.replace(/[\r\n]+/g, ' ').trim();
  const label = FIELD_LABELS[field];
  const lines = source.replace(/\r\n/g, '\n').split('\n');
  const headerStart = lines.findIndex(line => line.trim().length > 0);
  if (headerStart >= 0 && lines[headerStart]?.trim() === '---') {
    const headerEnd = lines.findIndex((line, index) => index > headerStart && line.trim() === '---');
    if (headerEnd > headerStart) {
      const matcher = new RegExp(`^\\s*${label}\\s*[:：]`);
      const lineIndex = lines.findIndex((line, index) => index > headerStart && index < headerEnd && matcher.test(line));
      if (lineIndex >= 0) {
        const separator = lines[lineIndex]!.includes('：') ? '：' : ':';
        lines[lineIndex] = `${label}${separator}${safeValue}`;
      } else {
        lines.splice(headerEnd, 0, `${label}：${safeValue}`);
      }
      return lines.join('\n');
    }
  }
  return ['---', `${label}：${safeValue}`, '---', '', ...lines].join('\n');
}
