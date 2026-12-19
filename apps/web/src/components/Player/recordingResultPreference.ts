import { loadRecordingResultDefaults } from './recordingResultDefaults';

export const RESULT_STYLE_OPTIONS = [
  { id: 'xiao', label: '箫' },
  { id: 'harmonica', label: '口琴' },
  { id: 'xiao-postcard', label: '箫 + 明信片' },
  { id: 'harmonica-postcard', label: '口琴 + 明信片' },
] as const;

export type ResultInstrument = 'xiao' | 'harmonica';
export type ResultFormat = 'poster' | 'postcard';
export const RESULT_INSTRUMENT_OPTIONS = [
  { id: 'xiao', label: '箫' },
  { id: 'harmonica', label: '口琴' },
] as const satisfies ReadonlyArray<{ readonly id: ResultInstrument; readonly label: string }>;
export const RESULT_FORMAT_OPTIONS = [
  { id: 'poster', label: '单图' },
  { id: 'postcard', label: '明信片' },
] as const satisfies ReadonlyArray<{ readonly id: ResultFormat; readonly label: string }>;
export const POSTCARD_DOWNLOAD_HINT = '下载后为左右布局，左侧是成绩，右侧是简谱';
export const POSTCARD_SECTION_UNAVAILABLE = '这个小节无法排入明信片，请换一个起始小节。';
export const POSTCARD_UNAVAILABLE = '这首曲谱无法排入明信片，请切换为单图。';

export type ResultStyle = (typeof RESULT_STYLE_OPTIONS)[number]['id'];

export type ResultHiddenPart = 'total' | 'grade' | 'chart' | 'breakdown';

export interface ResultHiddenParts {
  readonly total: boolean;
  readonly grade: boolean;
  readonly chart: boolean;
  readonly breakdown: boolean;
}

export const DEFAULT_RESULT_HIDDEN_PARTS: ResultHiddenParts = {
  total: false,
  grade: false,
  chart: false,
  breakdown: false,
};

const HIDDEN_PARTS_KEY = 'hh-jianpu-result-hidden-parts';

function normalizeHiddenParts(value: unknown): ResultHiddenParts {
  if (typeof value !== 'object' || value === null) return DEFAULT_RESULT_HIDDEN_PARTS;
  const values = value as Partial<Record<ResultHiddenPart, unknown>>;
  return {
    total: values.total === true,
    grade: values.grade === true,
    chart: values.chart === true,
    breakdown: values.breakdown === true,
  };
}

export function loadResultHiddenParts(): ResultHiddenParts {
  try {
    return normalizeHiddenParts(JSON.parse(localStorage.getItem(HIDDEN_PARTS_KEY) ?? 'null'));
  } catch {
    return DEFAULT_RESULT_HIDDEN_PARTS;
  }
}

export function saveResultHiddenParts(hidden: ResultHiddenParts): void {
  try {
    localStorage.setItem(HIDDEN_PARTS_KEY, JSON.stringify(normalizeHiddenParts(hidden)));
  } catch { /* 存储不可用时本次会话仍可切换。 */ }
}

export function getResultInstrument(style: ResultStyle): ResultInstrument {
  return style === 'harmonica' || style === 'harmonica-postcard' ? 'harmonica' : 'xiao';
}

export function isPostcardResultStyle(style: ResultStyle): boolean {
  return style === 'xiao-postcard' || style === 'harmonica-postcard';
}

export function createResultStyle(instrument: ResultInstrument, format: ResultFormat): ResultStyle {
  return format === 'postcard' ? `${instrument}-postcard` : instrument;
}

const PREFERENCE_KEY = 'hh-jianpu-result-instrument';

export function isResultStyle(value: unknown): value is ResultStyle {
  return RESULT_STYLE_OPTIONS.some(option => option.id === value);
}

export function loadResultStyle(defaultInstrument = loadRecordingResultDefaults().instrument): ResultStyle {
  try {
    const saved = localStorage.getItem(PREFERENCE_KEY);
    if (isResultStyle(saved)) return saved;
  } catch { /* 存储不可用时使用默认明信片。 */ }
  return createResultStyle(defaultInstrument, 'postcard');
}

export function saveResultStyle(style: ResultStyle): void {
  try {
    localStorage.setItem(PREFERENCE_KEY, style);
  } catch { /* 本次会话内仍可切换版式。 */ }
}
