import type { DifficultyInstrument } from '@hh-jianpu/core';

/** 用户常用练习乐器：与难度画像共用同一套乐器 ID。默认洞箫。 */
export const DEFAULT_PRACTICE_INSTRUMENT: DifficultyInstrument = 'xiao';

export const PRACTICE_INSTRUMENT_STORAGE_KEY = 'hh-jianpu:practice-instrument';
export const PRACTICE_INSTRUMENT_CHANGE_EVENT = 'hh-jianpu:practice-instrument-change';

const VALID_INSTRUMENTS: readonly DifficultyInstrument[] = ['xiao', 'harmonica'];

export function isPracticeInstrument(value: unknown): value is DifficultyInstrument {
  return typeof value === 'string' && VALID_INSTRUMENTS.includes(value as DifficultyInstrument);
}

/** 读取常用乐器；本机存储缺失或不可用时退回洞箫。 */
export function loadPracticeInstrument(): DifficultyInstrument {
  try {
    const saved = localStorage.getItem(PRACTICE_INSTRUMENT_STORAGE_KEY);
    return isPracticeInstrument(saved) ? saved : DEFAULT_PRACTICE_INSTRUMENT;
  } catch {
    return DEFAULT_PRACTICE_INSTRUMENT;
  }
}

/** 保存常用乐器并通知当前页面的列表重新计算难度星。 */
export function savePracticeInstrument(instrument: DifficultyInstrument): void {
  try {
    localStorage.setItem(PRACTICE_INSTRUMENT_STORAGE_KEY, instrument);
  } catch {
    // 私有模式或存储不可用时仍允许本次会话切换。
  }
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new Event(PRACTICE_INSTRUMENT_CHANGE_EVENT));
  }
}
