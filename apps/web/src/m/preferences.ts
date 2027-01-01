import {
  createDefaultScorePrefs,
  getMDefaultInstrumentKey,
  isMInstrumentKey,
  M_FONT_SIZE_RANGE,
  M_HEADER_GAP_PERCENT_RANGE,
  M_INSTRUMENTS,
  M_LINE_GAP_PERCENT_RANGE,
  M_LYRIC_OFFSET_PERCENT_RANGE,
  M_LYRIC_ROW_GAP_PERCENT_RANGE,
  M_LYRICS_FONT_SIZE_PERCENT_RANGE,
  M_MEASURE_PADDING_PX_RANGE,
  M_MEASURES_PER_LINE_MAX,
  M_NOTE_SPACING_PERCENT_RANGE,
  M_PAGE_MARGIN_RANGE,
  M_PREFS_STORAGE_KEY,
  M_REPEAT_PADDING_PERCENT_RANGE,
  M_TIMBRES,
} from './config';
import type {
  MInstrumentCalibration,
  MInstrumentId,
  MInstrumentKey,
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

function integerInRange(value: unknown, range: { readonly min: number; readonly max: number }, fallback: number): number {
  return Math.round(clampNumber(value, range.min, range.max, fallback));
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
    instrumentKey: getMDefaultInstrumentKey('xiao8'),
    instrumentCalibration: null,
    darkMode: false,
    wakeLock: true,
    countIn: true,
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
    lineGapPercent: integerInRange(value.lineGapPercent, M_LINE_GAP_PERCENT_RANGE, fallback.lineGapPercent),
    pageMargin: integerInRange(value.pageMargin, M_PAGE_MARGIN_RANGE, fallback.pageMargin),
    fillLines: booleanOr(value.fillLines, fallback.fillLines),
    measuresPerLine: integerInRange(
      value.measuresPerLine,
      { min: 0, max: M_MEASURES_PER_LINE_MAX },
      fallback.measuresPerLine,
    ),
    noteSpacingPercent: integerInRange(value.noteSpacingPercent, M_NOTE_SPACING_PERCENT_RANGE, fallback.noteSpacingPercent),
    measurePaddingPx: integerInRange(value.measurePaddingPx, M_MEASURE_PADDING_PX_RANGE, fallback.measurePaddingPx),
    lyricsFontSizePercent: integerInRange(
      value.lyricsFontSizePercent,
      M_LYRICS_FONT_SIZE_PERCENT_RANGE,
      fallback.lyricsFontSizePercent,
    ),
    lyricOffsetPercent: integerInRange(value.lyricOffsetPercent, M_LYRIC_OFFSET_PERCENT_RANGE, fallback.lyricOffsetPercent),
    lyricRowGapPercent: integerInRange(value.lyricRowGapPercent, M_LYRIC_ROW_GAP_PERCENT_RANGE, fallback.lyricRowGapPercent),
    headerMode: value.headerMode === 'full' || value.headerMode === 'compact' || value.headerMode === 'minimal'
      ? value.headerMode
      : fallback.headerMode,
    headerGapPercent: integerInRange(value.headerGapPercent, M_HEADER_GAP_PERCENT_RANGE, fallback.headerGapPercent),
    repeatPaddingPercent: integerInRange(value.repeatPaddingPercent, M_REPEAT_PADDING_PERCENT_RANGE, fallback.repeatPaddingPercent),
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

function normalizeCalibration(
  value: unknown,
  instrumentId: MInstrumentId,
  key: MInstrumentKey,
): MInstrumentCalibration | null {
  if (!isRecord(value) || value.instrumentId !== instrumentId || value.key !== key) return null;
  const steps = Array.isArray(value.steps)
    ? value.steps.flatMap(rawStep => {
      if (!isRecord(rawStep) || (rawStep.degree !== '1' && rawStep.degree !== '3' && rawStep.degree !== '5')) return [];
      if (typeof rawStep.pitchLabel !== 'string') return [];
      return [{
        degree: rawStep.degree,
        pitchLabel: rawStep.pitchLabel.slice(0, 12),
        deviationCents: Math.round(clampNumber(rawStep.deviationCents, -100, 100, 0)),
        spreadCents: Math.round(clampNumber(rawStep.spreadCents, 0, 100, 0)),
      } as const];
    }).slice(0, 3)
    : [];
  if (steps.length !== 3) return null;
  return {
    instrumentId,
    key,
    offsetCents: Math.round(clampNumber(value.offsetCents, -100, 100, 0)),
    stabilityCents: Math.round(clampNumber(value.stabilityCents, 0, 100, 0)),
    consistencyCents: Math.round(clampNumber(value.consistencyCents, 0, 100, 0)),
    calibratedAt: Math.round(clampNumber(value.calibratedAt, 0, Number.MAX_SAFE_INTEGER, 0)),
    steps,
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
  const instrumentKey = isMInstrumentKey(value.instrumentKey)
    ? value.instrumentKey
    : getMDefaultInstrumentKey(instrumentId);
  const instrumentCalibration = normalizeCalibration(value.instrumentCalibration, instrumentId, instrumentKey);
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
    instrumentKey,
    instrumentCalibration,
    darkMode: booleanOr(value.darkMode, defaults.darkMode),
    wakeLock: booleanOr(value.wakeLock, defaults.wakeLock),
    countIn: booleanOr(value.countIn, defaults.countIn),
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
  const normalized = normalizeScorePrefs(merged, fallback);
  const loopStart = Math.min(normalized.loopStart, lastMeasureIndex);
  const loopEnd = Math.min(Math.max(normalized.loopEnd, loopStart), lastMeasureIndex);
  return {
    ...normalized,
    loopStart,
    loopEnd,
  };
}

export function findNextSpeed(current: number, speeds: readonly number[]): number {
  const currentIndex = speeds.findIndex(speed => Math.abs(speed - current) < 0.001);
  return speeds[(currentIndex + 1) % speeds.length] ?? speeds[0];
}
