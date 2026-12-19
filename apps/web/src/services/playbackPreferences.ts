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
