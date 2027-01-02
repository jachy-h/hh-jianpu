import type { ParseError, Score } from '@hh-jianpu/core';

export type MInstrumentId = 'xiao8' | 'dizi6' | 'harmonica12' | 'harmonica10' | 'vocal' | 'general';
export type MInstrumentKey = 'C' | 'D' | 'E' | 'F' | 'G' | 'A' | 'Bb';
export type MScoreMode = 'read' | 'listen' | 'practice' | 'assess';
export type MTimbreId = 'xiao' | 'dizi' | 'harmonica' | 'natural-piano' | 'guzheng';
export type MLibraryTab = 'mine' | 'recent';

export interface MCalibrationStepRecord {
  readonly degree: '1' | '3' | '5';
  readonly pitchLabel: string;
  readonly deviationCents: number;
  readonly spreadCents: number;
}

export interface MInstrumentCalibration {
  readonly instrumentId: MInstrumentId;
  readonly key: MInstrumentKey;
  readonly offsetCents: number;
  readonly stabilityCents: number;
  readonly consistencyCents: number;
  readonly calibratedAt: number;
  readonly steps: readonly MCalibrationStepRecord[];
}

export interface MInstrument {
  readonly id: MInstrumentId;
  readonly name: string;
  readonly short: string;
  readonly icon: string;
  readonly timbreId: MTimbreId;
  readonly description: string;
}

export interface MTimbreOption {
  readonly id: MTimbreId;
  readonly label: string;
  readonly icon: string;
}

export interface MScoreModeOption {
  readonly id: MScoreMode;
  readonly label: string;
  readonly icon: string;
}

export type MLoopMode = 'off' | 'full' | 'segment';
export type MScoreHeaderMode = 'full' | 'compact' | 'minimal';

export interface MScoreLayoutPrefs {
  readonly fontSize: number;
  readonly lineGapPercent: number;
  readonly pageMargin: number;
  readonly fillLines: boolean;
  readonly measuresPerLine: number;
  readonly noteSpacingPercent: number;
  readonly measurePaddingPx: number;
  readonly lyricsFontSizePercent: number;
  readonly lyricOffsetPercent: number;
  readonly lyricRowGapPercent: number;
  readonly headerMode: MScoreHeaderMode;
  readonly headerGapPercent: number;
  readonly repeatPaddingPercent: number;
}

export interface MScorePrefs extends MScoreLayoutPrefs {
  readonly speed: number;
  readonly loopMode: MLoopMode;
  readonly loopStart: number;
  readonly loopEnd: number;
  readonly metronome: boolean;
  readonly showLyrics: boolean;
  readonly timbreId: MTimbreId;
  readonly instrumentId: MInstrumentId;
}

export interface MPracticeRecord {
  readonly id: string;
  readonly scoreId: string;
  readonly scoreTitle: string;
  readonly instrumentId: MInstrumentId;
  readonly at: number;
  readonly seconds: number;
  readonly accuracy: number | null;
}

export interface MScoreProgress {
  readonly measure: number;
  readonly progressPct: number;
  readonly updatedAt: number;
}

export interface MPreferences {
  readonly version: 1;
  readonly instrumentId: MInstrumentId;
  readonly instrumentKey: MInstrumentKey;
  readonly instrumentCalibration: MInstrumentCalibration | null;
  readonly darkMode: boolean;
  readonly wakeLock: boolean;
  readonly countIn: boolean;
  readonly recentIds: readonly string[];
  readonly perScore: Readonly<Record<string, MScorePrefs>>;
  readonly progress: Readonly<Record<string, MScoreProgress>>;
  readonly practiceHistory: readonly MPracticeRecord[];
}

export interface MScoreEntry {
  readonly id: string;
  readonly title: string;
  readonly artist: string;
  readonly source: string;
  readonly score: Score | null;
  readonly errors: readonly ParseError[];
  readonly builtIn: boolean;
  readonly category: string;
  readonly difficulty: string;
  readonly instruments: readonly string[];
  readonly hot: number;
  readonly folder: string;
  readonly updatedAt?: number;
  /** 行内小标记，例如非精选社区曲谱的「社区」。 */
  readonly badge?: string;
}

export interface MCommunityScoreEntry extends MScoreEntry {
  readonly communityShortId: string;
}

export interface MToastMessage {
  readonly id: number;
  readonly message: string;
}
