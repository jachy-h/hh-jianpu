import { BUILTIN_SCORES } from './catalog';
import {
  createDefaultScorePrefs,
  M_DEFAULT_FONT_SIZE,
  M_FONT_SIZE_RANGE,
  M_INSTRUMENTS,
  M_PREFS_STORAGE_KEY,
  M_TIMBRES,
} from './config';
import type {
  MInstrumentId,
  MPracticeRecord,
  MPreferences,
  MScorePrefs,
  MScoreProgress,
  MTimbreId,
} from './types';

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isInstrumentId(value: unknown): value is MInstrumentId {
  return typeof value === 'string' && M_INSTRUMENTS.some(instrument => instrument.id === value);
}

function isTimbreId(value: unknown): value is MTimbreId {
  return typeof value === 'string' && M_TIMBRES.some(timbre => timbre.id === value);
}

function booleanOr(value: unknown, fallback: boolean): boolean {
  return typeof value === 'boolean' ? value : fallback;
}

function clampNumber(value: unknown, min: number, max: number, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? Math.min(max, Math.max(min, value)) : fallback;
}

function integerOr(value: unknown, min: number, max: number, fallback: number): number {
  return typeof value === 'number' && Number.isInteger(value) ? Math.min(max, Math.max(min, value)) : fallback;
}

function stringList(value: unknown, limit = 100): readonly string[] {
  if (!Array.isArray(value)) return [];
  const entries = value.filter((item): item is string => typeof item === 'string' && item.length > 0);
  return [...new Set(entries)].slice(0, limit);
}

export function createDefaultPreferences(): MPreferences {
  return {
    version: 1,
    instrumentId: 'xiao8',
    darkMode: false,
    wakeLock: true,
    countIn: true,
    favoriteIds: BUILTIN_SCORES.filter(score => score.initiallyLiked).map(score => score.id),
    recentIds: [],
    perScore: {},
    progress: {},
    practiceHistory: [],
  };
}

function normalizeScorePrefs(value: unknown, fallback: MScorePrefs): MScorePrefs {
  if (!isRecord(value)) return fallback;
  return {
    speed: clampNumber(value.speed, 0.25, 2, fallback.speed),
    fontSize: Math.round(clampNumber(value.fontSize, M_FONT_SIZE_RANGE.min, M_FONT_SIZE_RANGE.max, fallback.fontSize)),
    transpose: Math.round(clampNumber(value.transpose, -11, 11, fallback.transpose)),
    loopMode: value.loopMode === 'off' || value.loopMode === 'full' || value.loopMode === 'segment'
      ? value.loopMode
      : value.loopEnabled === true ? 'segment' : fallback.loopMode,
    loopStart: integerOr(value.loopStart, 0, Number.MAX_SAFE_INTEGER, fallback.loopStart),
    loopEnd: integerOr(value.loopEnd, 0, Number.MAX_SAFE_INTEGER, fallback.loopEnd),
    metronome: booleanOr(value.metronome, fallback.metronome),
    showLyrics: booleanOr(value.showLyrics, fallback.showLyrics),
    timbreId: isTimbreId(value.timbreId) ? value.timbreId : fallback.timbreId,
    instrumentId: isInstrumentId(value.instrumentId) ? value.instrumentId : fallback.instrumentId,
  };
}

function normalizeProgress(value: unknown): MScoreProgress | null {
  if (!isRecord(value)) return null;
  const measure = integerOr(value.measure, 1, 9999, 1);
  return {
    measure,
    progressPct: Math.round(clampNumber(value.progressPct, 0, 100, 0)),
    updatedAt: clampNumber(value.updatedAt, 0, Number.MAX_SAFE_INTEGER, 0),
  };
}

