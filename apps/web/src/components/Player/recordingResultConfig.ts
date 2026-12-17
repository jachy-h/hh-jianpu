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
} as const;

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
