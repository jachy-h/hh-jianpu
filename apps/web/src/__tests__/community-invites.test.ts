import { describe, expect, it } from 'vitest';
import {
  hashCommunityInvite,
  resolveAvailableCommunityInvites,
} from '../services/communityInvites';

describe('community invites', () => {
  it('normalizes the invite code and computes its SHA-256 hash', async () => {
    await expect(hashCommunityInvite(' NTCK80 ')).resolves.toBe(
      '4e4647da0123c8b750bd8c20d62585715ceb3d24b5470055260e9ec198fb65e1',
    );
  });

  it('maps available hashes back to invite codes in configured order', () => {
    const hashByCode = new Map([
      ['ntck80', '1111111111111111111111111111111111111111111111111111111111111111'],
      ['hywyge', 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa'],
      ['j6bb6v', '3333333333333333333333333333333333333333333333333333333333333333'],
    ]);
    const rows = [
      { code_hash: '3'.repeat(64), available: true },
      { code_hash: '1'.repeat(64), available: false },
      { code_hash: 'A'.repeat(64), available: true },
      { code_hash: 'a'.repeat(64), available: true },
      { code_hash: '4'.repeat(64), available: true },
      { code_hash: 'bad', available: 'true' },
      null,
    ];

    expect(resolveAvailableCommunityInvites(
      ['ntck80', 'hywyge', 'j6bb6v', ' j6bb6v '],
      hashByCode,
      rows,
    )).toEqual(['hywyge', 'j6bb6v']);
  });

  it('returns no codes when nothing is available or the response is malformed', () => {
    const hashByCode = new Map([['ntck80', '1'.repeat(64)]]);
    expect(resolveAvailableCommunityInvites(['ntck80'], hashByCode, [])).toEqual([]);
    expect(resolveAvailableCommunityInvites(
      ['ntck80'],
      hashByCode,
      [{ code_hash: '1'.repeat(64), available: 'true' }],
    )).toEqual([]);
  });
});
