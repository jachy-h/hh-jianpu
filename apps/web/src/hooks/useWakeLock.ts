import { useEffect } from 'react';

interface WakeLockSentinelLike {
  release: () => Promise<void>;
}

interface WakeLockNavigator {
  wakeLock?: {
    request: (type: 'screen') => Promise<WakeLockSentinelLike>;
  };
}

/**
 * 播放时保持屏幕常亮。浏览器不支持或权限被拒绝时静默降级。
 * 页面重新可见时会重新申请，避免切回前台后锁已释放。
 */
export function useWakeLock(active: boolean): void {
  useEffect(() => {
    if (!active || typeof navigator === 'undefined' || typeof document === 'undefined') return;
    const wakeLock = (navigator as Navigator & WakeLockNavigator).wakeLock;
    if (!wakeLock) return;

    let sentinel: WakeLockSentinelLike | null = null;
    let disposed = false;

    const request = async () => {
      if (disposed || document.visibilityState !== 'visible' || sentinel) return;
      try {
        const next = await wakeLock.request('screen');
        if (disposed) {
          void next.release().catch(() => undefined);
          return;
        }
        sentinel = next;
      } catch {
        // 不支持、非安全上下文或系统省电模式都会拒绝，保持正常播放即可。
      }
    };

    const handleVisibility = () => {
      if (document.visibilityState === 'hidden') {
        // 浏览器进入后台时会自动释放屏幕锁，回到前台需要重新申请。
        sentinel = null;
        return;
      }
      void request();
    };

    void request();
    document.addEventListener('visibilitychange', handleVisibility);

    return () => {
      disposed = true;
      document.removeEventListener('visibilitychange', handleVisibility);
      if (sentinel) {
        void sentinel.release().catch(() => undefined);
        sentinel = null;
      }
    };
  }, [active]);
}
