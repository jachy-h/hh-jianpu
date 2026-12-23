export interface LegacyLocationLike {
  readonly pathname: string;
  readonly search: string;
  readonly hash: string;
}

/**
 * 把旧 HashRouter 地址转换为真实路径。
 * 只处理主应用根路径上的 `#/` 路由；`/classroom/` 等静态页的页内锚点不受影响。
 */
export function legacyHashRouteTarget(location: LegacyLocationLike): string | null {
  if (location.pathname !== '/' && location.pathname !== '/index.html') return null;
  if (!location.hash.startsWith('#/')) return null;

  let parsed: URL;
  try {
    parsed = new URL(location.hash.slice(1), 'https://legacy.invalid');
  } catch {
    return null;
  }

  const params = new URLSearchParams(location.search);
  for (const [key, value] of parsed.searchParams) params.set(key, value);
  const search = params.toString();
  const pathname = parsed.pathname === '/index.html' ? '/' : parsed.pathname;
  return `${pathname}${search ? `?${search}` : ''}${parsed.hash}`;
}
