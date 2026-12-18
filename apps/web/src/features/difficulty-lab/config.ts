import { DIFFICULTY_MAX_STARS, type DifficultyDimension, type DifficultyFlag, type DifficultyInstrument, type DifficultyLevel } from '@hh-jianpu/core';

export const DIFFICULTY_LAB_PATH = '/labs/difficulty';
export const DIFFICULTY_LAB_TITLE = '曲谱难度';
export const DIFFICULTY_LAB_DESCRIPTION = '只按谱面内容评估六维难度，对比洞箫与口琴在不同权重下的加权结果，用于选谱练习和推荐探索。';

export const DIFFICULTY_LAB_CUSTOM_SAMPLE = `---
标题：自定义练习
调号：C
拍号：4/4
速度：96
---
Q 1 2 3 5 | 6 5 3 - | 2 3 5 6 | 1' - - - ||`;

export const DIFFICULTY_DIMENSION_LABELS: Readonly<Record<DifficultyDimension, string>> = {
  rhythm: '节奏与速度',
  pitch: '音域与跳进',
  chromatic: '变化音',
  technique: '技巧',
  phrasing: '气息与分句',
  structure: '结构与篇幅',
};

/** 雷达图轴标签使用的短名称。 */
export const DIFFICULTY_DIMENSION_RADAR_LABELS: Readonly<Record<DifficultyDimension, string>> = {
  rhythm: '节奏',
  pitch: '音域',
  chromatic: '变化音',
  technique: '技巧',
  phrasing: '气息',
  structure: '结构',
};

export const DIFFICULTY_INSTRUMENT_LABELS: Readonly<Record<DifficultyInstrument, string>> = {
  xiao: '洞箫',
  harmonica: '口琴',
};

export const DIFFICULTY_LEVEL_LABELS: Readonly<Record<DifficultyLevel, string>> = {
  beginner: '入门',
  easy: '简单',
  medium: '中等',
  hard: '较难',
  expert: '困难',
};

export const DIFFICULTY_FLAG_LABELS: Readonly<Record<DifficultyFlag, string>> = {
  duet: '含双声部',
  grace: '含倚音',
  trill: '含波音',
  staccato: '含顿音',
  accidentals: '含变化音',
  'long-phrase': '含长乐句',
  'time-signature-change': '含变拍号',
};

/** 将星数格式化为整数或一位小数（如 2、2.5）。 */
export function formatDifficultyStars(stars: number): string {
  return Number.isInteger(stars) ? String(stars) : stars.toFixed(1);
}

export type FeatureFormat =
  | 'number'
  | 'integer'
  | 'percent'
  | 'seconds'
  | 'bpm'
  | 'rate'
  | 'per100'
  | 'semitones'
  | 'boolean';

export interface FeatureDisplay {
  readonly label: string;
  readonly format: FeatureFormat;
}

export const DIFFICULTY_FEATURE_DISPLAYS: Readonly<Record<string, FeatureDisplay>> = {
  tempo: { label: '速度', format: 'bpm' },
  noteRate: { label: '音符速率', format: 'rate' },
  shortNoteRatio: { label: '短时值占比', format: 'percent' },
  sixteenthNoteRatio: { label: '十六分占比', format: 'percent' },
  dottedOrTieRatio: { label: '附点/延长占比', format: 'percent' },
  rangeSemitones: { label: '音域跨度', format: 'semitones' },
  averageInterval: { label: '平均音程', format: 'semitones' },
  leapRatio: { label: '大跳占比', format: 'percent' },
  octaveJumpRatio: { label: '八度跳进占比', format: 'percent' },
  highRegisterRatio: { label: '高音区占比', format: 'percent' },
  accidentalNotes: { label: '变化音数', format: 'integer' },
  accidentalRatio: { label: '变化音占比', format: 'percent' },
  distinctAccidentalTypes: { label: '变化音种类', format: 'integer' },
  graceNotesPer100: { label: '倚音密度', format: 'per100' },
  trillsPer100: { label: '波音密度', format: 'per100' },
  staccatoPer100: { label: '顿音密度', format: 'per100' },
  beamedShortNoteRatio: { label: '连梁短音占比', format: 'percent' },
  longestPhraseSeconds: { label: '最长连续乐句', format: 'seconds' },
  averagePhraseSeconds: { label: '平均乐句', format: 'seconds' },
  longNoteRatio: { label: '长音占比', format: 'percent' },
  durationSeconds: { label: '有效时长', format: 'seconds' },
  measureCount: { label: '小节数', format: 'integer' },
  hasSecondaryVoice: { label: '双声部', format: 'boolean' },
  timeSignatureChanges: { label: '变拍号次数', format: 'integer' },
};

export const DIFFICULTY_LAB_UNITS = {
  seconds: '秒',
  bpm: 'BPM',
  rate: '音符/秒',
  per100: '次/100音',
  semitones: '半音',
  has: '有',
  none: '无',
} as const;

export const DIFFICULTY_LAB_COPY = {
  sourceLabel: '选择曲谱',
  sourceHint: '从曲谱库选择曲谱，或切换到「自定义简谱」实时计算。',
  customOption: '自定义简谱',
  customCategory: '自定义',
  customSourceLabel: '简谱文本',
  customSourcePlaceholder: '输入简谱文本…',
  untitled: '未命名曲谱',
  summary: {
    key: (key: string) => `1=${key}`,
    tempoPrefix: '速度',
    measureUnit: '小节',
    durationPrefix: '约',
    durationUnit: '秒',
  },
  parseErrorPrefix: '无法解析这份简谱：',
  noNotes: '这份简谱没有可计分的发声音符。',
  unknownParseError: '简谱格式有误。',
  skippedNotice: (count: number) => `曲谱库中有 ${count} 份曲谱无法计分，已跳过。`,
  comparisonTitle: '双画像对比',
  comparisonHint: '点击画像查看分项贡献；总分 0–100，维度分按乐器权重加权。',
  breakdownTitle: '分项贡献',
  breakdownEmpty: '暂无可展示的难度结果。',
  flagsTitle: '谱面标记',
  noFlags: '无特殊标记',
  tableTitle: '曲谱库一览',
  tableSortHint: '点击列标题切换排序；点击曲谱名查看分项。',
  tableColumns: {
    score: '曲谱',
    category: '分类',
    measures: '小节',
    duration: '时长',
    xiao: '洞箫',
    harmonica: '口琴',
  },
  breakdownColumns: {
    dimension: '维度',
    features: '原始特征',
    dimensionScore: '维度分',
    weight: '权重',
    contribution: '贡献分',
  },
  totalLabel: '加权合计',
  weightTotalLabel: '权重合计',
  weightsNote: '权重集中在 core 的乐器画像中，本页只读展示。',
  version: (version: string) => `算法版本 ${version}`,
  totalSuffix: '/ 100',
  levelPrefix: '等级',
  starsLabel: (stars: number) => `${formatDifficultyStars(stars)} / ${DIFFICULTY_MAX_STARS} 星`,
  starsSuffix: `/ ${DIFFICULTY_MAX_STARS}`,
  radarSubtitle: (total: number, stars: number) => `${total} 分 · ${formatDifficultyStars(stars)} 星`,
  radarAriaLabel: (summary: string) => `维度分数雷达图：${summary}`,
  radarHint: '六个维度的归一化得分（0–100）',
  emptyLibrary: '曲谱库暂无可计分曲谱。',
  sampleLabel: '曲谱库',
  customSubmitHint: '删除或修改文本后会实时重新计算。',
} as const;
