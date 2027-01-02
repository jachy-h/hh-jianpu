/** 判断触摸起点所在的可滚动祖先是否已经离开顶部；离开顶部时允许正常滚动。 */
function hasScrolledAncestor(target: EventTarget | null, doc: Document): boolean {
  const win = doc.defaultView;
  if (!win) return false;
  if (win.scrollY > 0) return true;
  let node = target instanceof win.Element ? target : null;
  while (node && node !== doc.documentElement) {
    if (node instanceof win.HTMLElement) {
      const overflowY = win.getComputedStyle(node).overflowY;
      if ((overflowY === 'auto' || overflowY === 'scroll' || overflowY === 'overlay') && node.scrollTop > 0) {
        return true;
      }
    }
    node = node.parentElement;
  }
  return false;
}

/**
 * 全局阻止 M 站下拉触发浏览器刷新。
 * 仅在触摸从滚动区域顶部继续向下拖动时拦截默认行为，不影响列表滚动和页面内下拉手势。
 */
export function installMPullRefreshGuard(doc: Document = document): () => void {
  let startY: number | null = null;

  const handleTouchStart = (event: TouchEvent) => {
    startY = event.touches.length === 1 ? event.touches[0]?.clientY ?? null : null;
  };

  const handleTouchMove = (event: TouchEvent) => {
    if (startY === null || event.touches.length !== 1) return;
    const touch = event.touches[0];
    if (!touch) return;
    if (touch.clientY - startY <= 0) return;
    if (hasScrolledAncestor(event.target, doc)) return;
    event.preventDefault();
  };

  const handleTouchEnd = () => {
    startY = null;
  };

  doc.addEventListener('touchstart', handleTouchStart, { passive: true });
  doc.addEventListener('touchmove', handleTouchMove, { passive: false });
  doc.addEventListener('touchend', handleTouchEnd, { passive: true });
  doc.addEventListener('touchcancel', handleTouchEnd, { passive: true });

  return () => {
    doc.removeEventListener('touchstart', handleTouchStart);
    doc.removeEventListener('touchmove', handleTouchMove);
    doc.removeEventListener('touchend', handleTouchEnd);
    doc.removeEventListener('touchcancel', handleTouchEnd);
  };
}
