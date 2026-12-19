import { useCallback, useEffect, useRef, useState } from 'react';
import { communityConfigured } from '../services/communityScores';
import {
  createCommunityPracticeCalendarLoader,
  type CommunityPracticeCalendarDayRow,
  type CommunityPracticeCalendarRequestManager,
} from '../services/communityPracticeCalendar';
import { toPracticeDateKey } from '../services/practiceDate';

export type CommunityPracticeCalendarStatus = 'loading' | 'ready' | 'error' | 'unavailable';

export interface UseCommunityPracticeCalendarResult {
  readonly status: CommunityPracticeCalendarStatus;
  readonly rows: readonly CommunityPracticeCalendarDayRow[];
  readonly today: Date;
  readonly retry: () => void;
}

/**
 * 读取当前可见社区练习记录的公开按日汇总。
 *
 * 只在组件挂载（社区面板可见）期间请求；跨本地日、刷新标记变化或手动重试时
 * 重新读取，并丢弃过期响应。未配置社区服务时不发出请求。
 */
export function useCommunityPracticeCalendar(refreshKey = 0): UseCommunityPracticeCalendarResult {
  const [today, setToday] = useState(() => new Date());
  const [status, setStatus] = useState<CommunityPracticeCalendarStatus>(() => (
    communityConfigured ? 'loading' : 'unavailable'
  ));
  const [rows, setRows] = useState<readonly CommunityPracticeCalendarDayRow[]>([]);
  const [attempt, setAttempt] = useState(0);
  const loaderRef = useRef<CommunityPracticeCalendarRequestManager | null>(null);
  if (!loaderRef.current) loaderRef.current = createCommunityPracticeCalendarLoader();

  const todayKey = toPracticeDateKey(today);

  // 跨本地日自动刷新；页面从后台恢复时也检查是否已跨日。
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const schedule = () => {
      const current = new Date();
      const next = new Date(
        current.getFullYear(), current.getMonth(), current.getDate() + 1,
        0, 0, 0, 50,
      );
      const delay = Math.max(1000, next.getTime() - current.getTime());
      timer = setTimeout(() => {
        setToday(new Date());
        schedule();
      }, delay);
    };
    schedule();

    const handleVisibility = () => {
      if (typeof document === 'undefined' || document.visibilityState !== 'visible') return;
      const next = new Date();
      setToday(previous => (toPracticeDateKey(previous) === toPracticeDateKey(next) ? previous : next));
    };
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', handleVisibility);
    }
    return () => {
      if (timer !== undefined) clearTimeout(timer);
      if (typeof document !== 'undefined') {
        document.removeEventListener('visibilitychange', handleVisibility);
      }
    };
  }, []);

  useEffect(() => {
    const loader = loaderRef.current;
    if (!loader) return;
    if (!communityConfigured) {
      loader.cancel();
      setStatus('unavailable');
      setRows([]);
      return;
    }
    setStatus('loading');
    setRows([]);
    loader.load({
      onSuccess: (nextRows) => {
        setRows(nextRows);
        setStatus('ready');
      },
      onError: () => {
        setStatus('error');
      },
    });
    return () => {
      loader.cancel();
    };
  }, [attempt, refreshKey, todayKey]);

  const retry = useCallback(() => {
    setAttempt(previous => previous + 1);
  }, []);

  return { status, rows, today, retry };
}
