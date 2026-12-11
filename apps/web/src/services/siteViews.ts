// ============================================================
// siteViews.ts — 读取 GoatCounter 的站点累计浏览量
// ============================================================

import { GOATCOUNTER_TOTAL_API } from '../analyticsConfig';

export interface FetchSiteViewOptions {
  /** 只用于测试或特殊部署，默认使用全局 fetch。 */
  readonly fetchImpl?: typeof fetch;
}

/** 成功结果在页面会话内复用；失败不缓存，下次进入首页可以重试。 */
let cachedCount: number | null = null;
let inFlight: Promise<number | null> | null = null;

/**
 * 解析 GoatCounter 返回的 count 字段。
 * 接口返回的是带千位分隔符的字符串（如 "1,234"），也可能是数字。
 */
export function parseSiteViewCount(value: unknown): number | null {
  if (typeof value === 'number') {
    return Number.isFinite(value) && value >= 0 ? Math.floor(value) : null;
  }
  if (typeof value !== 'string') return null;

  const digits = value.replace(/[^\d]/g, '');
  if (!digits) return null;

  const count = Number.parseInt(digits, 10);
  return Number.isFinite(count) && count >= 0 ? count : null;
}

async function requestSiteViewCount({
  fetchImpl = fetch,
}: FetchSiteViewOptions): Promise<number | null> {
  try {
    const response = await fetchImpl(GOATCOUNTER_TOTAL_API, {
      credentials: 'omit',
      headers: { Accept: 'application/json' },
    });
    if (!response.ok) return null;

    const data: unknown = await response.json();
    if (typeof data !== 'object' || data === null) return null;
    return parseSiteViewCount((data as Record<string, unknown>).count);
  } catch {
    // 离线、被拦截或接口异常时静默隐藏，不影响首页。
    return null;
  }
}

/** 读取站点累计浏览量；失败或数据非法时返回 null。 */
export function fetchSiteViewCount(options: FetchSiteViewOptions = {}): Promise<number | null> {
  if (cachedCount !== null) return Promise.resolve(cachedCount);
  if (inFlight) return inFlight;

  const pending = requestSiteViewCount(options)
    .then((count) => {
      if (count !== null) cachedCount = count;
      return count;
    })
    .finally(() => {
      if (inFlight === pending) inFlight = null;
    });

  inFlight = pending;
  return pending;
}

/** 仅测试使用：清空会话缓存。 */
export function resetSiteViewCountCache(): void {
  cachedCount = null;
  inFlight = null;
}
