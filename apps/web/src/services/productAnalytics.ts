import {
  PRODUCT_ANALYTICS_BATCH_INTERVAL_MS as INTERVAL,
  PRODUCT_ANALYTICS_BATCH_SIZE as BATCH_SIZE,
  PRODUCT_ANALYTICS_EVENT_TTL_MS as EVENT_TTL,
  PRODUCT_ANALYTICS_ORIGIN,
  PRODUCT_ANALYTICS_QUEUE_LIMIT,
  PRODUCT_ANALYTICS_VISIT_TIMEOUT_MS,
} from '../productAnalyticsConfig';
import { APP_VERSION } from '../config';
import { withBrowserLock } from './browserLock';
import { loadPracticeSessions, practiceSessionDateKey } from './practiceSessions';
import { detectAnalyticsDevice, type AnalyticsDevice } from './analyticsDevice';
import {
  clearClientGeoCache,
  geoEventFields,
  getCachedClientGeo,
  resolveClientGeo,
} from './clientGeo';

const SITE_URL = import.meta.env.VITE_SUPABASE_URL?.trim();
const PUBLIC_KEY = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY?.trim();
const PREFIX = 'hh-jianpu:product-analytics:';
const CONSENT = PREFIX + 'consent';
const LEGACY_REVOKE = PREFIX + 'revoke';
const QUEUE = PREFIX + 'queue';
const SENT_AT = PREFIX + 'sent-at';
const VISIT = PREFIX + 'visit';
const FIRST_SOURCE = PREFIX + 'first-source';
const PRACTICE_DAY = PREFIX + 'practice-day';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

type Entry = 'home' | 'editor' | 'score' | 'content' | 'm';
type Source = 'search' | 'share' | 'external' | 'direct';
type TaskKind = 'play' | 'save' | 'recognition' | 'export' | 'share';
type Failure = 'invalid_score' | 'audio' | 'storage' | 'duplicate' | 'invalid_image' | 'model' | 'timeout' | 'processing' | 'generation';
type ExportFormat = 'png' | 'pdf' | 'text' | 'print';
type ShareFormat = 'card' | 'link' | 'invite';
type Cache = 'warm' | 'cold' | 'unknown';
type Duration = 'lt2' | '2to5' | '5to15' | '15to30' | 'gte30';
export type ProductFeature =
  | 'transpose' | 'loop' | 'tempo' | 'metronome' | 'lyrics'
  | 'accompaniment' | 'timbre' | 'recording' | 'scoring' | 'practice_history';
export type PracticeMinutes = 'lt5' | '5to15' | '15to30' | '30to60' | 'gte60';

interface AnalyticsEvent {
  readonly id: string;
  readonly at: number;
  readonly visit: string;
  readonly kind: 'visit' | 'tool' | TaskKind | 'feature' | 'practice';
  readonly phase?: 'seen' | 'start' | 'success' | 'failure' | 'cancel' | 'applied';
  readonly attempt?: string;
  readonly entry?: Entry;
  readonly source?: Source;
  readonly first_source?: Source;
  readonly version?: string;
  readonly device?: AnalyticsDevice;
  readonly reason?: Failure;
  readonly cache?: Cache;
  readonly duration?: Duration;
  readonly format?: ExportFormat | ShareFormat;
  readonly feature?: ProductFeature;
  readonly minutes?: PracticeMinutes;
  readonly country_code?: string;
  readonly region?: string;
  readonly city?: string;
}

interface Visit {
  readonly owner: string;
  readonly id: string;
  lastAt: number;
  tool: boolean;
}

export interface ProductAttempt {
  readonly owner: string;
  readonly id: string;
  readonly visit: string;
  readonly kind: TaskKind;
  readonly at: number;
  readonly format?: ExportFormat | ShareFormat;
  result?: 'success' | 'failure' | 'cancel';
  applied?: boolean;
}

