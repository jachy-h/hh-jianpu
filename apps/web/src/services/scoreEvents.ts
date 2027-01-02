/**
 * 本机曲谱库变更信号。
 *
 * 我的谱子的本地写入、目录扫描和云端下发都会更新 localStorage，
 * 通过轻量窗口事件通知云同步调度与界面刷新，避免同步服务之间循环依赖。
 */
const LOCAL_SCORES_CHANGED_EVENT = 'hh:local-scores-changed';

let sequence = 0;

export function notifyLocalScoresChanged(): void {
  sequence += 1;
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent(LOCAL_SCORES_CHANGED_EVENT, { detail: sequence }));
}

export function subscribeLocalScoresChanged(listener: () => void): () => void {
  if (typeof window === 'undefined') return () => undefined;
  const handle = () => listener();
  window.addEventListener(LOCAL_SCORES_CHANGED_EVENT, handle);
  return () => window.removeEventListener(LOCAL_SCORES_CHANGED_EVENT, handle);
}
