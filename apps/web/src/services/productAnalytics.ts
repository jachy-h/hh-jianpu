import {
  PRODUCT_ANALYTICS_BATCH_INTERVAL_MS as INTERVAL,
  PRODUCT_ANALYTICS_BATCH_SIZE as BATCH_SIZE,
  PRODUCT_ANALYTICS_EVENT_TTL_MS as EVENT_TTL,
  PRODUCT_ANALYTICS_ORIGIN,
  PRODUCT_ANALYTICS_QUEUE_LIMIT,
  PRODUCT_ANALYTICS_VISIT_TIMEOUT_MS,
} from '../productAnalyticsConfig';
import { withBrowserLock } from './browserLock';

const SITE_URL = import.meta.env.VITE_SUPABASE_URL?.trim();
const PUBLIC_KEY = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY?.trim();
const PREFIX = 'hh-jianpu:product-analytics:';
const CONSENT = PREFIX + 'consent';
const REVOKE = PREFIX + 'revoke';
const QUEUE = PREFIX + 'queue';
const SENT_AT = PREFIX + 'sent-at';
const VISIT = PREFIX + 'visit';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

type Entry = 'home' | 'editor' | 'score' | 'content';
type Source = 'search' | 'share' | 'external' | 'direct';
type Feature = 'play' | 'save' | 'recognition' | 'export';
type Failure = 'invalid_score' | 'audio' | 'storage' | 'duplicate' | 'invalid_image' | 'model' | 'timeout' | 'processing' | 'generation';
type ExportFormat = 'png' | 'pdf' | 'text' | 'print';
type Cache = 'warm' | 'cold' | 'unknown';
type Duration = 'lt2' | '2to5' | '5to15' | '15to30' | 'gte30';

interface AnalyticsEvent {
  readonly id: string;
  readonly at: number;
  readonly visit: string;
  readonly kind: 'visit' | 'tool' | Feature;
  readonly phase?: 'start' | 'success' | 'failure' | 'cancel' | 'applied';
  readonly attempt?: string;
  readonly entry?: Entry;
  readonly source?: Source;
  readonly device?: 'mobile' | 'desktop';
  readonly reason?: Failure;
  readonly cache?: Cache;
  readonly duration?: Duration;
  readonly format?: ExportFormat;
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
  readonly kind: Feature;
  readonly at: number;
  readonly format?: ExportFormat;
  result?: 'success' | 'failure' | 'cancel';
  applied?: boolean;
}

let route: Entry | null = null;
let activeVisit: Visit | null = null;
let hasVisited = false;
let timer: number | undefined;
let inFlight: AbortController | undefined;
const preferenceListeners = new Set<() => void>();

function getValue(key: string): string | null {
  try { return localStorage.getItem(key); } catch { return null; }
}

function canCollect(): boolean {
  return import.meta.env.PROD && Boolean(SITE_URL && PUBLIC_KEY)
    && typeof window !== 'undefined' && window.location.origin === PRODUCT_ANALYTICS_ORIGIN
    && typeof globalThis.crypto?.randomUUID === 'function';
}

