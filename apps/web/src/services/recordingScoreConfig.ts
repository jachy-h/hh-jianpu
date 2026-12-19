import type { RecordingScore } from './recordingScore';

/** 低于该完成度的录音视为未完成，不计分也不保存。 */
export const MIN_RECORDING_COMPLETENESS = 0.2;

export const RECORDING_SCORE_RULE = '偏差半个音以内计为优秀，半个音到 1.5 个半音计为良好，超过 1.5 个半音计为偏差。音准分按优秀 100 分、良好 70 分、偏差 40 分加权。新录音的总分等于音准分乘以播放完整度和演奏覆盖率。';
export const RECORDING_INSUFFICIENT_COVERAGE = '检测到的演奏数据不足。录音已保留，本次暂不评分。';
export const RECORDING_COMPLETENESS_RULE = `完整度按录音走过的拍数占整曲的比例计算。预备拍和暂停时间不计入，循环片段最多计一遍；完成度低于 ${MIN_RECORDING_COMPLETENESS * 100}% 的录音不记录分数也不保存。旧录音缺少进度时沿用原来的音准评分。`;

export const RECORDING_TOO_SHORT_COPY = {
  title: '本次录音暂不计分',
  body: (completeness: number) => `本次完成度 ${Math.floor(completeness * 100)}%，低于 ${MIN_RECORDING_COMPLETENESS * 100}% 的最低计分线。`,
  detail: '本次不记录分数和录音，完整演奏后再结束录音即可获得成绩。',
  confirm: '知道了',
  keyHint: '回车 / 空格',
} as const;

/** 完成度低于最低线时丢弃录音与分数；旧录音缺少进度时不按此判断。 */
export function isRecordingTooShort(completeness: number | undefined): boolean {
  return completeness !== undefined && completeness < MIN_RECORDING_COMPLETENESS;
}

/** 将完成度格式化为百分比；未满全曲最高显示 99%。 */
export function formatRecordingCompleteness(completeness: number): string {
  const percent = completeness === 1 ? 100 : Math.min(99, Math.round(completeness * 100));
  return `${percent}%`;
}

/** 将录音进度显示成百分比，保留全曲与片段的区别。 */
export function recordingCompletenessLabel(completeness: number): string {
  return `完整度 ${formatRecordingCompleteness(completeness)}`;
}

export function performanceCoverageLabel(coverage: number): string {
  return `演奏覆盖 ${formatRecordingCompleteness(coverage)}`;
}

export function recordingScoreSummary(score: RecordingScore): string {
  const { total, pitchScore, excellentPercent, goodPercent, wrongPercent, completeness, practicedNoteCount, totalNoteCount } = score;
  const coverage = completeness === undefined
    ? `覆盖 ${practicedNoteCount}/${totalNoteCount} 个音`
    : recordingCompletenessLabel(completeness);
  const performance = score.performanceCoverage === undefined ? '' : ` · ${performanceCoverageLabel(score.performanceCoverage)}`;
  return `总分 ${total} 分 · 音准 ${pitchScore} 分 · ${score.gradeLabel} · 优秀 ${excellentPercent}% · 良好 ${goodPercent}% · 偏差 ${wrongPercent}% · ${coverage}${performance}`;
}
