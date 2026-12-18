import type { DifficultyInstrument } from '@hh-jianpu/core';
import { DIFFICULTY_INSTRUMENT_LABELS } from './components/DifficultyStars/config';

export const PRACTICE_INSTRUMENT_OPTIONS: readonly {
  readonly id: DifficultyInstrument;
  readonly label: string;
}[] = [
  { id: 'xiao', label: DIFFICULTY_INSTRUMENT_LABELS.xiao },
  { id: 'harmonica', label: DIFFICULTY_INSTRUMENT_LABELS.harmonica },
];

export const PRACTICE_INSTRUMENT_COPY = {
  label: '常用乐器',
  hint: '切换常用乐器后，曲谱列表的难度星会按对应乐器画像计算。',
} as const;
