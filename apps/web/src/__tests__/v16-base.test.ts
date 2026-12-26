import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { parse, scheduleNotes } from '@hh-jianpu/core';
import { SCORE_CATEGORIES } from '@hh-jianpu/score-library';
import { timeSyllable } from '../adapters/audio/solfege-samples';
import { selectV16, sustainV16, v16Transition, type V16Sample } from '../adapters/audio/v16';

for (const sex of ['f', 'm']) {
  const file = (ext: string) => readFileSync(new URL('../../public/labs/solfege/v16-' + sex + ext, import.meta.url));
  const zones: V16Sample[] = JSON.parse(file('.json').toString());
  it('V16 ' + sex + ' 长短音覆盖七级，解码范围和循环标记有效', () => {
    const audio = file('.flac');
    expect(audio.subarray(0, 4).toString()).toBe('fLaC');
    expect(audio.length + file('.json').length).toBeLessThan(2500000);
    const duration = (audio.readUIntBE(20, 6) % 2 ** 36) / 24000;
    for (const z of zones) {
      expect(z.vowel).toBeLessThan(z.loopStart);
      expect(z.loopStart).toBeLessThan(z.length);
      expect(z.offset + z.length).toBeLessThan(duration);
    }
    for (let degree = 1; degree <= 7; degree++) {
      for (const quick of [false, true]) {
        expect(zones.filter(z => z.degree === degree && z.quick === quick).length).toBeGreaterThanOrEqual(4);
      }
      const root = (sex === 'f' ? 60 : 48) + [0, 2, 4, 5, 7, 9, 11][degree - 1];
      expect(selectV16(zones, degree, root, .18)?.quick).toBe(true);
      expect(selectV16(zones, degree, root, 1.4)?.quick).toBe(false);
    }
  });
  it('V16 ' + sex + ' 曲库全部发声事件可按首调唱名匹配', () => {
    for (const item of SCORE_CATEGORIES.flatMap(c => c.scores)) {
      const { score, errors } = parse(item.source);
      expect(errors).toEqual([]);
      const events = scheduleNotes(score!).filter(e => e.frequency !== null);
      expect(events.length).toBeGreaterThan(0);
      for (const e of events) {
        const degree = e.note.type === 'note' ? e.note.pitch : e.continuationScaleDegree;
        const pitch = (sex === 'f' ? 69 : 57) + 12 * Math.log2(e.frequency! / 440);
        const sample = selectV16(zones, degree ?? 0, pitch, e.duration);
        expect(sample, item.name).toBeDefined();
        expect(sample?.degree).toBe(degree);
        expect(Number.isFinite(2 ** ((pitch - sample!.root + sample!.tune) / 12))).toBe(true);
      }
    }
  });
}

it('V16 连唱限制字头叠加，快音与极端变调仍对齐元音', () => {
  const sample = { offset: 0, vowel: 0.115, loopStart: 0.5, connectedLead: 0.055, overlap: 0.05 };
  for (const rate of [0.5, 1, 2, 4]) {
    for (const previousDuration of [0.045, 0.5]) {
      const note = { singingTiming: { duration: 0.1, previousDuration } };
      const { start, offset, fadeIn } = timeSyllable(sample, note, rate, 1, 0.8);
      const lead = 1 - start;
      expect(lead).toBeCloseTo(Math.min(0.055, previousDuration * 0.6, sample.vowel / rate));
      expect(offset + lead * rate).toBeCloseTo(sample.vowel);
      expect(fadeIn).toBeCloseTo(lead * 0.9);
    }
  }
});

it('V16 浊音按音程方向衔接，同音、清辅音及极短音不滑音', () => {
  expect(v16Transition(2, 2, 0.055, 0.5)).toBeCloseTo(0.56);
  expect(v16Transition(-24, 6, 0.055, 0.5)).toBe(-0.65);
  expect(v16Transition(0, 2, 0.055, 0.5)).toBe(0);
  expect(v16Transition(2, 7, 0.075, 0.5)).toBe(0);
  expect(v16Transition(2, 3, 0.055, 0.04)).toBe(0);
});

it('V16 长音变化限制在九音分内并回到校准音高', () => {
  const points: number[] = [];
  const record = (rate: number) => points.push(rate);
  const param = { setValueAtTime: record, linearRampToValueAtTime: record };
  sustainV16(param, 2, 1, 0.3);
  expect(points).toHaveLength(0);
  sustainV16(param, 2, 1, 4);
  expect(points.length).toBeGreaterThan(10);
  expect(points.every(rate => Math.abs(1200 * Math.log2(rate / 2)) <= 9)).toBe(true);
  expect(points[points.length - 1]).toBe(2);
});
