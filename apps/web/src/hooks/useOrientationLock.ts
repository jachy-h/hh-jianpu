import { useEffect, useRef, useState } from 'react';

interface LockableOrientation {
  lock?: (orientation: 'landscape' | 'portrait') => Promise<void>;
  unlock?: () => void;
}

/**
 * 尽力尝试锁定横屏。多数浏览器要求全屏或直接不支持；
 * 失败时只提示用户手动旋转，不阻塞演奏。
 */
export function useOrientationLock() {
  const [message, setMessage] = useState<string | null>(null);
  const lockedRef = useRef(false);
  const orientation = typeof screen !== 'undefined'
    ? (screen.orientation as ScreenOrientation & LockableOrientation | undefined)
    : undefined;
  const supported = Boolean(orientation && typeof orientation.lock === 'function');

  useEffect(() => () => {
    if (!lockedRef.current) return;
    try {
      orientation?.unlock?.();
    } catch {
      // 浏览器可能已自动解锁。
    }
  }, [orientation]);

  const lockLandscape = async () => {
    if (!orientation?.lock) {
      setMessage('当前浏览器不支持锁定横屏，请手动旋转设备。');
      return;
    }
    try {
      await orientation.lock('landscape');
      lockedRef.current = true;
      setMessage('已请求锁定横屏；若未生效，请手动旋转设备。');
    } catch {
      setMessage('当前浏览器不允许锁定横屏，请手动旋转设备。');
    }
  };

  return { supported, message, lockLandscape };
}
