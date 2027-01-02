import { useCallback, useEffect, useRef, useState } from 'react';

/**
 * 注册 /m/ 作用域的 Service Worker，探测等待中的新版本并提供手动切换。
 *
 * 开发环境不注册；更新时先通知 waiting worker skipWaiting，等 controllerchange 后再刷新，
 * 避免新旧分块混用。
 */
export function useMServiceWorker(): {
  readonly updateReady: boolean;
  readonly applyUpdate: () => void;
} {
  const [updateReady, setUpdateReady] = useState(false);
  const waitingRef = useRef<ServiceWorker | null>(null);
  const reloadingRef = useRef(false);

  useEffect(() => {
    if (!import.meta.env.PROD || typeof navigator === 'undefined' || !('serviceWorker' in navigator)) {
      return undefined;
    }
    const container = navigator.serviceWorker;
    let disposed = false;
    let registration: ServiceWorkerRegistration | null = null;

    const markWaiting = (worker: ServiceWorker | null) => {
      if (disposed || !worker || !container.controller) return;
      waitingRef.current = worker;
      setUpdateReady(true);
    };

    const handleControllerChange = () => {
      if (!reloadingRef.current) return;
      reloadingRef.current = false;
      window.location.reload();
    };

    const watchInstalling = (next: ServiceWorker | null) => {
      if (!next) return;
      next.addEventListener('statechange', () => {
        if (next.state === 'installed') markWaiting(next);
      });
      if (next.state === 'installed') markWaiting(next);
    };

    const handleVisibility = () => {
      if (document.visibilityState === 'visible') void registration?.update().catch(() => undefined);
    };

    container.addEventListener('controllerchange', handleControllerChange);
    document.addEventListener('visibilitychange', handleVisibility);

    void container
      .register('/m/sw.js', { scope: '/m/' })
      .then(registered => {
        if (disposed) return;
        registration = registered;
        markWaiting(registered.waiting);
        watchInstalling(registered.installing);
        registered.addEventListener('updatefound', () => watchInstalling(registered.installing));
      })
      .catch(() => {
        // 注册失败不影响站点正常使用。
      });

    return () => {
      disposed = true;
      container.removeEventListener('controllerchange', handleControllerChange);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, []);

  const applyUpdate = useCallback(() => {
    const waiting = waitingRef.current;
    if (!waiting) {
      window.location.reload();
      return;
    }
    reloadingRef.current = true;
    waiting.postMessage({ type: 'SKIP_WAITING' });
  }, []);

  return { updateReady, applyUpdate };
}
