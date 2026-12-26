import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { selectV16Pair, type V16Pair } from '../adapters/audio/v16';

for (const sex of ['f', 'm']) {
  it('V16 ' + sex + ' 覆盖 49 种唱名组合，保留时长和音程限制', () => {
    const file = (name: string) => readFileSync(new URL('../../public/labs/solfege/' + name, import.meta.url));
    const base = 'v16-' + sex + '-pairs';
    const audio = file(base + '.flac');
    const index = file(base + '.json');
    const pairs: V16Pair[] = JSON.parse(index.toString());
    const bytes = audio.length + index.length + file('v16-' + sex + '.flac').length + file('v16-' + sex + '.json').length;
    expect(bytes).toBeLessThan(5000000);
    expect(audio.subarray(0, 4).toString()).toBe('fLaC');
    const duration = (audio.readUIntBE(20, 6) % 2 ** 36) / 24000;
    for (let from = 1; from <= 7; from++) {
      for (let to = 1; to <= 7; to++) {
        expect(pairs.some(p => p.previousDegree === from && p.degree === to)).toBe(true);
      }
    }
    for (const p of pairs) {
      expect(p.offset + p.length).toBeLessThan(duration);
      expect(p.lead).toBeGreaterThanOrEqual(.045);
      expect(p.lead).toBeLessThan(p.vowel);
      const pick = (interval: number, length: number) =>
        selectV16Pair(pairs, p.previousDegree, interval, p.degree, p.root, length);
      expect(pick(p.interval, .25)).toBe(p);
      expect(pick(p.interval, 4)).toBeUndefined();
      if (p.sustainStart !== undefined) {
        expect(p.sustainStart).toBeGreaterThan(p.vowel);
        expect(p.length - p.sustainStart).toBeGreaterThanOrEqual(.359);
        expect(pick(p.interval, 1)).toBeDefined();
      }
      expect(pick(p.interval + .5, .25)).toBeUndefined();
    }
  });
}
