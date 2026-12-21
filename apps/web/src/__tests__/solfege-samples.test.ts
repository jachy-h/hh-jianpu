import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { readJpw } from '../adapters/audio/jpw';
import { prepareSyllable, selectSyllable } from '../adapters/audio/solfege-samples';

it.each(['jennifer', 'chengu'])('%s 真人采样覆盖七级，变调保留唱名，循环无静音', name => {
  const file = readFileSync(new URL('../../public/labs/solfege/solfege-' + name + '.sf2', import.meta.url));
  const zones = readJpw(Uint8Array.from(file).buffer, 0);
  const keys = [0, 2, 4, 5, 7, 9, 11];
  for (const [i, key] of keys.entries()) {
    for (const pitch of [30, 60 + key, 67 + key, 96]) {
      const zone = selectSyllable(zones, i + 1, pitch)!;
      expect(zone.root % 12).toBe(key);
      if (pitch === 60 + key) expect(zone.root).toBe(pitch);
    }
  }
  for (const zone of zones.filter(z => keys.includes(z.root % 12))) {
    const { samples, loopStart, rate, gain } = prepareSyllable(zone);
    const start = Math.round(loopStart * rate);
    expect(samples[samples.length - 1]).toBe(samples[start - 1]);
    expect(samples.slice(start).some(v => Math.abs(v * gain) > 0.01)).toBe(true);
  }
});
