import { useEffect } from 'react';

/** 看谱页面挂载且偏好开启时尽量保持屏幕常亮，不支持或被拒绝时静默跳过。 */
export function useScreenWakeLock(enabled: boolean): void {
  useEffect(() => {
    if (!enabled || typeof navigator === 'undefined' || !('wakeLock' in navigator)) return undefined;
    let cancelled = false;
    let sentinel: WakeLockSentinel | null = null;
    const acquire = async () => {
      if (cancelled || document.visibilityState !== 'visible') return;
      try {
        const next = await navigator.wakeLock.request('screen');
        if (cancelled) {
          await next.release().catch(() => undefined);
          return;
        }
        sentinel = next;
      } catch {
        // 电量低、权限策略或不安全上下文会拒绝请求，不影响看谱。
      }
    };
    const handleVisibility = () => {
      if (document.visibilityState === 'visible') void acquire();
    };
    void acquire();
    document.addEventListener('visibilitychange', handleVisibility);
    return () => {
      cancelled = true;
      document.removeEventListener('visibilitychange', handleVisibility);
      if (sentinel) void sentinel.release().catch(() => undefined);
    };
  }, [enabled]);
}
