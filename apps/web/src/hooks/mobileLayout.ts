/**
 * M 站跳转使用的手机视口条件。
 * 横屏手机宽度可能超过 768px，因此同时判断视口高度和粗略指针。
 */
export const MOBILE_LAYOUT_QUERY = '(max-width: 767px), ((max-height: 520px) and (pointer: coarse))';
