import { formatRecordingCompleteness } from '../../services/recordingScoreConfig';
import type { RecordingResultPoint } from './recordingResultHistory';
import { RESULT_LAYOUT_LIMITS, type RecordingResultDefaults } from './recordingResultDefaults';
import type { ResultHiddenPart } from './recordingResultPreference';

export const RESULT_CONFIG_COPY = {
  instrumentLabel: '乐器',
  formatLabel: '版式',
  artworkTitle: '选择插画',
  artworkHint: '点击切换，仅本次结算生效',
  artworkAriaLabelPrefix: '选择结算插画',
  adjust: '调整',
  collapse: '收起',
  resetLayout: '恢复默认',
  autoSaveHint: '修改会自动记住，下次结算继续沿用。',
  hiddenLabel: '隐藏内容',
  firstResult: '首次',
  chartHint: '折线最多显示 10 个点。实心圆是全曲，空心圆是片段，带中心点的圆是多次练习的平均分。历史录音按本次曲谱重新评分，改谱会影响分数，删除的录音会从折线移除。',
} as const;

/** 结算弹窗更换插画仅本地开发环境开放；线上版本不展示选择器入口。 */
export function shouldShowResultArtworkPicker(
  artworkCount: number,
  dev: boolean = import.meta.env.DEV,
): boolean {
  return dev && artworkCount > 1;
}

export const RESULT_RECEIPT_COPY = {
  title: 'RESULT',
  averageTitle: 'AVERAGE',
  count: '次数',
  completeness: '完成度',
  pitchScore: '音准',
  total: '总分',
  missing: '—',
  scoreUnit: '分',
  completenessMissingLabel: '完成度未记录',
  pitchMissingLabel: '音准未记录',
} as const;

export function resultPointLabel({ average, partial }: RecordingResultPoint): string {
  if (average) return `${average.count} 次平均值`;
  return partial ? '片段' : '全曲';
}

/** 节点小票逐行显示的指标；平均值节点额外显示合并的练习次数。 */
export function resultPointReceiptRows(point: RecordingResultPoint): ReadonlyArray<{ readonly label: string; readonly value: string }> {
  return [
    ...(point.average ? [{ label: RESULT_RECEIPT_COPY.count, value: String(point.average.count) }] : []),
    {
      label: RESULT_RECEIPT_COPY.completeness,
      value: point.completeness === undefined ? RESULT_RECEIPT_COPY.missing : formatRecordingCompleteness(point.completeness),
    },
    {
      label: RESULT_RECEIPT_COPY.pitchScore,
      value: point.pitchScore === undefined ? RESULT_RECEIPT_COPY.missing : String(point.pitchScore),
    },
    {
      label: RESULT_RECEIPT_COPY.total,
      value: String(point.total),
    },
  ];
}

/** 读屏用户通过节点按钮即可听到完成度、音准和总分。 */
export function resultPointAriaLabel(point: RecordingResultPoint): string {
  const completeness = point.completeness === undefined
    ? RESULT_RECEIPT_COPY.completenessMissingLabel
    : `${RESULT_RECEIPT_COPY.completeness} ${formatRecordingCompleteness(point.completeness)}`;
  const pitchScore = point.pitchScore === undefined
    ? RESULT_RECEIPT_COPY.pitchMissingLabel
    : `${RESULT_RECEIPT_COPY.pitchScore} ${point.pitchScore} ${RESULT_RECEIPT_COPY.scoreUnit}`;
  return `${resultPointLabel(point)}，${completeness}，${pitchScore}，${RESULT_RECEIPT_COPY.total} ${point.total} ${RESULT_RECEIPT_COPY.scoreUnit}`;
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
