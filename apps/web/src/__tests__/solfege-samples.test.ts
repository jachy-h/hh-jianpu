import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { readJpw } from '../adapters/audio/jpw';
import { prepareSyllable, selectSyllable, timeSyllable } from '../adapters/audio/solfege-samples';

it.each(['jennifer', 'chengu', 'v13'])('%s 唱名采样覆盖七级，变调保留唱名，循环无静音', name => {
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

const markedSample = { offset: 0.04, vowel: 0.14, overlap: 0.016, loopStart: 0.46 };

it('唱名连唱时按变调速率定位元音，且只在可用的调度窗口内提前起音', () => {
  const note = { singingTiming: { duration: 0.15, previousDuration: 0.09 } };
  const planned = timeSyllable(markedSample, note, 2, 1, 0.99);
  expect(planned.start).toBeCloseTo(0.99);
  expect(planned.offset + (1 - planned.start) * 2).toBeCloseTo(markedSample.vowel);
  expect(planned.fadeIn).toBeLessThan(0.01);
  expect(timeSyllable(markedSample, note, 1, 1, 0.8).start).toBeCloseTo(0.97);
});

it('休止后和短顿音只在拍点起声，恢复播放从元音持续段进入', () => {
  const note = { singingTiming: { duration: 0.030, previousDuration: 0 } };
  const planned = timeSyllable(markedSample, note, 1, 1, 0.8);
  expect(planned.start).toBe(1);
  expect(markedSample.vowel - planned.offset).toBeLessThan(0.011);
  expect(timeSyllable(markedSample, { ...note, resumed: true }, 1, 1, 0.8).offset).toBe(markedSample.loopStart);
});
