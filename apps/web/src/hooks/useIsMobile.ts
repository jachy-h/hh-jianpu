import { useMediaQuery } from './useMediaQuery';
import { MOBILE_LAYOUT_QUERY } from './mobileLayout';

export { MOBILE_LAYOUT_QUERY } from './mobileLayout';

/** 订阅手机布局断点；断点定义见 mobileLayout.ts。 */
export function useIsMobile(): boolean {
  return useMediaQuery(MOBILE_LAYOUT_QUERY);
}
