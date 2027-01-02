import assert from 'node:assert/strict';
import test from 'node:test';
import {
  clientIpFromHeaders,
  createInternalCommunityUsername,
  hashRateLimitKey,
  isValidCommunityEmail,
  isValidCommunityPassword,
  isValidCommunityUsername,
  normalizeCommunityEmail,
  rateLimitWindow,
} from './communityAuth.ts';

test('normalizes and validates real community emails', () => {
  assert.equal(normalizeCommunityEmail('  User.Name@Example.COM '), 'user.name@example.com');
  assert.equal(isValidCommunityEmail('user@example.com'), true);
  assert.equal(isValidCommunityEmail('User.Name@Example.CO.UK'), true);
  for (const invalid of [
    '',
    'no-at',
    'user@',
    '@example.com',
    'user@localhost',
    'user@community.hh-jianpu.invalid',
    'user@community.hh-jianpu.invalid ',
    'user name@example.com',
    `${'a'.repeat(65)}@example.com`,
    `user@${'a'.repeat(250)}.com`,
    'user\n@example.com',
    'user@exam\u2028ple.com',
  ]) {
    assert.equal(isValidCommunityEmail(invalid), false, JSON.stringify(invalid));
  }
});

test('validates password length in characters and UTF-8 bytes', () => {
  assert.equal(isValidCommunityPassword('password123'), true);
  assert.equal(isValidCommunityPassword('密码密码密码密码密码'), true);
  assert.equal(isValidCommunityPassword('short'), false);
  assert.equal(isValidCommunityPassword('密码'.repeat(13)), false);
  assert.equal(isValidCommunityPassword('password\n123'), false);
  assert.equal(isValidCommunityPassword(123), false);
});

test('validates legacy usernames and generates internal usernames', () => {
  assert.equal(isValidCommunityUsername('player_1'), true);
  assert.equal(isValidCommunityUsername('ab'), false);
  assert.equal(isValidCommunityUsername('用户'), false);
  const username = createInternalCommunityUsername(() => new Uint8Array(11).fill(0xab));
  assert.equal(username, `u${'ab'.repeat(11)}`);
  assert.equal(isValidCommunityUsername(username), true);
  assert.equal(username.length <= 24, true);
});

test('reads client IP and hashes rate limit keys without exposing raw values', async () => {
  assert.equal(clientIpFromHeaders(new Headers({ 'cf-connecting-ip': '203.0.113.7' })), '203.0.113.7');
  assert.equal(clientIpFromHeaders(new Headers({ 'x-forwarded-for': '203.0.113.8, 10.0.0.2' })), '203.0.113.8');
  assert.equal(clientIpFromHeaders(new Headers({ 'x-forwarded-for': '127.0.0.1' })), null);
  const hash = await hashRateLimitKey('register_ip', '203.0.113.7');
  assert.match(hash, /^[0-9a-f]{64}$/);
  assert.equal((await hashRateLimitKey('register_ip', '203.0.113.7')), hash);
  assert.notEqual((await hashRateLimitKey('register_ip', '203.0.113.8')), hash);
  assert.notEqual((await hashRateLimitKey('update_email_ip', '203.0.113.7')), hash);
});

test('computes hourly and daily UTC windows', () => {
  const now = Date.UTC(2027, 0, 10, 12, 34, 56);
  assert.equal(rateLimitWindow(now, 'hour'), '2027-01-10T12:00:00.000Z');
  assert.equal(rateLimitWindow(now, 'day'), '2027-01-10T00:00:00.000Z');
});
