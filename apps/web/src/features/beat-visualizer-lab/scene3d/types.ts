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

export type SoundId = 'wood' | 'click' | 'bell' | 'soft';

export interface SoundOption {
  readonly id: SoundId;
  readonly label: string;
}

export const SOUND_OPTIONS: readonly SoundOption[] = [
  { id: 'wood', label: '木鱼' },
  { id: 'click', label: '电子' },
  { id: 'bell', label: '铃音' },
  { id: 'soft', label: '柔音' },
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
  { id: 'wave', label: '波浪', hint: '大振幅、正弦起伏' },
  { id: 'rolling', label: '丘陵', hint: '柔和的多倍频噪声' },
  { id: 'ridged', label: '山脊', hint: '尖锐的山脊线' },
  { id: 'turbulent', label: '湍流', hint: '高频、不规则' },
  { id: 'calm', label: '平缓', hint: '轻微起伏' },
];


export type PlaybackStatus = 'stopped' | 'playing' | 'paused';

export interface BeatSnapshot {
  readonly positionBeats: number;
  readonly bpm: number;
  readonly status: PlaybackStatus;
  readonly meter: MeterDefinition;
  readonly barIndex: number;
  readonly beatIndex: number;
  readonly phase: number;
  readonly revision: number;
}
