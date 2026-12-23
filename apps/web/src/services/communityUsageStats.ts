import {
  COMMUNITY_USAGE_BROWSER_KEY,
  COMMUNITY_USAGE_DISABLED_KEY,
  COMMUNITY_USAGE_USE_PENDING_KEY,
  COMMUNITY_USAGE_USE_SENT_KEY,
  COMMUNITY_USAGE_VISIT_SENT_KEY,
} from '../communityUsageStatsConfig';
import {
  SITE_ANALYTICS_QUEUE_KEY,
  SITE_ANALYTICS_SENT_AT_KEY,
  SITE_ANALYTICS_VISIT_KEY,
} from '../siteAnalyticsConfig';
import { withBrowserLock } from './browserLock';
import { communityConfigured, getCommunityClient } from './communityScores';

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
let usedInThisPage = false;

function storageAvailable(): boolean {
  try {
    const probe = 'hh-jianpu:usage-probe';
    localStorage.setItem(probe, '1');
    localStorage.removeItem(probe);
    return true;
  } catch {
    return false;
  }
}

export function isUsageStatsEnabled(): boolean {
  if (!storageAvailable()) return false;
  try {
    return localStorage.getItem(COMMUNITY_USAGE_DISABLED_KEY) !== '1';
  } catch {
    return false;
  }
}

/** 区分启用、用户关闭与存储不可用，供设置界面展示。 */
export function getUsageStatsPreference(): 'enabled' | 'disabled' | 'unavailable' {
  if (!storageAvailable()) return 'unavailable';
  return isUsageStatsEnabled() ? 'enabled' : 'disabled';
}

function createBrowserId(): string {
  const cryptoApi = typeof crypto !== 'undefined' ? crypto : undefined;
  if (cryptoApi && typeof cryptoApi.randomUUID === 'function') return cryptoApi.randomUUID();
  const bytes = new Uint8Array(16);
  if (cryptoApi && typeof cryptoApi.getRandomValues === 'function') cryptoApi.getRandomValues(bytes);
  else for (let index = 0; index < bytes.length; index += 1) bytes[index] = Math.floor(Math.random() * 256);
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

function readStoredBrowserId(): string | null {
  try {
    const value = localStorage.getItem(COMMUNITY_USAGE_BROWSER_KEY);
    return value && UUID_PATTERN.test(value) ? value : null;
  } catch {
    return null;
  }
}

function ensureBrowserId(): string | null {
  if (!isUsageStatsEnabled()) return null;
  const existing = readStoredBrowserId();
  if (existing) return existing;
  const next = createBrowserId();
  try {
    localStorage.setItem(COMMUNITY_USAGE_BROWSER_KEY, next);
    return next;
  } catch {
    return null;
  }
}

function getSentFlag(key: string): boolean {
  try {
    return localStorage.getItem(key) === '1';
  } catch {
    return false;
  }
}

function setSentFlag(key: string): void {
  try {
    localStorage.setItem(key, '1');
  } catch {
    // 计 数失败不影响本地使用。
  }
}

function clearStoredSiteAnalytics(): void {
  try {
    localStorage.removeItem(SITE_ANALYTICS_QUEUE_KEY);
    localStorage.removeItem(SITE_ANALYTICS_SENT_AT_KEY);
  } catch {
    // 忽略存储清理失败。
  }
  try {
    sessionStorage.removeItem(SITE_ANALYTICS_VISIT_KEY);
  } catch {
    // 忽略会话清理失败。
  }
}

export function ensureSiteUsageBrowserId(): string | null {
  return ensureBrowserId();
}

/** 切换匿名使用统计；关闭时停止上报并清除本机标识，下次开启生成新标识。 */
export function setUsageStatsEnabled(enabled: boolean): boolean {
  if (!storageAvailable()) return false;
  try {
    if (!enabled) {
      localStorage.setItem(COMMUNITY_USAGE_DISABLED_KEY, '1');
      localStorage.removeItem(COMMUNITY_USAGE_BROWSER_KEY);
      localStorage.removeItem(COMMUNITY_USAGE_VISIT_SENT_KEY);
      localStorage.removeItem(COMMUNITY_USAGE_USE_SENT_KEY);
      localStorage.removeItem(COMMUNITY_USAGE_USE_PENDING_KEY);
      clearStoredSiteAnalytics();
      if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') {
        window.dispatchEvent(new Event('hh:site-usage-disabled'));
      }
      return true;
    }
    localStorage.removeItem(COMMUNITY_USAGE_DISABLED_KEY);
    localStorage.removeItem(COMMUNITY_USAGE_BROWSER_KEY);
    localStorage.removeItem(COMMUNITY_USAGE_VISIT_SENT_KEY);
    localStorage.removeItem(COMMUNITY_USAGE_USE_SENT_KEY);
    localStorage.removeItem(COMMUNITY_USAGE_USE_PENDING_KEY);
    clearStoredSiteAnalytics();
    ensureBrowserId();
    void reportSiteUsageEvent('visit');
    if (usedInThisPage) void reportSiteUsageEvent('use');
    if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') {
      window.dispatchEvent(new Event('hh:site-usage-enabled'));
    }
    return true;
  } catch {
    return false;
  }
}

