export interface ClientGeo {
  readonly country_code: string;
  readonly region: string | null;
  readonly city: string | null;
}

export interface GeoCacheEntry {
  readonly at: number;
  readonly geo: ClientGeo;
}

const COUNTRY_CODE = /^[A-Z]{2}$/;
const UNKNOWN_COUNTRY_CODES = new Set(['XX', 'T1']);
const GEO_TEXT_MAX_LENGTH = 64;
const CONTROL_CHARACTERS = /[\u0000-\u001f\u007f]/u;

function normalizeCountryCode(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const normalized = value.trim().toUpperCase();
  if (!COUNTRY_CODE.test(normalized) || UNKNOWN_COUNTRY_CODES.has(normalized)) return null;
  return normalized;
}

function normalizeGeoText(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  if (!trimmed || Array.from(trimmed).length > GEO_TEXT_MAX_LENGTH || CONTROL_CHARACTERS.test(trimmed)) {
    return null;
  }
  return trimmed;
}

function isPrivateOrLoopbackIp(ip: string): boolean {
  const lower = ip.toLowerCase();
  if (lower === '::1' || lower === '0.0.0.0' || lower === '::') return true;
  if (lower.startsWith('10.') || lower.startsWith('127.')) return true;
  if (lower.startsWith('192.168.')) return true;
  if (lower.startsWith('169.254.')) return true;
  if (lower.startsWith('fc') || lower.startsWith('fd') || lower.startsWith('fe80:')) return true;
  const mapped = lower.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/);
  if (mapped) return isPrivateOrLoopbackIp(mapped[1] ?? '');
  const octets = lower.match(/^(\d+)\.(\d+)\.(\d+)\.(\d+)$/);
  if (octets) {
    const first = Number(octets[1]);
    const second = Number(octets[2]);
    if (octets.slice(1).some(part => Number(part) > 255)) return true;
    if (first === 172 && second >= 16 && second <= 31) return true;
    return false;
  }
  return false;
}

function isUsableIp(value: string): boolean {
  if (!value || value.length > 64) return false;
  if (!/^[0-9a-fA-F:.]+$/.test(value)) return false;
  if (!value.includes('.') && !value.includes(':')) return false;
  return !isPrivateOrLoopbackIp(value);
}

/** 从 Supabase 请求头读取客户端 IP；优先 Cloudflare 提供的连接 IP。 */
export function clientIpFromHeaders(headers: Headers): string | null {
  const candidates = [
    headers.get('cf-connecting-ip'),
    headers.get('x-real-ip'),
    (headers.get('x-forwarded-for') ?? '').split(',')[0],
  ];
  for (const raw of candidates) {
    const candidate = (raw ?? '').trim().replace(/^\[|\]$/g, '');
    if (isUsableIp(candidate)) return candidate;
  }
  return null;
}

/** 读取请求头中的国家码（Cloudflare 自动提供），作为上游失败时的降级值。 */
export function countryFromHeaders(headers: Headers): string | null {
  return normalizeCountryCode(headers.get('cf-ipcountry'));
}

export function sanitizeClientGeo(input: {
  readonly country?: unknown;
  readonly countryCode?: unknown;
  readonly region?: unknown;
  readonly city?: unknown;
}): ClientGeo | null {
  const countryCode = normalizeCountryCode(input.countryCode ?? input.country);
  if (!countryCode) return null;
  return {
    country_code: countryCode,
    region: normalizeGeoText(input.region),
    city: normalizeGeoText(input.city),
  };
}

export function parseUpstreamGeo(data: unknown): ClientGeo | null {
  if (!data || typeof data !== 'object' || Array.isArray(data)) return null;
  const input = data as Record<string, unknown>;
  if (input.success !== true) return null;
  return sanitizeClientGeo({
    countryCode: input.country_code,
    region: input.region,
    city: input.city,
  });
}

export function clientGeoPayload(geo: ClientGeo | null | undefined): {
  readonly country_code?: string;
  readonly region?: string;
  readonly city?: string;
} {
  if (!geo) return {};
  const countryCode = normalizeCountryCode(geo.country_code);
  if (!countryCode) return {};
  const region = normalizeGeoText(geo.region);
  const city = normalizeGeoText(geo.city);
  return {
    country_code: countryCode,
    ...(region ? { region } : {}),
    ...(city ? { city } : {}),
  };
}

export const GEO_CACHE_TTL_MS = 24 * 60 * 60 * 1000;
export const GEO_CACHE_MAX_ENTRIES = 500;

export function readCachedGeo(
  cache: Map<string, GeoCacheEntry>,
  key: string,
  now: number,
): ClientGeo | null {
  const entry = cache.get(key);
  if (!entry) return null;
  if (now - entry.at >= GEO_CACHE_TTL_MS) {
    cache.delete(key);
    return null;
  }
  return entry.geo;
}

export function writeCachedGeo(
  cache: Map<string, GeoCacheEntry>,
  key: string,
  geo: ClientGeo,
  now: number,
): void {
  if (cache.size >= GEO_CACHE_MAX_ENTRIES && !cache.has(key)) {
    const oldest = cache.keys().next().value;
    if (oldest !== undefined) cache.delete(oldest);
  }
  cache.delete(key);
  cache.set(key, { at: now, geo });
}
