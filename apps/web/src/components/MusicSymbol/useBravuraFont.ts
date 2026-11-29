import { useEffect, useSyncExternalStore } from 'react';
import {
  getBravuraFontStatus,
  loadBravuraFont,
  subscribeBravuraFont,
  type BravuraFontStatus,
} from './bravura';

/**
 * 订阅共享的 Bravura 字体状态，并确保字体加载已启动。
 *
 * 多个符号实例共用同一个模块级加载 Promise，不会重复请求字体。
 */
export function useBravuraFontStatus(): BravuraFontStatus {
  const status = useSyncExternalStore(
    subscribeBravuraFont,
    getBravuraFontStatus,
    getBravuraFontStatus,
  );

  useEffect(() => {
    void loadBravuraFont();
  }, []);

  return status;
}
