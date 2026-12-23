// ============================================================
// appUpdate.ts — Web 端版本更新检测
// ============================================================

export interface AppVersionInfo {
  readonly version: string;
  readonly buildId: string;
}

export interface FetchLatestVersionOptions {
  /** 只用于测试或特殊部署，默认取当前页面 origin。 */
  readonly baseUrl?: string;
  readonly fetchImpl?: typeof fetch;
  readonly now?: () => number;
  readonly signal?: AbortSignal;
}

const VERSION_FILE = `${import.meta.env.BASE_URL}version.json`;
const RELOAD_QUERY_KEY = '__v';

/** 校验远端 version.json 的结构，避免异常响应触发错误提示。 */
export function isAppVersionInfo(value: unknown): value is AppVersionInfo {
  if (typeof value !== 'object' || value === null) return false;
  const info = value as Record<string, unknown>;
  return typeof info.version === 'string' && typeof info.buildId === 'string';
}

/**
 * 判断远端部署是否和当前页面不同。
 * 有 buildId 时以 buildId 为准；缺少 buildId 的旧产物回退到版本号。
 * 使用“不同”而不是版本号大小，回滚部署同样应提示。
 */
export function isRemoteBuildDifferent(latest: AppVersionInfo, current: AppVersionInfo): boolean {
  if (current.buildId && latest.buildId) {
    return latest.buildId !== current.buildId;
  }
  return latest.version !== current.version;
}

/** 从 index.html 的 meta 读取当前页面构建信息。 */
export function readCurrentVersionInfo(doc: Document): AppVersionInfo | null {
  const version = doc.querySelector('meta[name="app-version"]')?.getAttribute('content')?.trim() ?? '';
  const buildId = doc.querySelector('meta[name="app-build-id"]')?.getAttribute('content')?.trim() ?? '';
  if (!version && !buildId) return null;
  return { version, buildId };
}

/**
 * 请求线上 version.json。
 * no-store 绕过浏览器 HTTP 缓存，时间戳查询参数绕过 CDN 的边缘缓存。
 */
export async function fetchLatestVersion(
  options: FetchLatestVersionOptions = {},
): Promise<AppVersionInfo | null> {
  const {
    baseUrl = window.location.origin,
    fetchImpl = fetch,
    now = Date.now,
    signal,
  } = options;

  try {
    const url = new URL(VERSION_FILE, baseUrl);
    url.searchParams.set('t', now().toString(36));

    const response = await fetchImpl(url, {
      cache: 'no-store',
      signal,
      headers: { Accept: 'application/json' },
    });
    if (!response.ok) return null;

    const value: unknown = await response.json();
    return isAppVersionInfo(value) ? value : null;
  } catch {
    // 离线、被拦截、返回 HTML 等一律静默失败，不打扰用户。
    return null;
  }
}

/** 给当前地址加上版本查询参数；路径片段与既有查询参数原样保留。 */
export function buildReloadUrl(href: string, buildId: string): string {
  const url = new URL(href);
  url.searchParams.set(RELOAD_QUERY_KEY, buildId);
  return url.toString();
}

/** 刷新到指定构建；replace 避免返回键回到旧版本页面。 */
export function reloadToLatest(buildId: string): void {
  window.location.replace(buildReloadUrl(window.location.href, buildId));
}

/** 新页面确认已加载后，清理地址栏里的 __v 参数。 */
export function clearReloadQueryFromAddress(): void {
  const url = new URL(window.location.href);
  const target = url.searchParams.get(RELOAD_QUERY_KEY);
  if (target === null) return;
  url.searchParams.delete(RELOAD_QUERY_KEY);
  window.history.replaceState(null, '', `${url.pathname}${url.search}${url.hash}`);
}
