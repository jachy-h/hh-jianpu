import { useCallback, useEffect, useRef, useState } from 'react';
import { countBeats } from './practice';
import type { PracticeStorageStatus } from './practice';
import { loadStoredTotalBeats, saveStoredTotalBeats } from './minitool';

/** 播放中最多每 5 秒落一次本地存档，避免频繁写容器存储。 */
const PERSIST_INTERVAL_MS = 5000;

export interface PracticeBeatsState {
  /** 历史累计拍数（含本次打开页面后的新增）。 */
  readonly totalBeats: number;
  /** 本次打开页面后累计的拍数。 */
  readonly sessionBeats: number;
  readonly storageStatus: PracticeStorageStatus;
  /** 供定时器 / 事件回调读取最新计数，不触发重渲染。 */
  readonly getStats: () => { readonly total: number; readonly session: number };
  /** 立即写入本地累计（暂停、切后台、关闭页面时调用）。 */
  readonly flush: () => void;
  /** 结束本次练习：单次拍数归零，累计拍数保持不变。 */
  readonly resetSession: () => void;
}

/**
 * 从连续的拍位置累计练习拍数。
 *
 * 整拍游标只在拍位置前进时累加；换拍号或停止导致位置回退时只重置游标，
 * 已完成的拍不会丢失，也不会重复计数。
 */
export function usePracticeBeats(positionBeats: number): PracticeBeatsState {
  const [totalBeats, setTotalBeats] = useState(0);
  const [sessionBeats, setSessionBeats] = useState(0);
  const [storageStatus, setStorageStatus] = useState<PracticeStorageStatus>('loading');
  const totalRef = useRef(0);
  const sessionRef = useRef(0);
  const cursorRef = useRef(0);
  const loadedRef = useRef(false);
  const writableRef = useRef(true);
  const mountedRef = useRef(true);
  const lastPersistRef = useRef(0);

  useEffect(() => {
    mountedRef.current = true;
    let cancelled = false;
    void loadStoredTotalBeats().then((result) => {
      if (cancelled) return;
      // 读取完成前可能已经练习了几拍，把旧存档叠加到当前计数上。
      if (result.total !== null) {
        totalRef.current += result.total;
        setTotalBeats(totalRef.current);
      }
      loadedRef.current = true;
      // 读取或解析失败时保留旧数据，不用内存里的默认值覆盖。
      writableRef.current = result.status !== 'failed';
      setStorageStatus(result.status);
    });
    return () => {
      cancelled = true;
      mountedRef.current = false;
    };
  }, []);

  const persist = useCallback((force: boolean): void => {
    // 存档尚未读回时不要写入，否则会用本次会话覆盖历史累计。
    if (!loadedRef.current || !writableRef.current) return;
    const now = Date.now();
    if (!force && now - lastPersistRef.current < PERSIST_INTERVAL_MS) return;
    lastPersistRef.current = now;
    void saveStoredTotalBeats(totalRef.current).then((status) => {
      if (mountedRef.current) setStorageStatus(status);
    });
  }, []);

  useEffect(() => {
    const step = countBeats(cursorRef.current, positionBeats);
    if (step.cursor !== cursorRef.current) cursorRef.current = step.cursor;
    if (step.delta <= 0) return;
    sessionRef.current += step.delta;
    totalRef.current += step.delta;
    setSessionBeats(sessionRef.current);
    setTotalBeats(totalRef.current);
  }, [positionBeats]);

  useEffect(() => {
    if (totalBeats > 0) persist(false);
  }, [totalBeats, persist]);

  useEffect(() => {
    const handleVisibility = (): void => {
      if (document.visibilityState === 'hidden') persist(true);
    };
    document.addEventListener('visibilitychange', handleVisibility);
    return () => {
      document.removeEventListener('visibilitychange', handleVisibility);
      persist(true);
    };
  }, [persist]);

  const getStats = useCallback(
    () => ({ total: totalRef.current, session: sessionRef.current }),
    [],
  );

  const flush = useCallback((): void => {
    persist(true);
  }, [persist]);

  const resetSession = useCallback((): void => {
    sessionRef.current = 0;
    setSessionBeats(0);
  }, []);

  return {
    totalBeats,
    sessionBeats,
    storageStatus,
    getStats,
    flush,
    resetSession,
  };
}
