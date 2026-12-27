import { useReducedMotion } from 'motion/react';

/** 遮罩与弹窗同步淡入淡出，避免覆盖居中、拖动和全屏定位的 transform。 */
export function useDialogFade() {
  const reduced = useReducedMotion();
  return {
    initial: { opacity: reduced ? 1 : 0 },
    animate: { opacity: 1, transition: { duration: reduced ? 0 : 0.18 } },
    exit: { opacity: 0, transition: { duration: reduced ? 0 : 0.14 } },
  };
}
