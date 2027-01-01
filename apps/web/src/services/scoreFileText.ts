import type { KeyName } from '@hh-jianpu/core';

export const MIDI_KEY_OPTIONS: readonly KeyName[] = [
  'C', 'C#', 'Db', 'D', 'D#', 'Eb', 'E', 'F', 'F#', 'Gb', 'G', 'G#', 'Ab', 'A', 'A#', 'Bb', 'B',
];

export const MIDI_FEEDBACK_TEXT = {
  exported: '已下载 .mid，包含原谱还原信息；在哈哈简谱中重新导入可恢复原调、原谱和音频。其他 MIDI 软件只读取通用音高、节奏和调号。',
  missingSource: '已下载标准 MIDI 音频；未附简谱还原信息，重新导入时只能按音频推算，不能保证恢复原谱。',
  retainedLegacy: '已下载 .mid，并保留原谱还原信息。此次播放时值不随新谱改动；如需同步重新导入，请用「移调」生成新谱后再下载。',
  preserved: 'MIDI 缺少可用的标准调号。请选择这份谱子原来的简谱调号，选定的调号会写入导入结果。',
  standardKey: 'MIDI 已提供标准调号，按原调号导入。',
  imported: '已导入 MIDI 简谱',
  originalMetadata: '标题：{title}\n调号：{key}\n拍号：{beats}/{beatValue}\n速度：{tempo}',
  selectKey: '选择简谱调号',
  choose: '请先选择简谱调号。',
  cancel: '取消导入',
  title: '原谱是什么调？',
  noGuess: '这份 MIDI 没有给出唯一可用的调号，不能仅凭音符猜回原图。',
  apply: '按所选调号导入',
  standard: '使用 MIDI 里的调号',
  unmapped: '此调号无法用于当前双声部简谱，请尝试其他调号。',
  noEditableMeasures: '原谱中找不到与 MIDI 音符对应的小节。',
  updated: '已按所选调号写入音频，原谱源码和还原信息已保留。',
  missing: '没有找到原谱还原信息；仅能按 MIDI 音高和节奏推算。',
} as const;
