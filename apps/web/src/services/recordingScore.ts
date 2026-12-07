import { KEY_SEMITONE_OFFSET, noteToAbsoluteMidi } from '@hh-jianpu/core';
import type { Score } from '@hh-jianpu/core';
import type { PitchSample } from '@hh-jianpu/score-view';

/** 偏差在半个音以内计为优秀。 */
const EXCELLENT_LIMIT_SEMITONES = 0.5;
/** “有点偏”的音也按 60 分计入总分，整体以鼓励为主。 */
const OFF_WEIGHT = 0.6;

export type RecordingGrade = 'perfect' | 'great' | 'good' | 'keep-going';

export interface RecordingScore {
  /** 0–100 的总分。 */
  readonly total: number;
  readonly excellentPercent: number;
  readonly offPercent: number;
  readonly excellentCount: number;
  readonly offCount: number;
  readonly evaluatedCount: number;
  /** 本次实际练习到的音符数。 */
  readonly practicedNoteCount: number;
  /** 当前曲谱的音符总数。 */
  readonly totalNoteCount: number;
  readonly grade: RecordingGrade;
  readonly gradeLabel: string;
  /** 大标题与语音播报使用的英文。 */
  readonly headline: string;
  readonly spoken: string;
  readonly message: string;
}

interface GradeText {
  readonly gradeLabel: string;
  readonly headline: string;
  readonly spoken: string;
  readonly message: string;
}

const GRADE_TEXT: Record<RecordingGrade, GradeText> = {
  perfect: { gradeLabel: '完美', headline: 'PERFECT', spoken: 'Perfect', message: '音准非常稳定，状态完美！' },
  great: { gradeLabel: '很棒', headline: 'GREAT', spoken: 'Great', message: '大部分音都很准，继续保持！' },
  good: { gradeLabel: '不错', headline: 'GOOD', spoken: 'Good', message: '整体完成得不错，再稳一点会更好。' },
  'keep-going': { gradeLabel: '继续加油', headline: 'KEEP GOING', spoken: 'Keep going', message: '已经完整演奏一遍，下次一定会更准！' },
};

/** 曲谱中每个发声元素对应的绝对 MIDI；延音线沿用前一个音。 */
function buildCorrectPitches(score: Score): { pitches: Map<number, number>; totalNoteCount: number } {
  const pitches = new Map<number, number>();
  const keyOffset = KEY_SEMITONE_OFFSET[score.metadata.key] ?? 0;
  let index = 0;
  let lastMidi: number | null = null;
  let totalNoteCount = 0;
  for (const measure of score.measures) {
    for (const note of measure.notes) {
      if (note.type === 'note') {
        lastMidi = noteToAbsoluteMidi(note, keyOffset);
        pitches.set(index, lastMidi);
        totalNoteCount += 1;
      } else if (note.type === 'tie' && lastMidi !== null) {
        pitches.set(index, lastMidi);
      } else {
        lastMidi = null;
      }
      index += 1;
    }
  }
  return { pitches, totalNoteCount };
}

/**
 * 按录音音高轨迹计算评分。
 * 只统计本次实际录到的采样，因此中途停止时不会把未练习的后半段计入分母；
 * 双声部或没有有效采样时返回 null。
 */
export function scoreRecording(score: Score | null, samples: readonly PitchSample[]): RecordingScore | null {
  if (!score || score.secondaryVoice) return null;
  const { pitches, totalNoteCount } = buildCorrectPitches(score);
  const practicedNotes = new Set<number>();
  let excellentCount = 0;
  let offCount = 0;
  for (const sample of samples) {
    if (sample.n === undefined || !Number.isFinite(sample.m)) continue;
    const correctMidi = pitches.get(sample.n);
    if (correctMidi === undefined) continue;
    practicedNotes.add(sample.n);
    const diff = Math.abs(sample.m - correctMidi);
    if (diff <= EXCELLENT_LIMIT_SEMITONES) excellentCount += 1;
    else offCount += 1;
  }
  const evaluatedCount = excellentCount + offCount;
  if (evaluatedCount === 0) return null;

  const excellentPercent = Math.round((excellentCount / evaluatedCount) * 100);
  const offPercent = 100 - excellentPercent;
  const total = Math.round(((excellentCount + offCount * OFF_WEIGHT) / evaluatedCount) * 100);
  const grade: RecordingGrade = total >= 95 ? 'perfect' : total >= 85 ? 'great' : total >= 70 ? 'good' : 'keep-going';
  return {
    total,
    excellentPercent,
    offPercent,
    excellentCount,
    offCount,
    evaluatedCount,
    practicedNoteCount: practicedNotes.size,
    totalNoteCount,
    grade,
    ...GRADE_TEXT[grade],
  };
}
