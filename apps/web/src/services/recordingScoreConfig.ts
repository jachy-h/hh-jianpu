import type { RecordingScore } from './recordingScore';

export const RECORDING_SCORE_RULE = '偏差半个音以内计为优秀，半个音到 1.5 个半音计为良好，超过 1.5 个半音计为偏差。音准分按优秀 100 分、良好 70 分、偏差 40 分加权，再乘以录音完整度得到总分。';
export const RECORDING_COMPLETENESS_RULE = '完整度按录音走过的拍数占整曲的比例计算。预备拍和暂停时间不计入，循环片段最多计一遍。旧录音缺少进度时沿用原来的音准评分。';

/** 将录音进度显示成百分比，保留全曲与片段的区别。 */
export function recordingCompletenessLabel(completeness: number): string {
  const percent = completeness === 1 ? 100 : Math.min(99, Math.round(completeness * 100));
  return `完整度 ${percent}%`;
}

export function recordingScoreSummary(score: RecordingScore): string {
  const { total, excellentPercent, goodPercent, wrongPercent, completeness, practicedNoteCount, totalNoteCount } = score;
  const coverage = completeness === undefined
    ? `覆盖 ${practicedNoteCount}/${totalNoteCount} 个音`
    : recordingCompletenessLabel(completeness);
  return `总分 ${total} 分 · ${score.gradeLabel} · 优秀 ${excellentPercent}% · 良好 ${goodPercent}% · 偏差 ${wrongPercent}% · ${coverage}`;
}
