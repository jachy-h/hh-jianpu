export type FollowMode = 'smooth' | 'line' | 'manual';

const FOLLOW_MODE_KEY = 'hh-jianpu:follow-mode';

const FOLLOW_MODES: readonly FollowMode[] = ['smooth', 'line', 'manual'];

export function loadFollowMode(): FollowMode {
  try {
    const value = localStorage.getItem(FOLLOW_MODE_KEY);
    return FOLLOW_MODES.includes(value as FollowMode) ? value as FollowMode : 'smooth';
  } catch {
    return 'smooth';
  }
}

export function saveFollowMode(mode: FollowMode): void {
  try {
    localStorage.setItem(FOLLOW_MODE_KEY, mode);
  } catch {
    // 偏好不可写时只保留本次会话内的状态。
  }
}

export type SheetMode = 'jianpu' | 'staff' | 'both';

const SHEET_MODE_KEY = 'hh-jianpu:sheet-mode';

export function loadSheetMode(): SheetMode {
  try {
    const value = localStorage.getItem(SHEET_MODE_KEY);
    return value === 'staff' || value === 'both' ? value : 'jianpu';
  } catch {
    return 'jianpu';
  }
}

export function saveSheetMode(mode: SheetMode): void {
  try {
    localStorage.setItem(SHEET_MODE_KEY, mode);
  } catch {
    // 偏好不可写时只保留本次会话内的状态。
  }
}

const SCORE_FONT_SIZE_KEY = 'hh-jianpu:score-font-size';
export const SCORE_FONT_RANGE = { min: 16, max: 40 };

export function loadScoreFontSize(): number | null {
  try {
    const size = Number(localStorage.getItem(SCORE_FONT_SIZE_KEY));
    return Number.isInteger(size) && size >= SCORE_FONT_RANGE.min && size <= SCORE_FONT_RANGE.max ? size : null;
  } catch {
    return null;
  }
}

export function saveScoreFontSize(size: number): void {
  try {
    localStorage.setItem(SCORE_FONT_SIZE_KEY, String(size));
  } catch {
    // 不可持久化时仍保留当前页面选择。
  }
}

export interface TimeScoreAnnotations {
  readonly solfege: boolean;
  readonly rhythm: boolean;
}

const TIME_SCORE_ANNOTATIONS_KEY = 'hh-jianpu:time-score-annotations';

export function loadTimeScoreAnnotations(): TimeScoreAnnotations {
  try {
    const value = localStorage.getItem(TIME_SCORE_ANNOTATIONS_KEY);
    return { solfege: value === 'solfege' || value === 'both', rhythm: value === 'rhythm' || value === 'both' };
  } catch {
    return { solfege: false, rhythm: false };
  }
}

export function saveTimeScoreAnnotations({ solfege, rhythm }: TimeScoreAnnotations): void {
  try {
    const value = solfege && rhythm ? 'both' : solfege ? 'solfege' : rhythm ? 'rhythm' : 'none';
    localStorage.setItem(TIME_SCORE_ANNOTATIONS_KEY, value);
  } catch {
    // 不可持久化时仍保留当前页面选择。
  }
}
