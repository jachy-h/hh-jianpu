import type { KeyName, Score } from '@hh-jianpu/core';

const SKIP_STORAGE_KEY = 'hh-jianpu-recording-key-prompt-skip';
const INSTRUMENT_KEY_STORAGE_KEY = 'hh-jianpu-recording-instrument-key';

/** 弹窗里可供选择的调号；与解析器支持的范围保持一致。 */
export const KEY_OPTIONS: readonly KeyName[] = [
  'C', 'C#', 'Db', 'D', 'D#', 'Eb', 'E', 'F', 'F#', 'Gb', 'G', 'G#', 'Ab', 'A', 'A#', 'Bb', 'B',
];

export interface KeyPromptSkipEntry {
  /** 用户勾选“今天不再提示”的本地日期，格式 YYYY-MM-DD。 */
  readonly date: string;
  /** 当天确认过的乐器调号，跳过弹窗时据此自动改调。 */
  readonly instrumentKey: KeyName;
  /** 确认时曲谱的调号；曲谱改调后需要重新确认。 */
  readonly scoreKey: KeyName;
}

type KeyPromptSkipStore = Record<string, KeyPromptSkipEntry>;

function isKeyName(value: unknown): value is KeyName {
  return typeof value === 'string' && KEY_OPTIONS.includes(value as KeyName);
}

function readSkipStore(): KeyPromptSkipStore {
  if (typeof localStorage === 'undefined') return {};
  try {
    const raw = localStorage.getItem(SKIP_STORAGE_KEY);
    if (!raw) return {};
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) return {};
    const store: KeyPromptSkipStore = {};
    for (const [scoreId, entry] of Object.entries(parsed as Record<string, unknown>)) {
      if (typeof entry !== 'object' || entry === null) continue;
      const record = entry as { date?: unknown; instrumentKey?: unknown; scoreKey?: unknown };
      if (typeof record.date !== 'string' || !isKeyName(record.instrumentKey) || !isKeyName(record.scoreKey)) continue;
      store[scoreId] = { date: record.date, instrumentKey: record.instrumentKey, scoreKey: record.scoreKey };
    }
    return store;
  } catch {
    return {};
  }
}

function writeSkipStore(store: KeyPromptSkipStore): void {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(SKIP_STORAGE_KEY, JSON.stringify(store));
  } catch {
    // 记忆失败只影响下一次是否弹窗，不影响录音。
  }
}

/** 本地时区的日期键，跨过零点后自动重新提示。 */
export function localDateKey(now: Date = new Date()): string {
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/** 读取某首曲谱今天的“不再提示”记录；过期记录不返回。 */
export function readTodayKeyPromptSkip(
  scoreId: string | null,
  now: Date = new Date(),
): KeyPromptSkipEntry | null {
  if (!scoreId) return null;
  const entry = readSkipStore()[scoreId];
  return entry && entry.date === localDateKey(now) ? entry : null;
}

/** 记住某首曲谱今天不再提示，并顺手清理过期记录。 */
export function rememberKeyPromptSkip(
  scoreId: string | null,
  instrumentKey: KeyName,
  scoreKey: KeyName,
  now: Date = new Date(),
): void {
  if (!scoreId) return;
  const today = localDateKey(now);
  const store = readSkipStore();
  const next: KeyPromptSkipStore = {};
  for (const [id, entry] of Object.entries(store)) {
    if (entry.date === today) next[id] = entry;
  }
  next[scoreId] = { date: today, instrumentKey, scoreKey };
  writeSkipStore(next);
}

/** 取消“今天不再提示”时清除该曲谱的记录。 */
export function forgetKeyPromptSkip(scoreId: string | null): void {
  if (!scoreId) return;
  const store = readSkipStore();
  if (!(scoreId in store)) return;
  delete store[scoreId];
  writeSkipStore(store);
}

/** 最近一次确认过的乐器调号，作为下次弹窗的默认值。 */
export function readLastInstrumentKey(): KeyName | null {
  if (typeof localStorage === 'undefined') return null;
  try {
    const value = localStorage.getItem(INSTRUMENT_KEY_STORAGE_KEY);
    return isKeyName(value) ? value : null;
  } catch {
    return null;
  }
}

export function rememberInstrumentKey(key: KeyName): void {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(INSTRUMENT_KEY_STORAGE_KEY, key);
  } catch {
    // 偏好写入失败时沿用曲谱调号即可。
  }
}

/**
 * 读取当前应使用的乐器调号：优先当天匹配的跳过记录，其次最近确认的调号，
 * 没有偏好时回退到当前曲谱调号或 C。
 */
export function readEffectiveInstrumentKey(
  scoreKey: KeyName | undefined,
  scoreId: string | null,
  now: Date = new Date(),
): KeyName {
  const skip = readTodayKeyPromptSkip(scoreId, now);
  if (skip && scoreKey && skip.scoreKey === scoreKey) return skip.instrumentKey;
  return readLastInstrumentKey() ?? scoreKey ?? 'C';
}

/**
 * 保存一次乐器调号选择：记住最近调号，并按“本曲谱今天不再提示”的勾选状态
 * 写入或清除当天跳过记录。
 */
export function saveInstrumentKeyChoice(
  scoreId: string | null,
  scoreKey: KeyName,
  instrumentKey: KeyName,
  dontRemindToday: boolean,
  now: Date = new Date(),
): void {
  rememberInstrumentKey(instrumentKey);
  if (!scoreId) return;
  if (dontRemindToday) rememberKeyPromptSkip(scoreId, instrumentKey, scoreKey, now);
  else forgetKeyPromptSkip(scoreId);
}

/** 调号名称不同时需要按乐器调号临时录音。 */
export function needsKeyChange(from: KeyName, to: KeyName): boolean {
  return from !== to;
}

/**
 * 克隆曲谱并替换元信息里的调号，只用于本次录音的播放和评分。
 * 不修改源码、标题或曲谱库，录音结束后调用方直接丢弃即可。
 */
export function withScoreKey(score: Score, key: KeyName | undefined): Score {
  if (!key || score.metadata.key === key) return score;
  return {
    ...score,
    metadata: {
      ...score.metadata,
      key,
    },
  };
}
