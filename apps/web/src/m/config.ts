import type {
  MInstrument,
  MInstrumentId,
  MScoreModeOption,
  MScorePrefs,
  MTimbreId,
  MTimbreOption,
} from './types';

export const M_DEFAULT_INSTRUMENT_ID: MInstrumentId = 'xiao8';
export const M_DEFAULT_TIMBRE_ID: MTimbreId = 'xiao';
export const M_PREFS_STORAGE_KEY = 'hh-jianpu:m:prefs';
export const M_DEFAULT_FONT_SIZE = 22;
export const M_FONT_SIZE_RANGE = { min: 18, max: 28 } as const;
export const M_SPEED_OPTIONS = [0.5, 0.75, 1, 1.25] as const;
export const M_SCROLL_SPEEDS = [0.5, 0.75, 1, 1.5, 2] as const;
export const M_LOOP_GAP_BEATS = 0;

export const M_INSTRUMENTS: readonly MInstrument[] = [
  { id: 'xiao8', name: '八孔洞箫', short: '八孔 G 调洞箫', icon: 'air', timbreId: 'xiao', description: '指法图示 · 气息 · 音准' },
  { id: 'dizi6', name: '六孔竹笛', short: '六孔 G 调竹笛', icon: 'music_note', timbreId: 'dizi', description: '孔位图示 · 换气 · 音准' },
  { id: 'harmonica12', name: '半音阶口琴', short: '12 孔 C 调口琴', icon: 'keyboard', timbreId: 'harmonica', description: '孔位 · 吹吸 · 推键提示' },
  { id: 'harmonica10', name: '十孔口琴', short: '十孔口琴', icon: 'piano', timbreId: 'harmonica', description: '孔位 · 吹吸提示' },
  { id: 'vocal', name: '声乐视唱', short: '首调唱谱', icon: 'mic', timbreId: 'natural-piano', description: 'Do Re Mi 唱名 · 音准测评' },
  { id: 'general', name: '通用看谱', short: '纯简谱 / 节拍器', icon: 'article', timbreId: 'natural-piano', description: '无指法干扰 · 专注读谱' },
];

export const M_TIMBRES: readonly MTimbreOption[] = [
  { id: 'xiao', label: '洞箫', icon: 'air' },
  { id: 'dizi', label: '竹笛', icon: 'music_note' },
  { id: 'harmonica', label: '口琴', icon: 'keyboard' },
  { id: 'natural-piano', label: '钢琴', icon: 'piano' },
  { id: 'guzheng', label: '古筝', icon: 'library_music' },
];

export const M_SCORE_MODES: readonly MScoreModeOption[] = [
  { id: 'read', label: '看谱', icon: 'visibility' },
  { id: 'listen', label: '听谱', icon: 'headphones' },
  { id: 'practice', label: '跟练', icon: 'school' },
  { id: 'sing', label: '唱谱', icon: 'graphic_eq' },
  { id: 'assess', label: '测评', icon: 'mic' },
];

export const M_CATEGORIES = ['全部', '民乐', '古风', '流行', '经典', '动漫', '儿歌'] as const;
export const M_FOLDERS = ['全部', '洞箫常练', '入门曲单', '演出曲单', '我的创作'] as const;

export const M_TRANSPOSE_KEYS = ['C', 'D', 'E', 'F', 'G', 'A', 'Bb'] as const;

export const M_EDITOR_SYMBOLS: readonly { readonly label: string; readonly snippet: string }[] = [
  { label: '| 小节', snippet: ' | ' },
  { label: '- 延音', snippet: ' - ' },
  { label: '/ 八分', snippet: '/' },
  { label: "' 高音", snippet: "'" },
  { label: ', 低音', snippet: ',' },
  { label: 'v 换气', snippet: ' v ' },
];

export const M_NEW_SOURCE = [
  '---',
  '标题：未命名曲谱',
  '作者：我的创作',
  '调号：C',
  '拍号：4/4',
  '速度：88',
  '---',
  '',
  'Q 1 2 3 5 | 6 5 3 - ||',
].join('\n');

export const M_SAMPLE_SOURCE = [
  '---',
  '标题：青花瓷（副歌片段）',
  '作者：周杰伦',
  '调号：A',
  '拍号：4/4',
  '速度：78',
  '---',
  '',
  'Q 5 5/3/ 2/3/ 6, | 2/3/ 5/3/ 2 - | v',
  'C 天 青 色 等 烟 雨 而 我 在 等 你',
  'Q 5 5/3/ 2/3/ 6, | 2/3/ 2/1/ 1 - ||',
  'C 炊 烟 袅 袅 升 起 隔 江 千 万 里',
].join('\n');

export function getMInstrument(id: MInstrumentId): MInstrument {
  return M_INSTRUMENTS.find(instrument => instrument.id === id) ?? M_INSTRUMENTS[0];
}

export function getMTimbre(id: MTimbreId): MTimbreOption {
  return M_TIMBRES.find(timbre => timbre.id === id) ?? M_TIMBRES[0];
}

export function createDefaultScorePrefs(instrumentId: MInstrumentId, measureCount: number): MScorePrefs {
  const instrument = getMInstrument(instrumentId);
  const lastMeasureIndex = Math.max(0, measureCount - 1);
  return {
    speed: 1,
    fontSize: M_DEFAULT_FONT_SIZE,
    transpose: 0,
    loopEnabled: false,
    loopStart: 0,
    loopEnd: Math.min(3, lastMeasureIndex),
    metronome: false,
    showLyrics: true,
    timbreId: instrument.timbreId,
    instrumentId,
  };
}
