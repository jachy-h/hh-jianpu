import { PRODUCT_ANALYTICS_ORIGIN } from '../productAnalyticsConfig';
import { isUsageStatsEnabled } from './communityUsageStats';

export interface ClientGeo {
  readonly country_code: string;
  readonly region?: string;
  readonly city?: string;
}

interface GeoCacheValue {
  readonly at: number;
  readonly geo: ClientGeo;
}

export const CLIENT_GEO_CACHE_KEY = 'hh-jianpu:client-geo';
export const CLIENT_GEO_CACHE_TTL_MS = 30 * 60 * 1000;
export const CLIENT_GEO_TIMEOUT_MS = 1500;

const SITE_URL = import.meta.env.VITE_SUPABASE_URL?.trim();
const PUBLIC_KEY = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY?.trim();
const COUNTRY_CODE = /^[A-Z]{2}$/;
const UNKNOWN_COUNTRY_CODES = new Set(['XX', 'T1']);
const GEO_TEXT_MAX_LENGTH = 64;

function hasControlCharacters(value: string): boolean {
  for (let index = 0; index < value.length; index += 1) {
    const code = value.charCodeAt(index);
    if (code <= 0x1f || code === 0x7f) return true;
  }
  return false;
}

let memory: GeoCacheValue | null = null;
let inflight: Promise<ClientGeo | null> | null = null;
let activeController: AbortController | null = null;

function normalizeCountryCode(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const normalized = value.trim().toUpperCase();
  if (!COUNTRY_CODE.test(normalized) || UNKNOWN_COUNTRY_CODES.has(normalized)) return null;
  return normalized;
}

function normalizeGeoText(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  if (!trimmed || Array.from(trimmed).length > GEO_TEXT_MAX_LENGTH || hasControlCharacters(trimmed)) {
    return null;
  }
  return trimmed;
}

export function normalizeClientGeo(value: unknown): ClientGeo | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const input = value as Record<string, unknown>;
  const countryCode = normalizeCountryCode(input.country_code ?? input.countryCode);
  if (!countryCode) return null;
  const region = normalizeGeoText(input.region);
  const city = normalizeGeoText(input.city);
  return {
    country_code: countryCode,
    ...(region ? { region } : {}),
    ...(city ? { city } : {}),
  };
}

export function geoEventFields(geo: ClientGeo | null | undefined): {
  readonly country_code?: string;
  readonly region?: string;
  readonly city?: string;
} {
  if (!geo) return {};
  const normalized = normalizeClientGeo(geo);
  if (!normalized) return {};
  return {
    country_code: normalized.country_code,
    ...(normalized.region ? { region: normalized.region } : {}),
    ...(normalized.city ? { city: normalized.city } : {}),
  };
}

export function canLookupClientGeo(): boolean {
  return import.meta.env.PROD && Boolean(SITE_URL && PUBLIC_KEY)
    && typeof window !== 'undefined' && window.location.origin === PRODUCT_ANALYTICS_ORIGIN
    && isUsageStatsEnabled();
}

function readStoredGeo(now: number): GeoCacheValue | null {
  try {
    const raw = sessionStorage.getItem(CLIENT_GEO_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<GeoCacheValue> | null;
    if (!parsed || typeof parsed.at !== 'number' || !Number.isFinite(parsed.at)) return null;
    if (now - parsed.at < 0 || now - parsed.at >= CLIENT_GEO_CACHE_TTL_MS) {
      sessionStorage.removeItem(CLIENT_GEO_CACHE_KEY);
      return null;
    }
    const geo = normalizeClientGeo(parsed.geo);
    if (!geo) {
      sessionStorage.removeItem(CLIENT_GEO_CACHE_KEY);
      return null;
    }
    return { at: parsed.at, geo };
  } catch {
    return null;
  }
}

function writeStoredGeo(geo: ClientGeo, now: number): void {
  memory = { at: now, geo };
  try {
    sessionStorage.setItem(CLIENT_GEO_CACHE_KEY, JSON.stringify({ at: now, geo }));
  } catch {
    // 会话缓存不可用时仅保留内存缓存。
  }
}

/** 同步读取当前会话缓存的地理信息，不发起网络请求。 */
export function getCachedClientGeo(now = Date.now()): ClientGeo | null {
  if (memory && now - memory.at >= 0 && now - memory.at < CLIENT_GEO_CACHE_TTL_MS) return memory.geo;
  memory = null;
  const stored = readStoredGeo(now);
  if (stored) memory = stored;
  return stored?.geo ?? null;
}

export function clearClientGeoCache(): void {
  memory = null;
  inflight = null;
  activeController?.abort();
  activeController = null;
  try {
    sessionStorage.removeItem(CLIENT_GEO_CACHE_KEY);
  } catch {
    // 忽略存储不可用。
  }
}

/** 通过 Supabase Edge Function 解析当前访问者的 IP 归属地；只返回国家/省/市，不含原始 IP。 */
export function resolveClientGeo(): Promise<ClientGeo | null> {
  const cached = getCachedClientGeo();
  if (cached) return Promise.resolve(cached);
  if (inflight) return inflight;
  if (!canLookupClientGeo()) return Promise.resolve(null);
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return Promise.resolve(null);

  const controller = new AbortController();
  activeController = controller;
  const timeout = typeof window !== 'undefined' && typeof window.setTimeout === 'function'
    ? window.setTimeout(() => controller.abort(), CLIENT_GEO_TIMEOUT_MS)
    : undefined;
  const pending = (async () => {
    try {
      const response = await fetch(`${SITE_URL}/functions/v1/analytics-geo`, {
        method: 'POST',
        headers: {
          apikey: PUBLIC_KEY ?? '',
          Authorization: `Bearer ${PUBLIC_KEY ?? ''}`,
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        body: '{}',
        signal: controller.signal,
      });
      if (!response.ok) return null;
      const geo = normalizeClientGeo(await response.json());
      if (!geo) return null;
      writeStoredGeo(geo, Date.now());
      return geo;
    } catch {
      return null;
    } finally {
      if (timeout !== undefined && typeof window !== 'undefined' && typeof window.clearTimeout === 'function') {
        window.clearTimeout(timeout);
      }
      if (activeController === controller) activeController = null;
    }
  })();
  inflight = pending;
  void pending.then(() => {
    if (inflight === pending) inflight = null;
  });
  return pending;
}
