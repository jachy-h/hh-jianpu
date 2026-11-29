export type MeterId = '2/4' | '3/4' | '4/4' | '6/8';

export interface MeterDefinition {
  readonly id: MeterId;
  readonly label: string;
  /** 每小节拍数。6/8 以八分音符为一拍。 */
  readonly beatsPerBar: number;
  readonly beatUnit: 4 | 8;
  /** 重拍所在的拍索引（从 0 开始）。 */
  readonly accentBeats: readonly number[];
}

export const METERS: Record<MeterId, MeterDefinition> = {
  '2/4': { id: '2/4', label: '2/4', beatsPerBar: 2, beatUnit: 4, accentBeats: [0] },
  '3/4': { id: '3/4', label: '3/4', beatsPerBar: 3, beatUnit: 4, accentBeats: [0] },
  '4/4': { id: '4/4', label: '4/4', beatsPerBar: 4, beatUnit: 4, accentBeats: [0] },
  '6/8': { id: '6/8', label: '6/8', beatsPerBar: 6, beatUnit: 8, accentBeats: [0, 3] },
};

export const METER_IDS: readonly MeterId[] = ['2/4', '3/4', '4/4', '6/8'];

/** 把用户标记的重拍限制在当前拍号范围内：去重、排序、丢弃越界值。 */
export const normalizeAccentBeats = (
  beats: readonly number[],
  beatsPerBar: number,
): number[] => {
  const allowed = new Set<number>();
  for (const beat of beats) {
    if (Number.isInteger(beat) && beat >= 0 && beat < beatsPerBar) allowed.add(beat);
  }
  return [...allowed].sort((a, b) => a - b);
};

/** 判断绝对拍索引是否落在重拍上；负索引同样按小节循环。 */
export const isAccentBeat = (
  index: number,
  beatsPerBar: number,
  accentBeats: readonly number[],
): boolean => {
  if (beatsPerBar <= 0) return false;
  const beatIndex = ((index % beatsPerBar) + beatsPerBar) % beatsPerBar;
  return accentBeats.includes(beatIndex);
};

export type SoundId = 'wood' | 'click' | 'bell' | 'soft' | 'dongda' | 'diy';

export interface SoundOption {
  readonly id: SoundId;
  readonly label: string;
}

export const SOUND_OPTIONS: readonly SoundOption[] = [
  { id: 'wood', label: '木鱼' },
  { id: 'click', label: '电子' },
  { id: 'bell', label: '铃音' },
  { id: 'soft', label: '柔音' },
  { id: 'dongda', label: '咚哒' },
  { id: 'diy', label: 'DIY' },
];

export type PathStyle = 'straight' | 'curve' | 'hills';

export interface PathStyleOption {
  readonly id: PathStyle;
  readonly label: string;
}

export const PATH_STYLES: readonly PathStyleOption[] = [
  { id: 'straight', label: '直线' },
  { id: 'curve', label: '弯曲' },
  { id: 'hills', label: '起伏' },
];

export type NoisePreset = 'wave' | 'rolling' | 'ridged' | 'turbulent' | 'calm';

export interface NoisePresetOption {
  readonly id: NoisePreset;
  readonly label: string;
  readonly hint: string;
}

/** 多种程序化起伏预设，路径与小球共用。 */
export const NOISE_PRESETS: readonly NoisePresetOption[] = [
  { id: 'wave', label: '波浪', hint: '大起大落的长波' },
  { id: 'rolling', label: '丘陵', hint: '宽缓起伏的多倍频噪声' },
  { id: 'ridged', label: '山脊', hint: '高耸尖锐的山脊线' },
  { id: 'turbulent', label: '湍流', hint: '高频抖动的乱流' },
  { id: 'calm', label: '平缓', hint: '接近平坦的轻微起伏' },
];


/** 一拍内部的音符数；在 2/4、3/4、4/4 中分别对应四分、八分、三连音、十六分。 */
export type BeatNote = 1 | 2 | 3 | 4;

export interface BeatNoteOption {
  readonly value: BeatNote;
  readonly label: string;
  readonly hint: string;
}

export const BEAT_NOTE_OPTIONS: readonly BeatNoteOption[] = [
  { value: 1, label: '每拍 1 个音符', hint: '四分' },
  { value: 2, label: '每拍 2 个音符', hint: '八分' },
  { value: 3, label: '每拍 3 个音符', hint: '三连' },
  { value: 4, label: '每拍 4 个音符', hint: '十六' },
];

export type PlaybackStatus = 'stopped' | 'playing' | 'paused';

export interface BeatSnapshot {
  readonly positionBeats: number;
  readonly bpm: number;
  readonly status: PlaybackStatus;
  readonly meter: MeterDefinition;
  readonly barIndex: number;
  readonly beatIndex: number;
  /** 当前用户标记的重拍（拍索引从 0 开始）。 */
  readonly accentBeats: readonly number[];
  readonly phase: number;
  /** 当前拍的拍内音符数。 */
  readonly beatNote: BeatNote;
  /** 当前拍内第几个音符，从 0 开始。 */
  readonly noteIndex: number;
  /** 当前音符内的相位，0–1。 */
  readonly notePhase: number;
  /** 从小节起点开始累计的绝对音符序号。 */
  readonly absoluteNote: number;
  readonly revision: number;
}
