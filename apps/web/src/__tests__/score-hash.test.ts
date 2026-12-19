import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { scoreSourceHash, sha256Hex } from '../services/scoreHash';

const nodeSha256 = (value: string) => createHash('sha256').update(value, 'utf8').digest('hex');

describe('完整源码 SHA-256 摘要', () => {
  it('matches standard vectors and Node SHA-256 for UTF-8 text', () => {
    expect(sha256Hex('')).toBe('e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855');
    expect(sha256Hex('abc')).toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
    for (const sample of [
      '1 2 3 4 |',
      '标题：茉莉花\nQ 1 2 3 4 |',
      '🎵 简谱 😀',
      'a'.repeat(200),
    ]) {
      expect(sha256Hex(sample)).toBe(nodeSha256(sample));
    }
  });

  it('treats embedded title, spaces, and newline style as part of the source identity', () => {
    const base = '标题：春风\nQ 1 2 3 4 |';
    expect(scoreSourceHash(base)).toBe(nodeSha256(base));
    expect(scoreSourceHash(base)).not.toBe(scoreSourceHash('标题：春雨\nQ 1 2 3 4 |'));
    expect(scoreSourceHash(base)).not.toBe(scoreSourceHash('标题：春风\nQ 1  2 3 4 |'));
    expect(scoreSourceHash(base)).not.toBe(scoreSourceHash('标题：春风\r\nQ 1 2 3 4 |'));
    expect(scoreSourceHash(base)).not.toBe(scoreSourceHash(`${base}\n`));
  });
});