let route: Entry | null = null;
let activeVisit: Visit | null = null;
let hasVisited = false;
let timer: number | undefined;
let inFlight: AbortController | undefined;
const featuredInVisit = new Set<string>();
let practiceSecondsSource: ((now: number) => number) | undefined;

/** 注册额外的当日练习秒数来源（例如 M 站本地练习记录），并入产品每日练习摘要。 */
export function setProductPracticeSummarySource(source: ((now: number) => number) | undefined): void {
  practiceSecondsSource = source;
}

function getValue(key: string): string | null {
  try { return localStorage.getItem(key); } catch { return null; }
}

function setValue(key: string, value: string): void {
  try { localStorage.setItem(key, value); } catch { /* 统计失败不影响工具操作。 */ }
}

function removeValue(key: string): void {
  try { localStorage.removeItem(key); } catch { /* 统计失败不影响工具操作。 */ }
}

function readFirstSource(owner: string): Source | null {
  const raw = getValue(FIRST_SOURCE);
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

function getOrCreateFirstSource(owner: string, fallback: Source): Source {
  const existing = readFirstSource(owner);
  if (existing) return existing;
  setValue(FIRST_SOURCE, JSON.stringify({ owner, source: fallback }));
  return fallback;
}

function readPracticeDay(): { readonly owner: string; readonly day: string; readonly minutes: PracticeMinutes } | null {
  const raw = getValue(PRACTICE_DAY);
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as { owner?: unknown; day?: unknown; minutes?: unknown } | null;
    if (typeof parsed?.owner === 'string' && typeof parsed.day === 'string'
      && (parsed.minutes === 'lt5' || parsed.minutes === '5to15' || parsed.minutes === '15to30'
        || parsed.minutes === '30to60' || parsed.minutes === 'gte60')) {
      return { owner: parsed.owner, day: parsed.day, minutes: parsed.minutes };
    }
  } catch { /* 忽略损坏记录。 */ }
  return null;
}

export function practiceMinutesBucket(totalSeconds: number): PracticeMinutes {
  if (totalSeconds < 5 * 60) return 'lt5';
  if (totalSeconds < 15 * 60) return '5to15';
  if (totalSeconds < 30 * 60) return '15to30';
  if (totalSeconds < 60 * 60) return '30to60';
  return 'gte60';
}

function currentPracticeSummary(now = Date.now()): { readonly day: string; readonly minutes: PracticeMinutes } | null {
  try {
    const day = practiceSessionDateKey({ at: now });
    const sessions = loadPracticeSessions().sessions.filter(session => practiceSessionDateKey(session) === day);
    const mainSeconds = sessions.reduce((sum, session) => sum + (session.durationSec ?? 0), 0);
    const extraSeconds = practiceSecondsSource?.(now) ?? 0;
    const totalSeconds = mainSeconds + (Number.isFinite(extraSeconds) && extraSeconds > 0 ? extraSeconds : 0);
    if (!sessions.length && totalSeconds <= 0) return null;
    return { day, minutes: practiceMinutesBucket(totalSeconds) };
  } catch {
    return null;
  }
}

function canCollect(): boolean {
  return import.meta.env.PROD && Boolean(SITE_URL && PUBLIC_KEY)
    && typeof window !== 'undefined' && window.location.origin === PRODUCT_ANALYTICS_ORIGIN
    && typeof globalThis.crypto?.randomUUID === 'function';
}

function storedConsent(): string | null {
  const id = canCollect() ? getValue(CONSENT) : null;
  return id && UUID.test(id) ? id : null;
}

function consent(): string | null {
  const existing = storedConsent();
  if (existing) return existing;
  if (!canCollect()) return null;
  try {
    const id = crypto.randomUUID();
    localStorage.setItem(CONSENT, id);
    // 旧版本退出统计时留下的撤回记录不再生效。
    localStorage.removeItem(LEGACY_REVOKE);
    return id;
  } catch {
    return null;
  }
}

