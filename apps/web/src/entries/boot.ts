import { legacyHashRouteTarget } from '../services/legacyHashRoute';

const FALLBACK_PARAM = '__hh_fallback';

/**
 * 静态托管 404.html 把动态深链转到模块入口后，还原原始路径、查询参数与片段。
 * 仅接受同源绝对路径，避免开放重定向。
 */
export function restoreFallbackLocation(): void {
  const current = new URL(window.location.href);
  const fallback = current.searchParams.get(FALLBACK_PARAM);
  if (!fallback || !fallback.startsWith('/') || fallback.startsWith('//')) return;
  let target: URL;
  try {
    target = new URL(fallback, window.location.origin);
  } catch {
    return;
  }
  if (target.origin !== window.location.origin) return;
  window.history.replaceState(window.history.state, '', `${target.pathname}${target.search}${target.hash}`);
}

/** 各 HTML 模块入口在挂载前的地址归一化。 */
export function prepareEntryLocation(): void {
  restoreFallbackLocation();
  // 在挂载路由前把旧 `/#/...` 地址原地改写为真实路径，避免刷新或分享旧链接失效。
  const legacyTarget = legacyHashRouteTarget(window.location);
  if (legacyTarget) window.history.replaceState(null, '', legacyTarget);
}
