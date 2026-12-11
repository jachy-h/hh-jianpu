/**
 * 手机布局：竖屏窄屏，或高度很矮的横屏触控设备。
 * 手机横屏宽度会超过 768px，仅用宽度断点会误切回桌面双栏。
 */
export const MOBILE_LAYOUT_QUERY = '(max-width: 767px), ((max-height: 520px) and (pointer: coarse))';

/** 纯函数版本的手机布局判断，供 store 初始化等非组件代码使用。 */
export function isMobileLayout(): boolean {
  return typeof window !== 'undefined'
    && typeof window.matchMedia === 'function'
    && window.matchMedia(MOBILE_LAYOUT_QUERY).matches;
}