function readQueue(): AnalyticsEvent[] {
  const raw = getValue(QUEUE);
  if (!raw) return [];
  try {
    const rows = JSON.parse(raw) as AnalyticsEvent[];
    return Array.isArray(rows) ? rows.filter(row => row && Date.now() - row.at <= EVENT_TTL) : [];
  } catch {
    return [];
  }
}

export function classifyProductEntry(path: string): Entry | null {
  if (path === '/m' || path.startsWith('/m/')) {
    const mPath = path.replace(/\/+$/, '') || '/m';
    if (mPath === '/m') return 'm';
    if (mPath === '/m/score' || mPath.startsWith('/m/score/')) return 'score';
    if (mPath === '/m/editor' || mPath.startsWith('/m/editor/')) return 'editor';
    return 'm';
  }
  if (path === '/') return 'home';
  if (path === '/score' || path === '/edit') return 'editor';
  if (path.startsWith('/score/') || path.startsWith('/edit/')) return 'score';
  if (path === '/help' || path === '/changelog' || /^\/(?:classroom|songs)(?:\/|$)/.test(path)) return 'content';
  return null;
}

export function classifyProductSource(referrer: string, origin: string): Source {
  try {
    const ref = new URL(referrer);
    if (ref.origin === origin || !['https:', 'http:'].includes(ref.protocol)) return 'direct';
    if (/^(?:[a-z]+\.)?(?:google\.[a-z.]+|baidu\.com|bing\.com|duckduckgo\.com|so\.com)$/.test(ref.hostname)) return 'search';
    if (/(?:^|\.)(?:weixin\.qq\.com|xiaohongshu\.com|bilibili\.com|douyin\.com|t\.me|wa\.me)$/.test(ref.hostname)) return 'share';
    return 'external';
  } catch {
    return 'direct';
  }
}

export function setProductAnalyticsRoute(path: string): void {
  route = classifyProductEntry(path);
  observeVisit();
  syncProductPracticeSummary();
}

function queueEvent(
  owner: string,
  event: Omit<AnalyticsEvent, 'id'> & { readonly id?: string },
): string {
  const id = event.id ?? crypto.randomUUID();
  void withBrowserLock('product-analytics-data', async () => {
    if (consent() !== owner) return;
    const rows = [...readQueue(), { ...event, id }].slice(-PRODUCT_ANALYTICS_QUEUE_LIMIT);
    localStorage.setItem(QUEUE, JSON.stringify(rows));
  }).then(scheduleFlush).catch(() => undefined);
  return id;
}

function attachQueuedVisitGeo(owner: string, eventId: string): void {
  void resolveClientGeo().then((geo) => {
    if (!geo || consent() !== owner) return;
    const fields = geoEventFields(geo);
    if (!fields.country_code) return;
    void withBrowserLock('product-analytics-data', async () => {
      if (consent() !== owner) return;
      const rows = readQueue();
      let changed = false;
      const next = rows.map((row) => {
        if (row.id !== eventId || row.kind !== 'visit' || row.country_code) return row;
        changed = true;
        return { ...row, ...fields };
      });
      if (!changed) return;
      localStorage.setItem(QUEUE, JSON.stringify(next));
    }).then(scheduleFlush).catch(() => undefined);
  });
}

function queueVisitEvent(owner: string, event: Omit<AnalyticsEvent, 'id' | 'country_code' | 'region' | 'city'>): void {
  const cachedGeo = getCachedClientGeo();
  const eventId = crypto.randomUUID();
  queueEvent(owner, {
    ...event,
    ...geoEventFields(cachedGeo),
    id: eventId,
  });
  if (!cachedGeo) attachQueuedVisitGeo(owner, eventId);
}

function readStoredVisit(owner: string): Visit | null {
  try {
    const visit = JSON.parse(sessionStorage.getItem(VISIT) ?? 'null') as Visit | null;
    return visit?.owner === owner && UUID.test(visit.id) && Number.isFinite(visit.lastAt) ? visit : null;
  } catch {
    return null;
  }
}

