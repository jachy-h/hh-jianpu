import { KEY_SEMITONE_OFFSET, noteToAbsoluteMidi } from '@hh-jianpu/core';
import type { ScheduledNote, Score } from '@hh-jianpu/core';
import type { PitchSample } from '@hh-jianpu/score-view';

/** 偏差在半个音以内计为优秀。 */
const EXCELLENT_LIMIT_SEMITONES = 0.5;
/** 偏差在 1.5 个半音以内计为良好，超过计为偏差。 */
const GOOD_LIMIT_SEMITONES = 1.5;
/** 三档音准的计分权重，整体以鼓励为主。 */
const EXCELLENT_WEIGHT = 1;
const GOOD_WEIGHT = 0.7;
const WRONG_WEIGHT = 0.4;
const MIN_EVALUATED_SAMPLES = 3;
const MIN_PERFORMANCE_COVERAGE = 0.5;

export type RecordingGrade = 'perfect' | 'great' | 'good' | 'keep-going';

/** 评分到评级；练习趋势等其他入口复用同一分档。 */
export function totalGrade(total: number): RecordingGrade {
  return total >= 95 ? 'perfect' : total >= 85 ? 'great' : total >= 70 ? 'good' : 'keep-going';
}

export interface RecordingScore {
  /** 0–100 的总分。 */
  readonly total: number;
  /** 0–100 的音准分（三档加权后取整，不乘完成度）。 */
  readonly pitchScore: number;
  /** 录音进度占整曲的比例；旧录音可以缺少进度。 */
  readonly completeness?: number;
  /** 演奏覆盖率，以实际播放区间内应发声的音符为分母。 */
  readonly performanceCoverage?: number;
  readonly excellentPercent: number;
  readonly goodPercent: number;
  readonly wrongPercent: number;
  readonly excellentCount: number;
  readonly goodCount: number;
  readonly wrongCount: number;
  readonly evaluatedCount: number;
  /** 本次实际练习到的音符数。 */
  readonly practicedNoteCount: number;
  /** 当前曲谱的音符总数。 */
  readonly totalNoteCount: number;
  readonly grade: RecordingGrade;
  readonly gradeLabel: string;
  /** 成绩海报上的英文评级。 */
  readonly headline: string;
  readonly message: string;
}

interface GradeText {
  readonly gradeLabel: string;
  readonly headline: string;
  readonly message: string;
}

const GRADE_TEXT: Record<RecordingGrade, GradeText> = {
  perfect: { gradeLabel: '完美', headline: 'PERFECT', message: '音准非常稳定，状态完美！' },
  great: { gradeLabel: '很棒', headline: 'GREAT', message: '大部分音都很准，继续保持！' },
  good: { gradeLabel: '不错', headline: 'GOOD', message: '整体完成得不错，再稳一点会更好。' },
  'keep-going': { gradeLabel: '继续加油', headline: 'KEEP GOING', message: '这次练习已经记下，继续加油！' },
};

/** 旧录音没有进度时，沿用音符覆盖判断结算点型。 */
export function isPartialRecording(score: RecordingScore): boolean {
  return score.completeness === undefined ? score.practicedNoteCount < score.totalNoteCount : score.completeness < 1;
}

export function isRecordingCompleteness(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= 1;
}

/** 用播放器的实际调度判断音符是否被演奏。反复分开计，循环内相同拍点只计一次。 */
export function measurePerformanceCoverage(
  events: readonly ScheduledNote[],
  samples: readonly PitchSample[],
  playedBeats: number,
): number {
  const passages = new Map<number, Array<{ start: number; end: number; covered: boolean }>>();
  let expected = 0;
  for (const event of events) {
    if (event.frequency === null || event.startBeat >= playedBeats) continue;
    const end = Math.min(playedBeats, event.startBeat + (event.soundingDurationBeats ?? event.durationBeats));
    if (end <= event.startBeat) continue;
    const entries = passages.get(event.index) ?? [];
    entries.push({ start: event.startBeat, end, covered: false });
    passages.set(event.index, entries);
    expected += 1;
  }
  let covered = 0;
  const sampleTimes = new Set<number>();
  for (const sample of samples) {
    if (sample.n === undefined || !Number.isFinite(sample.m) || !Number.isFinite(sample.t)) continue;
    const played = passages.get(sample.n)?.find(entry => sample.b >= entry.start - 0.01 && sample.b < entry.end);
    if (!played) continue;
    sampleTimes.add(sample.t);
    if (played.covered) continue;
    played.covered = true;
    covered += 1;
  }
  return expected > 0 && sampleTimes.size >= MIN_EVALUATED_SAMPLES ? covered / expected : 0;
}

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
 * 有效采样决定音准分，录音进度决定完整度。旧录音沿用音准分。
 * 双声部或没有有效采样时返回 null。
 */
export function scoreRecording(
  score: Score | null, samples: readonly PitchSample[], completeness?: number, performanceCoverage?: number,
): RecordingScore | null {
  if (!score || score.secondaryVoice) return null;
  if (performanceCoverage !== undefined && performanceCoverage < MIN_PERFORMANCE_COVERAGE) return null;
  const { pitches, totalNoteCount } = buildCorrectPitches(score);
  const practicedNotes = new Set<number>();
  let excellentCount = 0;
  let goodCount = 0;
  let wrongCount = 0;
  for (const sample of samples) {
    if (sample.n === undefined || !Number.isFinite(sample.m)) continue;
    const correctMidi = pitches.get(sample.n);
    if (correctMidi === undefined) continue;
    practicedNotes.add(sample.n);
    const diff = Math.abs(sample.m - correctMidi);
    if (diff <= EXCELLENT_LIMIT_SEMITONES) excellentCount += 1;
    else if (diff <= GOOD_LIMIT_SEMITONES) goodCount += 1;
    else wrongCount += 1;
  }
  const evaluatedCount = excellentCount + goodCount + wrongCount;
  if (evaluatedCount === 0) return null;

  const excellentPercent = Math.round((excellentCount / evaluatedCount) * 100);
  const goodPercent = Math.round((goodCount / evaluatedCount) * 100);
  const wrongPercent = Math.max(0, 100 - excellentPercent - goodPercent);
  const pitchScore = (
    (excellentCount * EXCELLENT_WEIGHT + goodCount * GOOD_WEIGHT + wrongCount * WRONG_WEIGHT)
    / evaluatedCount
  ) * 100;
  const progress = isRecordingCompleteness(completeness) ? completeness : undefined;
  const total = Math.round(pitchScore * (progress ?? 1) * (performanceCoverage ?? 1));
  const grade: RecordingGrade = totalGrade(total);
  return {
    total,
    pitchScore: Math.round(pitchScore),
    ...(progress !== undefined ? { completeness: progress } : {}),
    ...(performanceCoverage !== undefined ? { performanceCoverage } : {}),
    excellentPercent,
    goodPercent,
    wrongPercent,
    excellentCount,
    goodCount,
    wrongCount,
    evaluatedCount,
    practicedNoteCount: practicedNotes.size,
    totalNoteCount,
    grade,
    ...GRADE_TEXT[grade],
  };
}
