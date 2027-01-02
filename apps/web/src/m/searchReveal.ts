/** 顶部下拉展开搜索框的距离阈值（px）。 */
export const M_SEARCH_PULL_THRESHOLD = 36;

/** 列表向下滚动超过该距离后收起搜索框（px）。 */
export const M_SEARCH_HIDE_SCROLL_TOP = 24;

export function shouldRevealSearchOnPull(deltaY: number, atTop: boolean): boolean {
  return atTop && deltaY >= M_SEARCH_PULL_THRESHOLD;
}

export function shouldHideSearchOnPull(deltaY: number, hasQuery: boolean): boolean {
  return !hasQuery && deltaY <= -M_SEARCH_PULL_THRESHOLD;
}

export function shouldHideSearchOnScroll(scrollTop: number, hasQuery: boolean): boolean {
  return !hasQuery && scrollTop > M_SEARCH_HIDE_SCROLL_TOP;
}