function clearStoredVisit(): void {
  try { sessionStorage.removeItem(VISIT); } catch { /* 会话仍可在当前页面运行。 */ }
}

function observeVisit(inlineTool = false): Visit | null {
  if (!route) return null;
  const owner = consent();
  if (!owner) return null;
  const at = Date.now();
  let visit = activeVisit ?? readStoredVisit(owner);
  if (visit) hasVisited = true;
  if (!visit || visit.owner !== owner || at - visit.lastAt >= PRODUCT_ANALYTICS_VISIT_TIMEOUT_MS) {
    const visitSource = hasVisited ? 'direct' : classifyProductSource(document.referrer, location.origin);
    visit = { owner, id: crypto.randomUUID(), lastAt: at, tool: false };
    queueVisitEvent(owner, {
      kind: 'visit', visit: visit.id, at, entry: route,
      source: visitSource,
      first_source: getOrCreateFirstSource(owner, visitSource),
      version: APP_VERSION,
      device: detectAnalyticsDevice(typeof navigator !== 'undefined' ? navigator.userAgent ?? '' : ''),
    });
    hasVisited = true;
    featuredInVisit.clear();
  }
  activeVisit = visit;
  visit.lastAt = at;
  if (!visit.tool && (inlineTool || route === 'editor' || route === 'score')) {
    visit.tool = true;
    queueEvent(owner, { kind: 'tool', visit: visit.id, at });
  }
  try { sessionStorage.setItem(VISIT, JSON.stringify(visit)); } catch { /* 会话仍可在当前页面运行。 */ }
  return visit;
}

export function beginProductTask(kind: TaskKind, format?: ExportFormat | ShareFormat): ProductAttempt | undefined {
  if (route !== 'editor' && route !== 'score'
    && !(route === 'content' && (kind === 'play' || kind === 'share'))
    && !(route === 'm' && kind === 'recognition')) return undefined;
  const visit = observeVisit(true);
  if (!visit) return undefined;
  syncProductPracticeSummary();
  const attempt = { owner: visit.owner, id: crypto.randomUUID(), visit: visit.id, kind, at: Date.now(), format };
  queueEvent(attempt.owner, { visit: attempt.visit, kind, phase: 'start', attempt: attempt.id, at: attempt.at, format });
  return attempt;
}

export function finishProductTask(
  attempt: ProductAttempt | undefined, phase: 'success' | 'failure' | 'cancel',
  details?: { readonly reason?: Failure; readonly cache?: Cache },
): void {
  if (!attempt || attempt.result) return;
  attempt.result = phase;
  const at = Date.now();
  const seconds = (at - attempt.at) / 1000;
  const duration: Duration = seconds < 2 ? 'lt2' : seconds < 5 ? '2to5' : seconds < 15 ? '5to15' : seconds < 30 ? '15to30' : 'gte30';
  queueEvent(attempt.owner, {
    visit: attempt.visit, attempt: attempt.id, kind: attempt.kind, phase, at, format: attempt.format,
    reason: phase === 'failure' ? details?.reason : undefined,
    duration: attempt.kind === 'recognition' && phase === 'success' ? duration : undefined,
    cache: attempt.kind === 'recognition' ? details?.cache : undefined,
  });
}

export function recordProductRecognitionApplied(attempt: ProductAttempt | undefined): void {
  if (!attempt || attempt.kind !== 'recognition' || attempt.result !== 'success' || attempt.applied) return;
  attempt.applied = true;
  queueEvent(attempt.owner, { kind: 'recognition', phase: 'applied', visit: attempt.visit, attempt: attempt.id, at: Date.now() });
}

