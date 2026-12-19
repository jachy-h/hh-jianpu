import type { RecordingGrade } from '../../services/recordingScore';

/** 评级圆点颜色，与结算页和「我的谱子」背景趋势共用同一套语义色。 */
export const RECORDING_GRADE_DOT_CLASS: Record<RecordingGrade, string> = {
  perfect: 'bg-success-mark',
  great: 'bg-highlight',
  good: 'bg-countdown-mark',
  'keep-going': 'bg-divider',
};

/** 评级中文标签，与 recordingScore 的 gradeLabel 保持一致。 */
export const RECORDING_GRADE_LABEL: Record<RecordingGrade, string> = {
  perfect: '完美',
  great: '很棒',
  good: '不错',
  'keep-going': '继续加油',
};
