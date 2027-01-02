import { LAYOUT_PRESETS } from '@hh-jianpu/core';
import type { LayoutConfig, LayoutTuning } from '@hh-jianpu/core';
import type {
  MInstrument,
  MInstrumentId,
  MInstrumentKey,
  MScoreHeaderMode,
  MScoreLayoutPrefs,
  MScoreModeOption,
  MScorePrefs,
  MTimbreId,
  MTimbreOption,
} from './types';

export const M_DEFAULT_INSTRUMENT_ID: MInstrumentId = 'xiao8';
export const M_DEFAULT_TIMBRE_ID: MTimbreId = 'xiao';
export const M_PREFS_STORAGE_KEY = 'hh-jianpu:m:prefs';
export const M_DEFAULT_FONT_SIZE = 28;
export const M_FONT_SIZE_RANGE = { min: 16, max: 40 } as const;
export const M_DEFAULT_LINE_GAP_PERCENT = 100;
export const M_LINE_GAP_PERCENT_RANGE = { min: 70, max: 160 } as const;
export const M_LINE_GAP_PRESETS = [
  { id: 'compact', label: '紧凑', value: 85 },
  { id: 'standard', label: '标准', value: 100 },
  { id: 'loose', label: '宽松', value: 130 },
] as const;
export const M_SCORE_EDGE_PAD_FONT_STEP = 0.3;
export const M_DEFAULT_PAGE_MARGIN = 10;
export const M_PAGE_MARGIN_RANGE = { min: 8, max: 24 } as const;
export const M_DEFAULT_MEASURES_PER_LINE = 0;
export const M_MEASURES_PER_LINE_MAX = 4;
export const M_DEFAULT_NOTE_SPACING_PERCENT = 100;
export const M_NOTE_SPACING_PERCENT_RANGE = { min: 80, max: 130 } as const;
export const M_DEFAULT_MEASURE_PADDING_PX = 3;
export const M_MEASURE_PADDING_PX_RANGE = { min: 0, max: 8 } as const;
export const M_DEFAULT_LYRICS_FONT_SIZE_PERCENT = 85;
export const M_LYRICS_FONT_SIZE_PERCENT_RANGE = { min: 75, max: 100 } as const;
export const M_DEFAULT_LYRIC_OFFSET_PERCENT = 100;
export const M_LYRIC_OFFSET_PERCENT_RANGE = { min: 60, max: 130 } as const;
export const M_DEFAULT_LYRIC_ROW_GAP_PERCENT = 100;
export const M_LYRIC_ROW_GAP_PERCENT_RANGE = { min: 80, max: 140 } as const;
export const M_DEFAULT_HEADER_MODE: MScoreHeaderMode = 'full';
export const M_HEADER_MODE_OPTIONS: readonly { readonly id: MScoreHeaderMode; readonly label: string }[] = [
  { id: 'full', label: '完整' },
  { id: 'compact', label: '精简' },
  { id: 'minimal', label: '仅调号拍号' },
];
export const M_DEFAULT_HEADER_GAP_PERCENT = 100;
export const M_HEADER_GAP_PERCENT_RANGE = { min: 60, max: 160 } as const;
export const M_DEFAULT_REPEAT_PADDING_PERCENT = 100;
export const M_REPEAT_PADDING_PERCENT_RANGE = { min: 60, max: 160 } as const;
/** 字号大于默认值时，按差值轻微增加上下左右留白。 */
export function getMScoreEdgeExtraPadding(fontSize: number): number {
  return Math.max(0, Math.round((fontSize - M_DEFAULT_FONT_SIZE) * M_SCORE_EDGE_PAD_FONT_STEP));
}
export function getMScoreLayoutConfig(prefs: MScoreLayoutPrefs): Partial<LayoutConfig> {
  const compact = LAYOUT_PRESETS.compact;
  const extra = getMScoreEdgeExtraPadding(prefs.fontSize);
  const lineGapScale = prefs.lineGapPercent / 100;
  const headerScale = prefs.headerGapPercent / 100;
  const noteSpacingScale = prefs.noteSpacingPercent / 100;
  const lyricOffsetScale = prefs.lyricOffsetPercent / 100;
  const lyricRowGapScale = prefs.lyricRowGapPercent / 100;
  const repeatPaddingScale = prefs.repeatPaddingPercent / 100;
  const minimalHeader = prefs.headerMode === 'minimal';
  const headerTop = Math.round((minimalHeader ? 48 : compact.shared.marginTop) * headerScale) + extra;
  const tuning: LayoutTuning = {
    ...compact,
    shared: {
      ...compact.shared,
      marginLeft: prefs.pageMargin + extra,
      marginTop: headerTop,
      lyricOffsetRatio: compact.shared.lyricOffsetRatio * lyricOffsetScale,
      lyricsFontSizeRatio: prefs.lyricsFontSizePercent / 100,
    },
    natural: {
      ...compact.natural,
      lineGapRatio: compact.natural.lineGapRatio * lineGapScale,
      minLineGap: compact.natural.minLineGap * lineGapScale,
      lyricClearanceRatio: compact.natural.lyricClearanceRatio * lineGapScale,
      fillLines: prefs.fillLines,
      beatSpacingRatio: compact.natural.beatSpacingRatio * noteSpacingScale,
      noteSpacingFactor: compact.natural.noteSpacingFactor * noteSpacingScale,
      noteSafetySpacingRatio: compact.natural.noteSafetySpacingRatio * noteSpacingScale,
      minNoteSpacingRatio: compact.natural.minNoteSpacingRatio * noteSpacingScale,
      measurePaddingRatio: prefs.measurePaddingPx / 18,
      lyricRowGapRatio: compact.natural.lyricRowGapRatio * lyricRowGapScale,
      repeatPaddingRatio: compact.natural.repeatPaddingRatio * repeatPaddingScale,
    },
  };
  return {
    tuning,
    ...(prefs.measuresPerLine > 0 ? { measuresPerLine: prefs.measuresPerLine } : {}),
    ...(minimalHeader ? { marginTop: headerTop } : {}),
  };
}
export const M_SPEED_OPTIONS = [0.5, 0.75, 1, 1.25] as const;
export const M_SCROLL_SPEEDS = [0.5, 0.75, 1, 1.5, 2] as const;
export const M_LOOP_GAP_BEATS = 4;

