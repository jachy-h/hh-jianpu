import {
  SITE_ANALYTICS_BATCH_INTERVAL_MS,
  SITE_ANALYTICS_BATCH_SIZE,
  SITE_ANALYTICS_EVENT_TTL_MS,
  SITE_ANALYTICS_QUEUE_KEY,
  SITE_ANALYTICS_QUEUE_LIMIT,
  SITE_ANALYTICS_SENT_AT_KEY,
  SITE_ANALYTICS_VISIT_KEY,
  SITE_ANALYTICS_VISIT_TIMEOUT_MS,
} from '../siteAnalyticsConfig';
import { PRODUCT_ANALYTICS_ORIGIN } from '../productAnalyticsConfig';
import { APP_VERSION } from '../config';
import { detectAnalyticsDevice } from './analyticsDevice';
import { withBrowserLock } from './browserLock';
import { ensureSiteUsageBrowserId, isUsageStatsEnabled } from './communityUsageStats';
import {
  canLookupClientGeo as canLookupGeo,
  clearClientGeoCache,
  geoEventFields,
  getCachedClientGeo,
  resolveClientGeo,
} from './clientGeo';
import { classifyProductSource } from './productAnalytics';

const SITE_URL = import.meta.env.VITE_SUPABASE_URL?.trim();
const PUBLIC_KEY = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY?.trim();
export const SITE_USAGE_EVENTS_RPC = 'record_site_usage_events';
export const SITE_USAGE_INSIGHTS_RPC = 'get_public_site_usage_insights';

export type SitePage =
  | 'home' | 'editor' | 'score' | 'help' | 'changelog' | 'labs' | 'classroom' | 'scores' | 'm' | 'other';
export type SiteSource = 'search' | 'share' | 'external' | 'direct';
export type SiteBrowser = 'chrome' | 'safari' | 'firefox' | 'edge' | 'other';
export type SiteOs = 'windows' | 'macos' | 'ios' | 'android' | 'linux' | 'other';
export type SiteDevice = 'mobile' | 'desktop' | 'tablet';
export type SiteScreen = 'lt360' | '360to430' | '431to768' | '769to1024' | 'gt1024';
export type SiteLanguage = 'zh' | 'en' | 'other';
export type SiteVitalMetric = 'LCP' | 'INP' | 'CLS' | 'FCP' | 'TTFB';

interface SiteVisitContext {
  readonly source: SiteSource;
  readonly browser: SiteBrowser;
  readonly os: SiteOs;
  readonly device: SiteDevice;
  readonly screen: SiteScreen;
  readonly language: SiteLanguage;
  readonly utmSource?: string;
  readonly utmMedium?: string;
  readonly utmCampaign?: string;
}

interface SiteVisit {
  readonly owner: string;
  readonly id: string;
  lastAt: number;
}

interface SiteEvent {
  readonly id: string;
  readonly at: number;
  readonly visit: string;
  readonly kind: 'visit' | 'pageview' | 'leave' | 'vital';
  readonly page: SitePage;
  readonly source?: SiteSource;
  readonly first_source?: SiteSource;
  readonly version?: string;
  readonly browser?: SiteBrowser;
  readonly os?: SiteOs;
  readonly device?: SiteDevice;
  readonly screen?: SiteScreen;
  readonly language?: SiteLanguage;
  readonly utm_source?: string;
  readonly utm_medium?: string;
  readonly utm_campaign?: string;
  readonly country_code?: string;
  readonly region?: string;
  readonly city?: string;
  readonly metric?: SiteVitalMetric;
  readonly value?: number;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const FIRST_SOURCE_KEY = 'hh-jianpu:site-analytics:first-source';
const UTM = /^[a-z0-9][a-z0-9._~-]{0,63}$/;
const PAGE_VALUES: readonly SitePage[] = [
  'home', 'editor', 'score', 'help', 'changelog', 'labs', 'classroom', 'scores', 'm', 'other',
];

let flushTimer: number | undefined;
let vitalsStarted = false;
let inFlight: AbortController | undefined;

function getValue(key: string): string | null {
  try { return localStorage.getItem(key); } catch { return null; }
}

function setValue(key: string, value: string): void {
  try { localStorage.setItem(key, value); } catch { /* 统计失败不影响页面。 */ }
}

function removeValue(key: string): void {
  try { localStorage.removeItem(key); } catch { /* 统计失败不影响页面。 */ }
}

function readFirstSource(owner: string): SiteSource | null {
  const raw = getValue(FIRST_SOURCE_KEY);
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as { owner?: unknown; source?: unknown } | null;
    if (parsed?.owner === owner
      && (parsed.source === 'search' || parsed.source === 'share'
        || parsed.source === 'external' || parsed.source === 'direct')) {
      return parsed.source;
    }
  } catch { /* 损坏时重新归因。 */ }
  return null;
}

