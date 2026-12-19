import type { ResultInstrument } from './recordingResultPreference';

export interface RecordingResultDefaults {
  readonly instrument: ResultInstrument;
  readonly columns: number;
  readonly noteSize: number;
  readonly margin: number;
}

export const RESULT_LAYOUT_LIMITS = {
  columns: { min: 1, max: 6, initial: 4 },
  noteSize: { min: 14, max: 30, initial: 21 },
  margin: { min: 12, max: 80, initial: 40 },
} as const;

export const DEFAULT_RECORDING_RESULT: RecordingResultDefaults = {
  instrument: 'xiao',
  columns: RESULT_LAYOUT_LIMITS.columns.initial,
  noteSize: RESULT_LAYOUT_LIMITS.noteSize.initial,
  margin: RESULT_LAYOUT_LIMITS.margin.initial,
};

const DEFAULTS_KEY = 'hh-jianpu-recording-result-defaults';

function readNumber(value: unknown, field: keyof typeof RESULT_LAYOUT_LIMITS): number {
  const { min, max, initial } = RESULT_LAYOUT_LIMITS[field];
  return typeof value === 'number' && Number.isInteger(value) && value >= min && value <= max ? value : initial;
}

function normalizeDefaults(value: unknown): RecordingResultDefaults {
  if (typeof value !== 'object' || value === null) return DEFAULT_RECORDING_RESULT;
  const values = value as Partial<Record<keyof RecordingResultDefaults, unknown>>;
  return {
    instrument: values.instrument === 'harmonica' ? 'harmonica' : DEFAULT_RECORDING_RESULT.instrument,
    columns: readNumber(values.columns, 'columns'),
    noteSize: readNumber(values.noteSize, 'noteSize'),
    margin: readNumber(values.margin, 'margin'),
  };
}

export function loadRecordingResultDefaults(): RecordingResultDefaults {
  try {
    return normalizeDefaults(JSON.parse(localStorage.getItem(DEFAULTS_KEY) ?? 'null'));
  } catch {
    return DEFAULT_RECORDING_RESULT;
  }
}

export function saveRecordingResultDefaults(defaults: RecordingResultDefaults): boolean {
  try {
    localStorage.setItem(DEFAULTS_KEY, JSON.stringify(normalizeDefaults(defaults)));
    return true;
  } catch {
    return false;
  }
}