export const M_INSTRUMENTS: readonly MInstrument[] = [
  { id: 'xiao8', name: '八孔洞箫', short: '八孔 G 调洞箫', icon: 'air', timbreId: 'xiao', description: '指法图示 · 气息 · 音准' },
  { id: 'dizi6', name: '六孔竹笛', short: '六孔 G 调竹笛', icon: 'music_note', timbreId: 'dizi', description: '孔位图示 · 换气 · 音准' },
  { id: 'harmonica12', name: '半音阶口琴', short: '12 孔 C 调口琴', icon: 'keyboard', timbreId: 'harmonica', description: '孔位 · 吹吸 · 推键提示' },
  { id: 'harmonica10', name: '十孔口琴', short: '十孔口琴', icon: 'piano', timbreId: 'harmonica', description: '孔位 · 吹吸提示' },
  { id: 'vocal', name: '声乐视唱', short: '首调唱谱', icon: 'mic', timbreId: 'natural-piano', description: 'Do Re Mi 唱名 · 音准测评' },
  { id: 'general', name: '通用看谱', short: '纯简谱 / 节拍器', icon: 'article', timbreId: 'natural-piano', description: '无指法干扰 · 专注读谱' },
];

export const M_INSTRUMENT_KEYS: readonly MInstrumentKey[] = ['C', 'D', 'E', 'F', 'G', 'A', 'Bb'];

export const M_DEFAULT_INSTRUMENT_KEYS: Readonly<Record<MInstrumentId, MInstrumentKey>> = {
  xiao8: 'G',
  dizi6: 'G',
  harmonica12: 'C',
  harmonica10: 'C',
  vocal: 'C',
  general: 'C',
};

export function isMInstrumentKey(value: unknown): value is MInstrumentKey {
  return typeof value === 'string' && (M_INSTRUMENT_KEYS as readonly string[]).includes(value);
}

export function getMDefaultInstrumentKey(id: MInstrumentId): MInstrumentKey {
  return M_DEFAULT_INSTRUMENT_KEYS[id];
}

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
  { id: 'assess', label: '测评', icon: 'mic' },
];

export const M_FOLDERS = ['全部', '洞箫常练', '入门曲单', '演出曲单', '我的创作'] as const;