function normalizePracticeRecord(value: unknown): MPracticeRecord | null {
  if (!isRecord(value) || typeof value.id !== 'string' || typeof value.scoreId !== 'string'
    || typeof value.scoreTitle !== 'string' || !isInstrumentId(value.instrumentId)) return null;
  const accuracy = typeof value.accuracy === 'number' && Number.isFinite(value.accuracy)
    ? Math.round(Math.min(100, Math.max(0, value.accuracy))) : null;
  return {
    id: value.id,
    scoreId: value.scoreId,
    scoreTitle: value.scoreTitle,
    instrumentId: value.instrumentId,
    at: clampNumber(value.at, 0, Number.MAX_SAFE_INTEGER, 0),
    seconds: Math.round(clampNumber(value.seconds, 0, 86400, 0)),
    accuracy,
  };
}

export function normalizePreferences(value: unknown): MPreferences {
  const defaults = createDefaultPreferences();
  if (!isRecord(value)) return defaults;
  const instrumentId = isInstrumentId(value.instrumentId) ? value.instrumentId : defaults.instrumentId;
  const basePrefs = createDefaultScorePrefs(instrumentId, 8);
  const perScore: Record<string, MScorePrefs> = {};
  if (isRecord(value.perScore)) {
    for (const [id, rawPrefs] of Object.entries(value.perScore)) {
      perScore[id] = normalizeScorePrefs(rawPrefs, basePrefs);
    }
  }
  const progress: Record<string, MScoreProgress> = {};
  if (isRecord(value.progress)) {
    for (const [id, rawProgress] of Object.entries(value.progress)) {
      const normalized = normalizeProgress(rawProgress);
      if (normalized) progress[id] = normalized;
    }
  }
  const practiceHistory = Array.isArray(value.practiceHistory)
    ? value.practiceHistory.map(normalizePracticeRecord).filter((record): record is MPracticeRecord => record !== null).slice(0, 200)
    : [];
  return {
    version: 1,
    instrumentId,
    darkMode: booleanOr(value.darkMode, defaults.darkMode),
    wakeLock: booleanOr(value.wakeLock, defaults.wakeLock),
    countIn: booleanOr(value.countIn, defaults.countIn),
    favoriteIds: stringList(value.favoriteIds),
    recentIds: stringList(value.recentIds, 24),
    perScore,
    progress,
    practiceHistory,
  };
}

export function loadPreferences(): MPreferences {
  try {
    const raw = window.localStorage.getItem(M_PREFS_STORAGE_KEY);
    return raw ? normalizePreferences(JSON.parse(raw) as unknown) : createDefaultPreferences();
  } catch {
    return createDefaultPreferences();
  }
}

export function savePreferences(preferences: MPreferences): boolean {
  try {
    window.localStorage.setItem(M_PREFS_STORAGE_KEY, JSON.stringify(preferences));
    return true;
  } catch {
    return false;
  }
}

/** 读取单曲偏好并把循环范围夹在真实小节范围内。 */
export function resolveScorePrefs(preferences: MPreferences, scoreId: string, measureCount: number): MScorePrefs {
  const lastMeasureIndex = Math.max(0, measureCount - 1);
  const fallback = createDefaultScorePrefs(preferences.instrumentId, measureCount);
  const stored = preferences.perScore[scoreId];
  const merged = stored ? { ...fallback, ...stored } : fallback;
  const loopStart = Math.min(merged.loopStart, lastMeasureIndex);
  const loopEnd = Math.min(Math.max(merged.loopEnd, loopStart), lastMeasureIndex);
  return {
    ...merged,
    fontSize: Math.round(clampNumber(merged.fontSize, M_FONT_SIZE_RANGE.min, M_FONT_SIZE_RANGE.max, M_DEFAULT_FONT_SIZE)),
    loopStart,
    loopEnd,
  };
}

export function findNextSpeed(current: number, speeds: readonly number[]): number {
  const currentIndex = speeds.findIndex(speed => Math.abs(speed - current) < 0.001);
  return speeds[(currentIndex + 1) % speeds.length] ?? speeds[0];
}
