import { DEFAULT_INSTRUMENT_ID, AVAILABLE_INSTRUMENTS } from './timbres';

const PREFERENCE_KEY = 'hh-jianpu-instrument';

/** 音色属于用户偏好，与曲谱源码和恢复草稿分别持久化。 */
export function loadInstrumentPreference(): string {
  try {
    const saved = localStorage.getItem(PREFERENCE_KEY);
    return AVAILABLE_INSTRUMENTS.find(instrument => instrument.id === saved)?.id ?? DEFAULT_INSTRUMENT_ID;
  } catch {
    return DEFAULT_INSTRUMENT_ID;
  }
}

export function saveInstrumentPreference(id: string): void {
  try { localStorage.setItem(PREFERENCE_KEY, id); } catch { /* 存储不可用时仍允许本次切换。 */ }
}
