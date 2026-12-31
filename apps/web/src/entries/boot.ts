import { readSeenExperiments, recordExperimentEntry } from '../features/labs/seenExperiments';
import { moduleForPathname, type WebModuleId } from '../appRoutes';
import { legacyHashRouteTarget } from '../services/legacyHashRoute';

// 首次访问基线须在应用模块初始化并写入默认偏好之前建立。
if (typeof window !== 'undefined') readSeenExperiments();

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
export function prepareEntryLocation(entry: WebModuleId): boolean {
  restoreFallbackLocation();
  const legacyTarget = legacyHashRouteTarget(window.location);
  if (!legacyTarget) {
    recordExperimentEntry(window.location.pathname);
    return true;
  }

  // 跨模块的旧书签必须重新加载 HTML，才能挂载正确的入口。
  const pathname = new URL(legacyTarget, window.location.origin).pathname;
  if (moduleForPathname(pathname) !== entry) {
    window.location.replace(legacyTarget);
    return false;
  }
  window.history.replaceState(null, '', legacyTarget);
  recordExperimentEntry(pathname);
  return true;
}
