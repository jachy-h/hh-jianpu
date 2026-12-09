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

/** 调号名称不同即生成练习版；只改调号，音符保持不变。 */
export function needsKeyChange(from: KeyName, to: KeyName): boolean {
  return from !== to;
}

/** 生成“原曲名-X调练习版”标题，避免同名曲谱反复改调后标题越叠越长。 */
export function buildPracticeTitle(baseTitle: string, instrumentKey: KeyName): string {
  const cleaned = baseTitle.trim() || '未命名曲谱';
  const stripped = cleaned.replace(/[-－]\s*[A-G](?:#|b)?调练习版$/, '').trim();
  return `${stripped || cleaned}-${instrumentKey}调练习版`;
}

/** 同步替换源码元信息里的标题，不依赖标题一定存在于开头。 */
export function replaceSourceTitle(source: string, title: string): string {
  const titleHeader = /^(\s*(?:标题|title)\s*[:：]).*$/mi;
  if (titleHeader.test(source)) {
    return source.replace(titleHeader, (_match, prefix: string) => `${prefix}${title}`);
  }
  return source.startsWith('---')
    ? source.replace(/^---\s*\n/, separator => `${separator}标题：${title}\n`)
    : `标题：${title}\n${source}`;
}

/** 只替换源码里的调号行，其余文本（包括音符和格式）原样保留。 */
export function replaceSourceKey(source: string, key: KeyName): string {
  const keyHeader = /^(\s*(?:调号|key)\s*[:：]\s*).*$/mi;
  if (keyHeader.test(source)) {
    return source.replace(keyHeader, (_match, prefix: string) => `${prefix}${key}`);
  }
  return source.startsWith('---')
    ? source.replace(/^---\s*\n/, separator => `${separator}调号：${key}\n`)
    : `调号：${key}\n${source}`;
}

export interface PracticeVersion {
  readonly source: string;
  readonly title: string;
}

/**
 * 按乐器调号生成练习版源码：只替换源码里的调号和标题，音符不作移调。
 * 调号一致时返回 null，调用方直接录音即可。
 */
export function createPracticeVersion(
  score: Score,
  source: string,
  instrumentKey: KeyName,
): PracticeVersion | null {
  if (score.metadata.key === instrumentKey) return null;

  const title = buildPracticeTitle(score.metadata.title ?? '', instrumentKey);
  return {
    source: replaceSourceTitle(replaceSourceKey(source, instrumentKey), title),
    title,
  };
}
