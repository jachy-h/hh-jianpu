import assert from 'node:assert/strict';
import test from 'node:test';
import {
  COMMUNITY_DEFAULT_NICKNAME_PREFIX,
  createDefaultCommunityNickname,
  isValidCommunityNickname,
} from './nickname.ts';

test('generates default nickname with base36 timestamp and random parts without 0. prefix', () => {
  const now = 1700000000000;
  const random = () => 0.123456789;
  const nickname = createDefaultCommunityNickname(now, random);
  assert.equal(
    nickname,
    `${COMMUNITY_DEFAULT_NICKNAME_PREFIX}${now.toString(36)}${random().toString(36).slice(2)}`,
  );
  assert.equal(nickname.startsWith('社区乐友'), true);
  assert.equal(nickname.includes('.'), false);
  assert.equal(Array.from(nickname).length <= 32, true);
  assert.equal(isValidCommunityNickname(nickname), true);
});

test('generates different default nicknames for different time and random values', () => {
  const first = createDefaultCommunityNickname(1700000000000, () => 0.5);
  const second = createDefaultCommunityNickname(1700000000001, () => 0.5);
  const third = createDefaultCommunityNickname(1700000000000, () => 0.6);
  assert.notEqual(first, second);
  assert.notEqual(first, third);
  assert.notEqual(second, third);
});

test('falls back to 0 when the random fraction is empty', () => {
  const now = 1700000000000;
  assert.equal(
    createDefaultCommunityNickname(now, () => 0),
    `${COMMUNITY_DEFAULT_NICKNAME_PREFIX}${now.toString(36)}0`,
  );
});

test('validates community nicknames', () => {
  assert.equal(isValidCommunityNickname('社区乐友abc'), true);
  assert.equal(isValidCommunityNickname(' 合法昵称 '), true);
  assert.equal(isValidCommunityNickname('长'.repeat(32)), true);
  for (const invalid of [
    '',
    '   ',
    '长'.repeat(33),
    '昵称\n换行',
    '\n昵称',
    '昵称\u0007',
    `昵称${String.fromCharCode(8232)}`,
    `昵称${String.fromCharCode(8233)}`,
  ]) {
    assert.equal(isValidCommunityNickname(invalid), false, JSON.stringify(invalid));
  }
});
