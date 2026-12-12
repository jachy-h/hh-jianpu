/** 等浏览器有机会呈现当前界面后再开始可延后的工作。 */
export function scheduleAfterPaint(callback: () => void): () => void {
  let frame = window.requestAnimationFrame(() => {
    frame = window.requestAnimationFrame(callback);
  });
  return () => window.cancelAnimationFrame(frame);
}

/** 首屏呈现后再利用空闲时段准备音频等后台资源。 */
export function scheduleIdleAfterPaint(callback: () => void): () => void {
  let cancelIdle: (() => void) | undefined;
  const cancelPaint = scheduleAfterPaint(() => {
    if (typeof window.requestIdleCallback === 'function') {
      const task = window.requestIdleCallback(callback, { timeout: 1500 });
      cancelIdle = () => window.cancelIdleCallback(task);
    } else {
      const timer = window.setTimeout(callback, 600);
      cancelIdle = () => window.clearTimeout(timer);
    }
  });
  return () => {
    cancelPaint();
    cancelIdle?.();
  };
}
