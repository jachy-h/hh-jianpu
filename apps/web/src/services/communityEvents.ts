/**
 * 社区账号与社区数据变更事件。
 *
 * 顶栏账号入口、社区曲谱列表和个人练习面板挂载在不同位置，
 * 通过轻量窗口事件同步登录态、分享曲谱与练习统计变化，避免共享全局状态。
 */
const COMMUNITY_ACCOUNT_CHANGED_EVENT = 'hh:community-account-changed';
const COMMUNITY_SCORES_CHANGED_EVENT = 'hh:community-scores-changed';
const COMMUNITY_PRACTICE_CHANGED_EVENT = 'hh:community-practice-changed';

function emit(name: string): void {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new Event(name));
}

function subscribe(name: string, listener: () => void): () => void {
  if (typeof window === 'undefined') return () => undefined;
  window.addEventListener(name, listener);
  return () => window.removeEventListener(name, listener);
}

export function notifyCommunityAccountChanged(): void {
  emit(COMMUNITY_ACCOUNT_CHANGED_EVENT);
}

export function notifyCommunityScoresChanged(): void {
  emit(COMMUNITY_SCORES_CHANGED_EVENT);
}

export function notifyCommunityPracticeChanged(): void {
  emit(COMMUNITY_PRACTICE_CHANGED_EVENT);
}

export function subscribeCommunityAccountChanged(listener: () => void): () => void {
  return subscribe(COMMUNITY_ACCOUNT_CHANGED_EVENT, listener);
}

export function subscribeCommunityScoresChanged(listener: () => void): () => void {
  return subscribe(COMMUNITY_SCORES_CHANGED_EVENT, listener);
}

export function subscribeCommunityPracticeChanged(listener: () => void): () => void {
  return subscribe(COMMUNITY_PRACTICE_CHANGED_EVENT, listener);
}
