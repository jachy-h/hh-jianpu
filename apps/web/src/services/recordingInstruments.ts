import type { KeyName } from '@hh-jianpu/core';
import { FOLLOW_INSTRUMENTS, type FollowInstrumentKind } from '../utils/followInstruments';

// 练习预设使用实音 MIDI 范围，限于单音检测支持的频段。program 对应内置 GM 音色。
function profile<const T extends string>(id: T, label: string, family: string, min: number, max: number,
  program: number, key: KeyName = 'C', octave = 0) {
  return { id, label, family, min, max, program, key, octave };
}

export const extraInstruments = [
  profile('natural-piano', '钢琴', '键盘', 36, 98, 0),
  profile('accordion', '手风琴', '键盘', 41, 89, 21),
  profile('guitar', '古典吉他', '弹拨', 40, 83, 24, 'C', -1),
  profile('steel-guitar', '民谣吉他', '弹拨', 40, 84, 25, 'C', -1),
  profile('electric-guitar', '电吉他', '弹拨', 40, 88, 27, 'C', -1),
  profile('violin', '小提琴', '弓弦', 55, 98, 40),
  profile('viola', '中提琴', '弓弦', 48, 88, 41),
  profile('cello', '大提琴', '弓弦', 36, 81, 42, 'C', -1),
  profile('trumpet', '小号', '铜管', 52, 82, 56, 'Bb', -1),
  profile('trombone', '长号', '铜管', 40, 72, 57, 'Bb', -1),
  profile('horn', '圆号', '铜管', 41, 77, 60, 'F', -1),
  profile('alto-sax', '中音萨克斯', '木管', 49, 80, 65, 'Eb', -1),
  profile('tenor-sax', '次中音萨克斯', '木管', 44, 76, 66, 'Bb', -2),
  profile('oboe', '双簧管', '木管', 58, 91, 68),
  profile('clarinet', '单簧管', '木管', 50, 91, 71, 'Bb', -1),
  profile('flute', '长笛', '木管', 60, 96, 73),
  profile('recorder', '高音竖笛', '木管', 72, 98, 74, 'C', 1),
  profile('ocarina', '陶笛', '木管', 57, 77, 79),
];

export type RecordingInstrument = FollowInstrumentKind | typeof extraInstruments[number]['id'];
export const recordingCatalog = [
  ...FOLLOW_INSTRUMENTS.map(item => ({ id: item.id, label: item.shortLabel, family: '常用乐器' })),
  ...extraInstruments,
];

export function isRecordingInstrument(id: unknown): id is RecordingInstrument {
  return recordingCatalog.some(item => item.id === id);
}
export function recordingProfile(id: string) {
  return extraInstruments.find(item => item.id === id);
}