function consent(): string | null {
  const id = canCollect() ? getValue(CONSENT) : null;
  return id && UUID.test(id) && !revokedIds().includes(id) ? id : null;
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

function revokedIds(): string[] {
  return (getValue(REVOKE) ?? '').split(',').filter(id => UUID.test(id));
}

export function getProductAnalyticsPreference(): 'on' | 'off' | 'withdrawing' | 'unavailable' {
  if (!canCollect()) return 'unavailable';
  if (consent()) return 'on';
  return revokedIds().length ? 'withdrawing' : 'off';
}

export function subscribeProductAnalyticsPreference(listener: () => void): () => void {
  preferenceListeners.add(listener);
  return () => { preferenceListeners.delete(listener); };
}

function notifyPreference(): void {
  for (const listener of preferenceListeners) listener();
}

export async function setProductAnalyticsPreference(enabled: boolean): Promise<boolean> {
  if (!canCollect()) return false;
  try {
    await withBrowserLock('product-analytics-data', async () => {
      const id = consent();
      if (enabled && !id) {
        localStorage.setItem(CONSENT, crypto.randomUUID());
        activeVisit = null;
      } else if (!enabled && id) {
        localStorage.setItem(REVOKE, [...revokedIds(), id].join(','));
        localStorage.removeItem(CONSENT);
        localStorage.removeItem(QUEUE);
        localStorage.removeItem(SENT_AT);
        clearStoredVisit();
        activeVisit = null;
        inFlight?.abort();
      }
    });
  } catch {
    return false;
  }
  notifyPreference();
  if (enabled) observeVisit();
  if (revokedIds().length) void flush();
  return true;
}

export function classifyProductEntry(path: string): Entry | null {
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
}

function queueEvent(owner: string, event: Omit<AnalyticsEvent, 'id'>): void {
  void withBrowserLock('product-analytics-data', async () => {
    if (consent() !== owner) return;
    const rows = [...readQueue(), { ...event, id: crypto.randomUUID() }].slice(-PRODUCT_ANALYTICS_QUEUE_LIMIT);
    localStorage.setItem(QUEUE, JSON.stringify(rows));
  }).then(scheduleFlush).catch(() => undefined);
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
  const owner = consent();
  if (!route || !owner) return null;
  const at = Date.now();
  let visit = activeVisit ?? readStoredVisit(owner);
  if (visit) hasVisited = true;
  if (!visit || visit.owner !== owner || at - visit.lastAt >= PRODUCT_ANALYTICS_VISIT_TIMEOUT_MS) {
    visit = { owner, id: crypto.randomUUID(), lastAt: at, tool: false };
    queueEvent(owner, {
      kind: 'visit', visit: visit.id, at, entry: route,
      source: hasVisited ? 'direct' : classifyProductSource(document.referrer, location.origin),
      device: window.matchMedia('(pointer: coarse)').matches ? 'mobile' : 'desktop',
    });
    hasVisited = true;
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

export function beginProductTask(kind: Feature, format?: ExportFormat): ProductAttempt | undefined {
  if (route !== 'editor' && route !== 'score' && !(route === 'content' && kind === 'play')) return undefined;
  const visit = observeVisit(true);
  if (!visit) return undefined;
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

function scheduleFlush(): void {
  if (timer !== undefined || !canCollect() || (!consent() && !revokedIds().length)) return;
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
      for (const id of revokedIds()) {
        if (!await postRpc('revoke_product_analytics', { p_browser: id }, AbortSignal.timeout(12_000), onLeave)) break;
        await withBrowserLock('product-analytics-data', async () => {
          const rest = revokedIds().filter(value => value !== id);
          if (rest.length) localStorage.setItem(REVOKE, rest.join(','));
          else localStorage.removeItem(REVOKE);
        });
        notifyPreference();
        if (onLeave) return;
      }
      const owner = consent();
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
          if (consent() !== owner) return;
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
    if (!onLeave && (readQueue().length || revokedIds().length)) scheduleFlush();
  }
}

export function listenForProductAnalytics(): () => void {
  if (!canCollect()) return () => undefined;
  const onOnline = () => { void flush(); };
  const onPageHide = () => { void flush(true); };
  const onStorage = (event: StorageEvent) => {
    if (event.key !== null && event.key !== CONSENT && event.key !== REVOKE) return;
    if (!consent()) {
      inFlight?.abort();
      activeVisit = null;
      clearStoredVisit();
    }
    notifyPreference();
    if (revokedIds().length) scheduleFlush();
  };
  window.addEventListener('online', onOnline);
  window.addEventListener('pagehide', onPageHide);
  window.addEventListener('storage', onStorage);
  if (revokedIds().length || (consent() && readQueue().length)) scheduleFlush();
  return () => {
    window.removeEventListener('online', onOnline);
    window.removeEventListener('pagehide', onPageHide);
    window.removeEventListener('storage', onStorage);
  };
}