function getOrCreateFirstSource(owner: string, fallback: SiteSource): SiteSource {
  const existing = readFirstSource(owner);
  if (existing) return existing;
  setValue(FIRST_SOURCE_KEY, JSON.stringify({ owner, source: fallback }));
  return fallback;
}

function canCollect(): boolean {
  return import.meta.env.PROD && Boolean(SITE_URL && PUBLIC_KEY)
    && typeof window !== 'undefined' && window.location.origin === PRODUCT_ANALYTICS_ORIGIN
    && typeof globalThis.crypto?.randomUUID === 'function';
}

/** 把站点路径归一为固定页面类别，不保存完整 URL、查询参数或曲谱 ID。 */
export function classifySitePage(pathname: string): SitePage {
  const path = (pathname.split('?')[0]?.split('#')[0] ?? '').replace(/\/+$/, '') || '/';
  if (path === '/m' || path.startsWith('/m/')) return 'm';
  if (path === '/') return 'home';
  if (path === '/score' || path === '/edit') return 'editor';
  if (path.startsWith('/score/') || path.startsWith('/edit/')) return 'score';
  if (path === '/help') return 'help';
  if (path === '/changelog') return 'changelog';
  if (path === '/labs' || path.startsWith('/labs/') || path === '/lab' || path.startsWith('/lab/')) return 'labs';
  if (path === '/classroom' || path.startsWith('/classroom/')) return 'classroom';
  if (path === '/scores' || path.startsWith('/scores/')) return 'scores';
  return 'other';
}

