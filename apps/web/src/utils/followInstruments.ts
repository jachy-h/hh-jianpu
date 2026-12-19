import type { KeyName } from '@hh-jianpu/core';
import { DIZI_EXAMPLE } from './diziFingering';
import { HARMONICA_EXAMPLE } from './harmonicaFingering';
import { XIAO_EXAMPLE } from './xiaoFingering';

export type FollowInstrumentKind = 'harmonica' | 'xiao' | 'dizi';
export type FollowTuningId = 'harmonica-c' | 'xiao-g' | 'dizi-small-g';

export interface FollowInstrument {
  readonly id: FollowInstrumentKind;
  readonly label: string;
  readonly cardTitle: string;
}

export interface FollowTuning {
  readonly id: FollowTuningId;
  readonly instrument: FollowInstrumentKind;
  readonly key: KeyName;
  readonly label: string;
  readonly detail: string;
  readonly note?: string;
  readonly diagramName?: string;
  readonly exampleTitle: string;
  readonly exampleSource: string;
}

export const FOLLOW_INSTRUMENTS: readonly FollowInstrument[] = [
  { id: 'harmonica', label: '12 孔半音阶口琴', cardTitle: '口琴吹吸' },
  { id: 'xiao', label: '八孔洞箫', cardTitle: '洞箫指法' },
  { id: 'dizi', label: '六孔笛子', cardTitle: '笛子指法' },
];

export const FOLLOW_TUNINGS: readonly FollowTuning[] = [
  {
    id: 'harmonica-c',
    instrument: 'harmonica',
    key: 'C',
    label: 'C 调',
    detail: '12 孔半音阶标准调音 · 1=C',
    exampleTitle: '认识第 5 孔',
    exampleSource: HARMONICA_EXAMPLE,
  },
  {
    id: 'xiao-g',
    instrument: 'xiao',
    key: 'G',
    label: 'G 调',
    detail: '筒音作 5（D4）· 1=G',
    diagramName: '八孔 G 调洞箫',
    exampleTitle: '洞箫基础练习',
    exampleSource: XIAO_EXAMPLE,
  },
  {
    id: 'dizi-small-g',
    instrument: 'dizi',
    key: 'G',
    label: '小G调',
    detail: '筒音作 5（D4）· 1=G',
    note: '大G调低音笛（七孔）暂未收录',
    diagramName: '六孔小G调笛子',
    exampleTitle: '笛子基础练习',
    exampleSource: DIZI_EXAMPLE,
  },
];

const instrumentById = new Map(FOLLOW_INSTRUMENTS.map(item => [item.id, item]));
const tuningById = new Map(FOLLOW_TUNINGS.map(item => [item.id, item]));

export function getFollowInstrument(id: FollowInstrumentKind): FollowInstrument {
  const instrument = instrumentById.get(id);
  if (!instrument) throw new Error(`未知乐器：${id}`);
  return instrument;
}

export function getFollowTuning(id: FollowTuningId): FollowTuning {
  const tuning = tuningById.get(id);
  if (!tuning) throw new Error(`未知调性：${id}`);
  return tuning;
}

export function getFollowTunings(instrument: FollowInstrumentKind): readonly FollowTuning[] {
  return FOLLOW_TUNINGS.filter(tuning => tuning.instrument === instrument);
}

export function getDefaultFollowTuning(instrument: FollowInstrumentKind): FollowTuning {
  const tuning = getFollowTunings(instrument)[0];
  if (!tuning) throw new Error(`乐器没有可用调性：${instrument}`);
  return tuning;
}

export function formatFollowTuningDetail(tuning: FollowTuning): string {
  return tuning.note ? `${tuning.detail}；${tuning.note}` : tuning.detail;
}
