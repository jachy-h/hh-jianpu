import assert from 'node:assert/strict';
import test from 'node:test';
import { isValidCommunityInvite, normalizeCommunityInvite } from './invite.ts';

test('normalizes invite codes by trimming and lowercasing', () => {
  const code = normalizeCommunityInvite('  AbC234 \n');
  assert.equal(code, 'abc234');
  assert.equal(isValidCommunityInvite(code), true);
});

test('accepts six-character Crockford Base32 codes', () => {
  for (const code of ['000000', 'abcdef', 'ghjkmn', 'pqrstv', 'wxyz29']) {
    assert.equal(isValidCommunityInvite(code), true, code);
  }
});

test('rejects old 32-character codes, ambiguous letters, and invalid lengths', () => {
  for (const code of [
    '0123456789abcdef0123456789abcdef',
    'abcde',
    'abcdefg',
    'abcdei',
    'abcdel',
    'abcdeo',
    'abcdeu',
    'abcde-',
    '',
  ]) {
    assert.equal(isValidCommunityInvite(code), false, code);
  }
});
