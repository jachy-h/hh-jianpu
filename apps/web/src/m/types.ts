import type { ParseError, Score } from '@hh-jianpu/core';

export type MInstrumentId = 'xiao8' | 'dizi6' | 'harmonica12' | 'harmonica10' | 'vocal' | 'general';
export type MScoreMode = 'read' | 'listen' | 'practice' | 'sing' | 'assess';
export type MTimbreId = 'xiao' | 'dizi' | 'harmonica' | 'natural-piano' | 'guzheng';
export type MGlobalSheet = 'create' | 'ocr' | 'metronome' | 'tuner' | null;
export type MLibraryTab = 'mine' | 'favorite' | 'recent';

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

export interface MScorePrefs {
  readonly speed: number;
  readonly fontSize: number;
  readonly transpose: number;
  readonly loopEnabled: boolean;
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
  readonly darkMode: boolean;
  readonly wakeLock: boolean;
  readonly countIn: boolean;
  readonly favoriteIds: readonly string[];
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
  readonly initiallyLiked?: boolean;
  readonly updatedAt?: number;
}

export interface MToastMessage {
  readonly id: number;
  readonly message: string;
}
