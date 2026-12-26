import { expect, it } from 'vitest';
import { timeSyllable } from '../adapters/audio/solfege-samples';

const markedSample = { offset: 0.04, vowel: 0.14, overlap: 0.05, connectedLead: 0.065, loopStart: 0.46 };

it('唱名连唱时按变调速率定位元音，且只在可用的调度窗口内提前起音', () => {
  const note = { singingTiming: { duration: 0.15, previousDuration: 0.09 } };
  const planned = timeSyllable(markedSample, note, 2, 1, 0.99);
  expect(planned.start).toBeCloseTo(0.99);
  expect(planned.offset + (1 - planned.start) * 2).toBeCloseTo(markedSample.vowel);
  expect(planned.fadeIn).toBeLessThan(0.01);
  expect(timeSyllable(markedSample, note, 1, 1, 0.8).start).toBeCloseTo(0.946);
});

it('句首和休止后把完整字头提前到拍点前，恢复播放从元音持续段进入', () => {
  const note = { singingTiming: { duration: 0.30, previousDuration: 0 } };
  const planned = timeSyllable(markedSample, note, 1, 1, 0.8);
  expect(planned.start).toBeCloseTo(0.9);
  expect(planned.offset).toBeCloseTo(markedSample.offset);
  expect(timeSyllable(markedSample, note, 1, 1, 0.95).start).toBeCloseTo(0.95);
  expect(timeSyllable(markedSample, note, 1, 1, 0.95).offset).toBeCloseTo(0.09);
  expect(timeSyllable(markedSample, { ...note, resumed: true }, 1, 1, 0.8).offset).toBe(markedSample.loopStart);
});