async function reportSiteUsageEvent(event: 'visit' | 'use'): Promise<boolean> {
  if (!communityConfigured || !isUsageStatsEnabled()) return false;
  const sentKey = event === 'use' ? COMMUNITY_USAGE_USE_SENT_KEY : COMMUNITY_USAGE_VISIT_SENT_KEY;
  return withBrowserLock(`site-usage-${event}`, async () => {
    if (!isUsageStatsEnabled() || getSentFlag(sentKey)) return true;
    const browserId = ensureBrowserId();
    if (!browserId) return false;
    try {
      const client = await getCommunityClient();
      const { error } = await client.rpc('record_site_usage', {
        p_browser_id: browserId,
        p_event: event,
      }).abortSignal(AbortSignal.timeout(15000));
      if (error) return false;
      setSentFlag(sentKey);
      if (event === 'use') {
        setSentFlag(COMMUNITY_USAGE_VISIT_SENT_KEY);
        try {
          localStorage.removeItem(COMMUNITY_USAGE_USE_PENDING_KEY);
        } catch {
          // 忽略存储清理失败。
        }
      }
      return true;
    } catch {
      return false;
    }
  });
}

/** 首次成功打开站点：只上报一次，失败留待下次在线或启动重试。 */
export function recordSiteUsageVisit(): Promise<boolean> {
  return reportSiteUsageEvent('visit');
}

/** 首次主动成功播放或手动保存曲谱：成功上报一次，失败留待联网/下次启动补报。 */
export async function recordSiteUsageUse(): Promise<boolean> {
  usedInThisPage = true;
  const reported = await reportSiteUsageEvent('use');
  if (!reported && isUsageStatsEnabled()) {
    try {
      localStorage.setItem(COMMUNITY_USAGE_USE_PENDING_KEY, '1');
    } catch {
      // 存储不可用时只能在本次页面内保留状态。
    }
  }
  return reported;
}

function hasPendingUse(): boolean {
  try {
    return localStorage.getItem(COMMUNITY_USAGE_USE_PENDING_KEY) === '1';
  } catch {
    return false;
  }
}

/** 离线失败后重试尚未成功标记的事件。 */
export function retryPendingSiteUsage(): void {
  if (!isUsageStatsEnabled()) return;
  if (!getSentFlag(COMMUNITY_USAGE_VISIT_SENT_KEY)) void reportSiteUsageEvent('visit');
  if ((usedInThisPage || hasPendingUse()) && !getSentFlag(COMMUNITY_USAGE_USE_SENT_KEY)) {
    void recordSiteUsageUse();
  }
}

