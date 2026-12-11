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
