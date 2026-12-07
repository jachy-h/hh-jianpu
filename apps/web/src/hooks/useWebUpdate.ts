import { useCallback, useEffect, useRef, useState } from 'react';
import {
  clearReloadQueryFromAddress,
  fetchLatestVersion,
  isRemoteBuildDifferent,
  readCurrentVersionInfo,
  reloadToLatest,
  type AppVersionInfo,
} from '../services/appUpdate';

const CHECK_INTERVAL_MS = 10 * 60 * 1000;
const MIN_CHECK_GAP_MS = 60 * 1000;

export interface WebUpdateState {
  readonly latest: AppVersionInfo | null;
  readonly isVisible: boolean;
  readonly dismiss: () => void;
  readonly reload: () => void;
}

/**
 * 检查线上是否有新的构建。
 * 页面加载后立即检查，之后定时、回到前台和网络恢复时补查；
 * 桌面端已有 Tauri updater，开发环境不请求。
 */
export function useWebUpdate(): WebUpdateState {
  const [current] = useState<AppVersionInfo | null>(() => readCurrentVersionInfo(document));
  const [latest, setLatest] = useState<AppVersionInfo | null>(null);
  const [dismissedBuildId, setDismissedBuildId] = useState<string | null>(null);
  const lastCheckAt = useRef(0);
  const inFlight = useRef<Promise<void> | null>(null);
  const mounted = useRef(false);

  const supported = import.meta.env.PROD
    && import.meta.env.MODE !== 'desktop'
    && current !== null;

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  const check = useCallback((force: boolean): Promise<void> => {
    if (!supported || !current) return Promise.resolve();
    if (inFlight.current) return inFlight.current;

    const now = Date.now();
    if (!force && now - lastCheckAt.current < MIN_CHECK_GAP_MS) {
      return Promise.resolve();
    }
    lastCheckAt.current = now;

    inFlight.current = (async () => {
      const remote = await fetchLatestVersion();
      if (!remote || !mounted.current) return;
      if (!isRemoteBuildDifferent(remote, current)) {
        clearReloadQueryFromAddress();
        return;
      }
      setLatest((previous) => (previous?.buildId === remote.buildId ? previous : remote));
    })().finally(() => {
      inFlight.current = null;
    });

    return inFlight.current;
  }, [current, supported]);

  useEffect(() => {
    if (!supported) return;
    void check(true);

    const handleVisible = () => {
      if (document.visibilityState === 'visible') void check(false);
    };
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') void check(false);
    }, CHECK_INTERVAL_MS);

    document.addEventListener('visibilitychange', handleVisible);
    window.addEventListener('online', handleVisible);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', handleVisible);
      window.removeEventListener('online', handleVisible);
    };
  }, [check, supported]);

  const dismiss = useCallback(() => {
    setDismissedBuildId(latest?.buildId ?? null);
  }, [latest]);

  const reload = useCallback(() => {
    if (latest) reloadToLatest(latest.buildId);
  }, [latest]);

  return {
    latest,
    isVisible: latest !== null && dismissedBuildId !== latest.buildId,
    dismiss,
    reload,
  };
}
