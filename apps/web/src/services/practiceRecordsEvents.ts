/**
 * 练习记录变更事件。
 *
 * 播放页悬浮练习面板与「我的练习」弹窗通过同一个轻量窗口事件刷新，
 * 不引入全局状态；事件只表示本机练习会话或录音发生变化。
 */
const PRACTICE_RECORDS_CHANGED_EVENT = 'hh:practice-records-changed';

export function notifyPracticeRecordsChanged(): void {
  if (typeof window === 'undefined' || typeof window.dispatchEvent !== 'function') return;
  window.dispatchEvent(new Event(PRACTICE_RECORDS_CHANGED_EVENT));
}

export function subscribePracticeRecordsChanged(listener: () => void): () => void {
  if (typeof window === 'undefined' || typeof window.addEventListener !== 'function') return () => undefined;
  window.addEventListener(PRACTICE_RECORDS_CHANGED_EVENT, listener);
  return () => window.removeEventListener(PRACTICE_RECORDS_CHANGED_EVENT, listener);
}
