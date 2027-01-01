import {
  clientGeoPayload,
  clientIpFromHeaders,
  countryFromHeaders,
  parseUpstreamGeo,
  readCachedGeo,
  writeCachedGeo,
  type ClientGeo,
  type GeoCacheEntry,
} from './geo.ts';

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info, x-supabase-api-version',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Cache-Control': 'no-store',
};
const encoder = new TextEncoder();
const geoCache = new Map<string, GeoCacheEntry>();

function reply(geo: ClientGeo | null) {
  return Response.json(clientGeoPayload(geo), { status: 200, headers: cors });
}

async function cacheKey(ip: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', encoder.encode(`hh-jianpu:analytics-geo:v1:${ip}`));
  return Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('');
}

async function lookupUpstream(ip: string): Promise<ClientGeo | null> {
  try {
    const response = await fetch(
      `https://ipwho.is/${encodeURIComponent(ip)}?fields=success,country_code,region,city`,
      {
        signal: AbortSignal.timeout(2500),
        headers: { Accept: 'application/json' },
      },
    );
    if (!response.ok) return null;
    return parseUpstreamGeo(await response.json());
  } catch {
    return null;
  }
}

Deno.serve(async (request) => {
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
  if (request.method !== 'GET' && request.method !== 'POST') {
    return Response.json({ code: 'method_not_allowed' }, { status: 405, headers: cors });
  }

  const ip = clientIpFromHeaders(request.headers);
  const headerCountry = countryFromHeaders(request.headers);
  if (!ip) return reply(headerCountry ? { country_code: headerCountry, region: null, city: null } : null);

  const key = await cacheKey(ip);
  const now = Date.now();
  const cached = readCachedGeo(geoCache, key, now);
  if (cached) return reply(cached);

  const upstream = await lookupUpstream(ip);
  const geo = upstream ?? (headerCountry ? { country_code: headerCountry, region: null, city: null } : null);
  if (upstream) writeCachedGeo(geoCache, key, upstream, now);
  return reply(geo);
});