export const M_CALIBRATION_STEPS = [
  { degree: '1', semitone: 0, title: '第 1 音 · 1（do）', instruction: '用当前乐器演奏所选调的 1（do），高低八度都可以，保持约 1 秒。' },
  { degree: '3', semitone: 4, title: '第 2 音 · 3（mi）', instruction: '演奏所选调的 3（mi），保持约 1 秒。' },
  { degree: '5', semitone: 7, title: '第 3 音 · 5（sol）', instruction: '演奏所选调的 5（sol），保持约 1 秒。' },
] as const;

export const M_COMMUNITY_TEXT = {
  sectionTitle: '社区曲谱',
  nonFeaturedBadge: '社区',
  loadingMore: '加载中…',
  opening: '正在打开社区曲谱…',
  missingTitle: '没有找到这首社区曲谱',
  missingDescription: '它可能已经被撤下，返回首页看看其他曲谱吧。',
  errorTitle: '这份社区曲谱暂时无法打开',
  backHome: '返回首页',
} as const;

export const M_CALIBRATION_TEXT = {
  intro: '先选择你的乐器和乐器的调，再按下方提示演奏 3 个音。校准会计算整体音准偏差并保存为默认乐器。',
  startMic: '开启麦克风开始校准',
  continueMic: '继续校准',
  stopMic: '关闭麦克风',
  openingMic: '正在打开麦克风…',
  restart: '重新校准',
  complete: '校准完成，已保存为默认乐器',
  savedToast: (instrument: string) => `已校准并设为默认乐器：${instrument}`,
  waiting: '等待吹奏或演奏…',
  holding: (frames: number, total: number) => `保持稳定 ${frames}/${total}`,
  captured: (step: number, next: number) => `第 ${step} 个音已记录，下一步请演奏第 ${next} 个音。`,
  retryInterval: (step: number, residualCents: number) => `第 ${step} 个音与另外两个音的音准相差 ${residualCents} 音分，请只重奏这一步。`,
  retryUnstable: (step: number, spreadCents: number) => `第 ${step} 个音波动较大（${spreadCents} 音分），请演奏稳定后重试。`,
  wrongNote: (step: number, key: string, degree: string, detected: string) => `第 ${step} 个音应为 ${key} 调的 ${degree}，检测到 ${detected}，请核对乐器的调后重奏。`,
  stepTag: (step: number) => `第 ${step} 步`,
  stepCount: (done: number, total: number) => `已记录 ${done}/${total} 个参考音`,
  liveWaiting: '等待演奏…',
  liveUnstable: '音高有波动，请演奏稳定一些',
  offsetNote: '整体偏差为所选乐器与本次演奏的合并音准偏差。',
} as const;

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

export function getMInstrument(id: MInstrumentId, key: MInstrumentKey = getMDefaultInstrumentKey(id)): MInstrument {
  const instrument = M_INSTRUMENTS.find(item => item.id === id) ?? M_INSTRUMENTS[0];
  if (id === 'xiao8') return { ...instrument, short: `八孔 ${key} 调洞箫` };
  if (id === 'dizi6') return { ...instrument, short: `六孔 ${key} 调竹笛` };
  if (id === 'harmonica12') return { ...instrument, short: `12 孔 ${key} 调口琴` };
  return instrument;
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
    lineGapPercent: M_DEFAULT_LINE_GAP_PERCENT,
    pageMargin: M_DEFAULT_PAGE_MARGIN,
    fillLines: true,
    measuresPerLine: M_DEFAULT_MEASURES_PER_LINE,
    noteSpacingPercent: M_DEFAULT_NOTE_SPACING_PERCENT,
    measurePaddingPx: M_DEFAULT_MEASURE_PADDING_PX,
    lyricsFontSizePercent: M_DEFAULT_LYRICS_FONT_SIZE_PERCENT,
    lyricOffsetPercent: M_DEFAULT_LYRIC_OFFSET_PERCENT,
    lyricRowGapPercent: M_DEFAULT_LYRIC_ROW_GAP_PERCENT,
    headerMode: M_DEFAULT_HEADER_MODE,
    headerGapPercent: M_DEFAULT_HEADER_GAP_PERCENT,
    repeatPaddingPercent: M_DEFAULT_REPEAT_PADDING_PERCENT,
    loopMode: 'off',
    loopStart: 0,
    loopEnd: Math.min(3, lastMeasureIndex),
    metronome: false,
    showLyrics: true,
    timbreId: instrument.timbreId,
    instrumentId,
  };
}