function detectBrowser(userAgent: string): SiteBrowser {
  if (/Edg\//.test(userAgent)) return 'edge';
  if (/Firefox\/|FxiOS/.test(userAgent)) return 'firefox';
  if (/Chrome\/|CriOS/.test(userAgent)) return 'chrome';
  if (/Safari\//.test(userAgent)) return 'safari';
  return 'other';
}

function detectOs(userAgent: string): SiteOs {
  if (/iPhone|iPad|iPod/.test(userAgent)) return 'ios';
  if (/Android/.test(userAgent)) return 'android';
  if (/Windows/.test(userAgent)) return 'windows';
  if (/Mac OS X|Macintosh/.test(userAgent)) return 'macos';
  if (/Linux/.test(userAgent)) return 'linux';
  return 'other';
}

function detectScreen(width: number): SiteScreen {
  if (width <= 359) return 'lt360';
  if (width <= 430) return '360to430';
  if (width <= 768) return '431to768';
  if (width <= 1024) return '769to1024';
  return 'gt1024';
}

function detectLanguage(language: string): SiteLanguage {
  const value = language.toLowerCase();
  if (value.startsWith('zh')) return 'zh';
  if (value.startsWith('en')) return 'en';
  return 'other';
}

export function normalizeUtmValue(value: string | null | undefined): string | undefined {
  if (!value) return undefined;
  const normalized = value.trim().toLowerCase();
  return UTM.test(normalized) ? normalized : undefined;
}

export function detectSiteVisitContext(input: {
  readonly search: string;
  readonly referrer: string;
  readonly origin: string;
  readonly userAgent: string;
  readonly language: string;
  readonly screenWidth: number;
}): SiteVisitContext {
  const params = new URLSearchParams(input.search);
  const utmSource = normalizeUtmValue(params.get('utm_source'));
  const utmMedium = normalizeUtmValue(params.get('utm_medium'));
  const utmCampaign = normalizeUtmValue(params.get('utm_campaign'));
  return {
    source: classifyProductSource(input.referrer, input.origin),
    browser: detectBrowser(input.userAgent),
    os: detectOs(input.userAgent),
    device: detectAnalyticsDevice(input.userAgent),
    screen: detectScreen(input.screenWidth),
    language: detectLanguage(input.language),
    ...(utmSource ? { utmSource } : {}),
    ...(utmMedium ? { utmMedium } : {}),
    ...(utmCampaign ? { utmCampaign } : {}),
  };
}

function currentVisitContext(): SiteVisitContext {
  const locationLike = typeof location !== 'undefined' ? location : undefined;
  const navigatorLike = typeof navigator !== 'undefined' ? navigator : undefined;
  const screenLike = typeof screen !== 'undefined' ? screen : undefined;
  return detectSiteVisitContext({
    search: locationLike?.search ?? '',
    referrer: typeof document !== 'undefined' ? document.referrer : '',
    origin: locationLike?.origin ?? '',
    userAgent: navigatorLike?.userAgent ?? '',
    language: navigatorLike?.language ?? '',
    screenWidth: screenLike?.width ?? 0,
  });
}

function readStoredVisit(owner: string): SiteVisit | null {
  try {
    const raw = sessionStorage.getItem(SITE_ANALYTICS_VISIT_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<SiteVisit> | null;
    if (!parsed || parsed.owner !== owner || typeof parsed.id !== 'string' || !UUID.test(parsed.id)
      || typeof parsed.lastAt !== 'number' || !Number.isFinite(parsed.lastAt)) return null;
    return { owner: parsed.owner, id: parsed.id, lastAt: parsed.lastAt };
  } catch {
    return null;
  }
}

function writeStoredVisit(visit: SiteVisit): void {
  try { sessionStorage.setItem(SITE_ANALYTICS_VISIT_KEY, JSON.stringify(visit)); } catch { /* 忽略存储失败。 */ }
}

function clearStoredVisit(): void {
  try { sessionStorage.removeItem(SITE_ANALYTICS_VISIT_KEY); } catch { /* 忽略存储失败。 */ }
}

function readQueue(): SiteEvent[] {
  const raw = getValue(SITE_ANALYTICS_QUEUE_KEY);
  if (!raw) return [];
  try {
    const rows = JSON.parse(raw) as unknown;
    if (!Array.isArray(rows)) return [];
    return rows.filter((row): row is SiteEvent => {
      if (!row || typeof row !== 'object') return false;
      const item = row as Partial<SiteEvent>;
      return typeof item.id === 'string' && UUID.test(item.id)
        && typeof item.at === 'number' && Date.now() - item.at <= SITE_ANALYTICS_EVENT_TTL_MS
        && typeof item.visit === 'string' && UUID.test(item.visit)
        && typeof item.page === 'string' && (PAGE_VALUES as readonly string[]).includes(item.page)
        && (item.kind === 'visit' || item.kind === 'pageview' || item.kind === 'leave' || item.kind === 'vital');
    });
  } catch {
    return [];
  }
}

function queueSiteEvent(event: Omit<SiteEvent, 'id'>, id: string = crypto.randomUUID()): string | null {
  if (!canCollect() || !isUsageStatsEnabled()) return null;
  const rows = [...readQueue(), { ...event, id }]
    .slice(-SITE_ANALYTICS_QUEUE_LIMIT);
  try {
    localStorage.setItem(SITE_ANALYTICS_QUEUE_KEY, JSON.stringify(rows));
  } catch {
    return null;
  }
  scheduleSiteAnalyticsFlush();
  return id;
}

function attachQueuedVisitGeo(eventId: string, owner: string): void {
  void resolveClientGeo().then((geo) => {
    if (!geo || !isUsageStatsEnabled() || ensureSiteUsageBrowserId() !== owner) return;
    const fields = geoEventFields(geo);
    if (!fields.country_code) return;
    const rows = readQueue();
    let changed = false;
    const next = rows.map((row) => {
      if (row.id !== eventId || row.kind !== 'visit' || row.country_code) return row;
      changed = true;
      return { ...row, ...fields };
    });
    if (!changed) return;
    try {
      localStorage.setItem(SITE_ANALYTICS_QUEUE_KEY, JSON.stringify(next));
    } catch {
      return;
    }
    scheduleSiteAnalyticsFlush();
  });
}

function scheduleSiteAnalyticsFlush(): void {
  if (flushTimer !== undefined || !canCollect() || !isUsageStatsEnabled()) return;
  if (!readQueue().length || typeof window === 'undefined') return;
  flushTimer = window.setTimeout(() => {
    flushTimer = undefined;
    void flushSiteAnalytics();
  }, SITE_ANALYTICS_BATCH_INTERVAL_MS);
}

async function postSiteEvents(
  browserId: string,
  events: readonly SiteEvent[],
  keepalive: boolean,
  signal?: AbortSignal,
): Promise<boolean> {
  try {
    const response = await fetch(`${SITE_URL}/rest/v1/rpc/${SITE_USAGE_EVENTS_RPC}`, {
      method: 'POST',
      headers: {
        apikey: PUBLIC_KEY ?? '',
        Authorization: `Bearer ${PUBLIC_KEY ?? ''}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ p_browser_id: browserId, p_events: events }),
      keepalive,
      signal: signal ?? (keepalive ? undefined : AbortSignal.timeout(12_000)),
    });
    return response.ok;
  } catch {
    return false;
  }
}

export async function flushSiteAnalytics(onLeave = false): Promise<void> {
  if (!canCollect() || !isUsageStatsEnabled()) return;
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
  try {
    await withBrowserLock('site-analytics-upload', async () => {
      const queue = readQueue();
      if (!queue.length) return;
      if (!onLeave && Date.now() - Number(getValue(SITE_ANALYTICS_SENT_AT_KEY)) < SITE_ANALYTICS_BATCH_INTERVAL_MS) return;
      const browserId = ensureSiteUsageBrowserId();
      if (!browserId) return;
      const batch = queue.slice(0, SITE_ANALYTICS_BATCH_SIZE);
      setValue(SITE_ANALYTICS_SENT_AT_KEY, String(Date.now()));
      const controller = new AbortController();
      const timeout = onLeave ? undefined : window.setTimeout(() => controller.abort(), 12_000);
      inFlight = controller;
      try {
        const ok = await postSiteEvents(browserId, batch, onLeave, controller.signal);
        if (!ok) return;
        const sent = new Set(batch.map(event => event.id));
        const rest = readQueue().filter(event => !sent.has(event.id));
        if (rest.length) setValue(SITE_ANALYTICS_QUEUE_KEY, JSON.stringify(rest));
        else removeValue(SITE_ANALYTICS_QUEUE_KEY);
      } finally {
        if (timeout !== undefined) window.clearTimeout(timeout);
        if (inFlight === controller) inFlight = undefined;
      }
    });
  } catch {
    // 统计失败不得影响页面使用。
  } finally {
    if (!onLeave && readQueue().length && isUsageStatsEnabled()) scheduleSiteAnalyticsFlush();
  }
}

function queueLeave(): void {
  if (!canCollect() || !isUsageStatsEnabled()) return;
  const owner = ensureSiteUsageBrowserId();
  if (!owner) return;
  const visit = readStoredVisit(owner);
  if (!visit) return;
  const now = Date.now();
  visit.lastAt = now;
  writeStoredVisit(visit);
  const pathname = typeof location !== 'undefined' ? location.pathname : '/';
  queueSiteEvent({ at: now, visit: visit.id, kind: 'leave', page: classifySitePage(pathname) });
}

/** 记录一次页面浏览；超过 30 分钟无活动视为新的访问会话。 */
export function recordSitePageView(pathname: string): void {
  if (!canCollect() || !isUsageStatsEnabled()) return;
  const owner = ensureSiteUsageBrowserId();
  if (!owner) return;
  const now = Date.now();
  const page = classifySitePage(pathname);
  let visit = readStoredVisit(owner);
  const isNewVisit = !visit || now - visit.lastAt >= SITE_ANALYTICS_VISIT_TIMEOUT_MS;
  if (isNewVisit) {
    visit = { owner, id: crypto.randomUUID(), lastAt: now };
  }
  if (!visit) return;
  visit.lastAt = now;
  writeStoredVisit(visit);
  if (isNewVisit) {
    const context = currentVisitContext();
    const cachedGeo = getCachedClientGeo();
    const eventId = crypto.randomUUID();
    const queuedId = queueSiteEvent({
      at: now,
      visit: visit.id,
      kind: 'visit',
      page,
      source: context.source,
      first_source: getOrCreateFirstSource(owner, context.source),
      version: APP_VERSION,
      browser: context.browser,
      os: context.os,
      device: context.device,
      screen: context.screen,
      language: context.language,
      ...(context.utmSource ? { utm_source: context.utmSource } : {}),
      ...(context.utmMedium ? { utm_medium: context.utmMedium } : {}),
      ...(context.utmCampaign ? { utm_campaign: context.utmCampaign } : {}),
      ...geoEventFields(cachedGeo),
    }, eventId);
    if (queuedId && !cachedGeo && canLookupGeo()) attachQueuedVisitGeo(queuedId, owner);
  }
  queueSiteEvent({ at: now, visit: visit.id, kind: 'pageview', page });
}

export function retryPendingSiteAnalytics(): void {
  if (!canCollect() || !isUsageStatsEnabled()) return;
  if (readQueue().length) {
    if (flushTimer !== undefined) {
      window.clearTimeout(flushTimer);
      flushTimer = undefined;
    }
    void flushSiteAnalytics();
  }
}

function startWebVitals(): void {
  if (vitalsStarted || !canCollect()) return;
  vitalsStarted = true;
  void import('web-vitals').then(module => {
    const reported = new Set<SiteVitalMetric>();
    const reportVital = (name: SiteVitalMetric, value: number) => {
      if (reported.has(name) || !isUsageStatsEnabled()) return;
      const owner = ensureSiteUsageBrowserId();
      if (!owner) return;
      const visit = readStoredVisit(owner);
      if (!visit) return;
      reported.add(name);
      const context = currentVisitContext();
      const pathname = typeof location !== 'undefined' ? location.pathname : '/';
      queueSiteEvent({
        at: Date.now(),
        visit: visit.id,
        kind: 'vital',
        page: classifySitePage(pathname),
        device: context.device,
        metric: name,
        value,
      });
    };
    module.onCLS(metric => reportVital('CLS', metric.value), { reportAllChanges: false });
    module.onINP(metric => reportVital('INP', metric.value), { reportAllChanges: false });
    module.onLCP(metric => reportVital('LCP', metric.value), { reportAllChanges: false });
    module.onFCP(metric => reportVital('FCP', metric.value), { reportAllChanges: false });
    module.onTTFB(metric => reportVital('TTFB', metric.value), { reportAllChanges: false });
  }).catch(() => undefined);
}

export function listenForSiteAnalytics(): () => void {
  if (!canCollect()) return () => undefined;
  const onPageHide = () => {
    queueLeave();
    void flushSiteAnalytics(true);
  };
  const onOnline = () => { void flushSiteAnalytics(); };
  const stopSiteAnalytics = () => {
    if (flushTimer !== undefined) {
      window.clearTimeout(flushTimer);
      flushTimer = undefined;
    }
    inFlight?.abort();
    clearClientGeoCache();
    clearStoredVisit();
    removeValue(SITE_ANALYTICS_QUEUE_KEY);
    removeValue(FIRST_SOURCE_KEY);
  };
  const onStorage = (event: StorageEvent) => {
    if (event.key !== null && event.key !== SITE_ANALYTICS_QUEUE_KEY
      && event.key !== SITE_ANALYTICS_VISIT_KEY && event.key !== 'hh-jianpu:usage-stats-disabled') return;
    if (!isUsageStatsEnabled()) stopSiteAnalytics();
  };
  const onDisabled = () => stopSiteAnalytics();
  const onEnabled = () => {
    const pathname = typeof location !== 'undefined' ? location.pathname : '/';
    recordSitePageView(pathname);
  };
  window.addEventListener('pagehide', onPageHide);
  window.addEventListener('online', onOnline);
  window.addEventListener('storage', onStorage);
  window.addEventListener('hh:site-usage-disabled', onDisabled);
  window.addEventListener('hh:site-usage-enabled', onEnabled);
  startWebVitals();
  if (readQueue().length) scheduleSiteAnalyticsFlush();
  return () => {
    window.removeEventListener('pagehide', onPageHide);
    window.removeEventListener('online', onOnline);
    window.removeEventListener('storage', onStorage);
    window.removeEventListener('hh:site-usage-disabled', onDisabled);
    window.removeEventListener('hh:site-usage-enabled', onEnabled);
    if (flushTimer !== undefined) {
      window.clearTimeout(flushTimer);
      flushTimer = undefined;
    }
    inFlight?.abort();
  };
}