/** 记录一次功能使用；同一次访问内按功能去重。 */
export function trackProductFeature(feature: ProductFeature): void {
  if (route === null) return;
  const visit = observeVisit(true);
  if (!visit) return;
  const key = `${visit.id}:${feature}`;
  if (featuredInVisit.has(key)) return;
  featuredInVisit.add(key);
  queueEvent(visit.owner, {
    kind: 'feature', phase: 'seen', visit: visit.id, at: Date.now(), feature,
  });
  syncProductPracticeSummary();
}

/** 按本地练习日上报匿名练习时长分档；同一天档位变化时更新，不上报曲谱与录音内容。 */
export function syncProductPracticeSummary(now = Date.now()): void {
  if (!canCollect() || route === null) return;
  const owner = storedConsent();
  if (!owner) return;
  const summary = currentPracticeSummary(now);
  if (!summary) return;
  const stored = readPracticeDay();
  if (stored && stored.owner === owner && stored.day === summary.day && stored.minutes === summary.minutes) return;
  const visit = observeVisit(false);
  if (!visit) return;
  queueEvent(owner, {
    kind: 'practice', phase: 'seen', visit: visit.id, at: now, minutes: summary.minutes,
  });
  setValue(PRACTICE_DAY, JSON.stringify({ owner, day: summary.day, minutes: summary.minutes }));
}

function scheduleFlush(): void {
  if (timer !== undefined || !canCollect()) return;
  timer = window.setTimeout(() => {
    timer = undefined;
    void flush();
  }, INTERVAL);
}

async function postRpc(name: string, payload: object, signal: AbortSignal, keepalive: boolean): Promise<boolean> {
  try {
    const response = await fetch(SITE_URL + '/rest/v1/rpc/' + name, {
      method: 'POST',
      headers: { apikey: PUBLIC_KEY ?? '', 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      keepalive,
      signal,
    });
    return response.ok;
  } catch {
    return false;
  }
}

async function flush(onLeave = false): Promise<void> {
  if (!canCollect() || !navigator.onLine) return;
  try {
    await withBrowserLock('product-analytics-upload', async () => {
      const owner = storedConsent();
      if (!owner || (!onLeave && Date.now() - Number(getValue(SENT_AT)) < INTERVAL)) return;
      const events = readQueue().slice(0, BATCH_SIZE);
      if (!events.length) return;
      const controller = new AbortController();
      inFlight = controller;
      const deadline = window.setTimeout(() => controller.abort(), 12_000);
      try {
        localStorage.setItem(SENT_AT, String(Date.now()));
        if (!await postRpc('record_product_analytics', { p_browser: owner, p_events: events }, controller.signal, onLeave)) return;
        await withBrowserLock('product-analytics-data', async () => {
          if (storedConsent() !== owner) return;
          const sent = new Set(events.map(event => event.id));
          localStorage.setItem(QUEUE, JSON.stringify(readQueue().filter(event => !sent.has(event.id))));
        });
      } finally {
        window.clearTimeout(deadline);
        inFlight = undefined;
      }
    });
  } catch {
    // 统计失败不得影响工具操作。
  } finally {
    if (!onLeave && readQueue().length) scheduleFlush();
  }
}

export function listenForProductAnalytics(): () => void {
  if (!canCollect()) return () => undefined;
  const onOnline = () => { void flush(); };
  const onPageHide = () => {
    syncProductPracticeSummary();
    void flush(true);
  };
  const onStorage = (event: StorageEvent) => {
    if (event.key !== null && event.key !== CONSENT) return;
    inFlight?.abort();
    activeVisit = null;
    clearClientGeoCache();
    clearStoredVisit();
    removeValue(FIRST_SOURCE);
    removeValue(PRACTICE_DAY);
    featuredInVisit.clear();
  };
  window.addEventListener('online', onOnline);
  window.addEventListener('pagehide', onPageHide);
  window.addEventListener('storage', onStorage);
  syncProductPracticeSummary();
  if (readQueue().length) scheduleFlush();
  return () => {
    window.removeEventListener('online', onOnline);
    window.removeEventListener('pagehide', onPageHide);
    window.removeEventListener('storage', onStorage);
  };
}
