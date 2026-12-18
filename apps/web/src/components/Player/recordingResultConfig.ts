import type { RecordingResultPoint } from './recordingResultHistory';
import { RESULT_LAYOUT_LIMITS, type RecordingResultDefaults } from './recordingResultDefaults';
import type { ResultHiddenPart } from './recordingResultPreference';

export const RESULT_CONFIG_COPY = {
  instrumentLabel: '乐器',
  formatLabel: '版式',
  adjust: '调整',
  collapse: '收起',
  resetLayout: '恢复默认',
  autoSaveHint: '修改会自动记住，下次结算继续沿用。',
  hiddenLabel: '隐藏内容',
  firstResult: '首次',
  chartHint: '折线最多显示 10 个点。实心圆是全曲，空心圆是片段，带中心点的圆是多次练习的平均分。历史录音按本次曲谱重新评分，改谱会影响分数，删除的录音会从折线移除。',
} as const;

export function resultPointLabel({ average, partial }: RecordingResultPoint): string {
  if (average) return `${average.count} 次平均值`;
  return partial ? '片段' : '全曲';
}

/** 为读屏用户区分单次成绩和历史均分。 */
export function describeResultChart(points: readonly RecordingResultPoint[]): string {
  const count = points.reduce((sum, point) => sum + (point.average?.count ?? 1), 0);
  const scores = points.map(point => {
    const { total, average } = point;
    if (!average) return `${resultPointLabel(point)} ${total} 分`;
    const full = average.count - average.partialCount;
    return `${average.count} 次（全曲 ${full} 次，片段 ${average.partialCount} 次）平均 ${total} 分`;
  });
  return count === 1 ? `首次记录，${scores[0]}。` : `共 ${count} 次，依次为${scores.join('、')}。`;
}

export interface RecordingResultHiddenOption {
  readonly field: ResultHiddenPart;
  readonly label: string;
}

export const RECORDING_RESULT_HIDDEN_OPTIONS: readonly RecordingResultHiddenOption[] = [
  { field: 'total', label: '隐藏总分' },
  { field: 'grade', label: '隐藏评级' },
  { field: 'chart', label: '隐藏成绩折线' },
  { field: 'breakdown', label: '隐藏三档比例' },
];

export type RecordingResultLayoutField = 'columns' | 'noteSize' | 'margin';

export interface RecordingResultLayoutSlider {
  readonly field: RecordingResultLayoutField;
  readonly label: string;
  readonly min: number;
  readonly max: number;
  readonly step: number;
}

export const RECORDING_RESULT_LAYOUT_SLIDERS: readonly RecordingResultLayoutSlider[] = [
  { field: 'columns', label: '每行最多小节', ...RESULT_LAYOUT_LIMITS.columns, step: 1 },
  { field: 'noteSize', label: '音符字号', ...RESULT_LAYOUT_LIMITS.noteSize, step: 1 },
  { field: 'margin', label: '谱面左右边距', ...RESULT_LAYOUT_LIMITS.margin, step: 1 },
];

export function resetRecordingResultLayout(defaults: RecordingResultDefaults): RecordingResultDefaults {
  return {
    ...defaults,
    columns: RESULT_LAYOUT_LIMITS.columns.initial,
    noteSize: RESULT_LAYOUT_LIMITS.noteSize.initial,
    margin: RESULT_LAYOUT_LIMITS.margin.initial,
  };
}
