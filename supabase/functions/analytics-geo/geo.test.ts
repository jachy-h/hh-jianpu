import assert from 'node:assert/strict';
import test from 'node:test';
import {
  clientGeoPayload,
  clientIpFromHeaders,
  countryFromHeaders,
  parseUpstreamGeo,
  readCachedGeo,
  sanitizeClientGeo,
  writeCachedGeo,
  type GeoCacheEntry,
} from './geo.ts';

test('从 Supabase 请求头读取客户端 IP 并忽略私有地址', () => {
  assert.equal(clientIpFromHeaders(new Headers({ 'cf-connecting-ip': '203.0.113.7' })), '203.0.113.7');
  assert.equal(
    clientIpFromHeaders(new Headers({ 'x-forwarded-for': '203.0.113.7, 10.0.0.2' })),
    '203.0.113.7',
  );
  assert.equal(clientIpFromHeaders(new Headers({ 'x-forwarded-for': '127.0.0.1, ::1' })), null);
  assert.equal(clientIpFromHeaders(new Headers({ 'cf-connecting-ip': '2001:db8::1' })), '2001:db8::1');
  assert.equal(clientIpFromHeaders(new Headers()), null);
});

test('读取请求头国家码并拒绝未知值', () => {
  assert.equal(countryFromHeaders(new Headers({ 'cf-ipcountry': 'cn' })), 'CN');
  assert.equal(countryFromHeaders(new Headers({ 'cf-ipcountry': 'XX' })), null);
  assert.equal(countryFromHeaders(new Headers()), null);
});

test('清洗上游地理响应与字段', () => {
  assert.deepEqual(
    parseUpstreamGeo({ success: true, country_code: 'cn', region: ' Guangdong ', city: 'Shenzhen' }),
    { country_code: 'CN', region: 'Guangdong', city: 'Shenzhen' },
  );
  assert.equal(parseUpstreamGeo({ success: false, message: 'reserved range' }), null);
  assert.equal(parseUpstreamGeo({ success: true, country_code: 'CHN' }), null);
  assert.deepEqual(
    sanitizeClientGeo({ countryCode: 'US', region: 'A\u0000B', city: 'x'.repeat(65) }),
    { country_code: 'US', region: null, city: null },
  );
  assert.deepEqual(clientGeoPayload({ country_code: 'CN', region: null, city: 'Shenzhen' }), {
    country_code: 'CN',
    city: 'Shenzhen',
  });
  assert.deepEqual(clientGeoPayload(null), {});
});

test('按 IP 哈希缓存地理结果并遵守 TTL 和容量上限', () => {
  const cache = new Map<string, GeoCacheEntry>();
  const geo = { country_code: 'CN', region: 'Guangdong', city: 'Shenzhen' };
  writeCachedGeo(cache, 'a', geo, 1000);
  assert.deepEqual(readCachedGeo(cache, 'a', 1000), geo);
  assert.equal(readCachedGeo(cache, 'a', 1000 + 24 * 60 * 60 * 1000), null);
  for (let i = 0; i < 501; i += 1) writeCachedGeo(cache, `k${i}`, geo, 1000);
  assert.equal(cache.size, 500);
  assert.equal(cache.has('k0'), false);
});
