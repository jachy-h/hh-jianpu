export const RESULT_INSTRUMENT_OPTIONS = [
  { id: 'xiao', label: '箫' },
  { id: 'harmonica', label: '口琴' },
] as const;

export type ResultInstrument = (typeof RESULT_INSTRUMENT_OPTIONS)[number]['id'];

const PREFERENCE_KEY = 'hh-jianpu-result-instrument';

export function isResultInstrument(value: unknown): value is ResultInstrument {
  return RESULT_INSTRUMENT_OPTIONS.some(option => option.id === value);
}

export function loadResultInstrument(): ResultInstrument {
  try {
    const saved = localStorage.getItem(PREFERENCE_KEY);
    if (isResultInstrument(saved)) return saved;
  } catch { /* 存储不可用时使用默认海报。 */ }
  return 'xiao';
}

export function saveResultInstrument(instrument: ResultInstrument): void {
  try {
    localStorage.setItem(PREFERENCE_KEY, instrument);
  } catch { /* 本次会话内仍可切换海报。 */ }
}
