import { createContext, useContext, useEffect, useState } from 'react';

/**
 * 与 `apps/web/labs/beat-visualizer-3d/lab.css` 中的旋转媒体查询保持一致。
 * 命中时，独立页会把整个舞台旋转 90° 来强制横屏展示。
 */
export const FORCED_LANDSCAPE_QUERY =
  '(orientation: portrait) and (max-width: 1024px) and (pointer: coarse)';

/** 当前三维舞台是否处于 CSS 强制横屏状态。 */
export const ForcedLandscapeContext = createContext(false);

export const useForcedLandscape = (): boolean => useContext(ForcedLandscapeContext);

/**
 * 订阅强制横屏媒体查询。
 *
 * 只在独立页使用；主应用的二维页面不会经过这个 Provider，
 * 因此仍然保持原来的移动端底部面板行为。
 */
export function useForcedLandscapeMedia(): boolean {
  const [matches, setMatches] = useState(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false;
    return window.matchMedia(FORCED_LANDSCAPE_QUERY).matches;
  });

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const media = window.matchMedia(FORCED_LANDSCAPE_QUERY);
    const update = (): void => setMatches(media.matches);
    update();
    // 旧 WebView 只提供已废弃的 addListener；两者都检测后再订阅。
    if (typeof media.addEventListener === 'function') {
      media.addEventListener('change', update);
      return () => media.removeEventListener('change', update);
    }
    media.addListener(update);
    return () => media.removeListener(update);
  }, []);

  return matches;
}
