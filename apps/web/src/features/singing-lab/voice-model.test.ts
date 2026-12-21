import { describe, expect, it } from 'vitest';
import { parse, scheduleNotes, selectMeasureSegment } from '@hh-jianpu/core';
import { SINGING_SAMPLE } from './config';
import { phonemesForDegree, SINGING_VOICES, syllableForDegree, vocalSpectrum } from './voice-model';

describe('唱谱合成人声', () => {
  it('按记谱音级唱七个唱名，变调、变音和移八度只改变基频', () => {
    expect([1, 2, 3, 4, 5, 6, 7].map(syllableForDegree)).toEqual(['do', 're', 'mi', 'fa', 'sol', 'la', 'si']);
    const { score, errors } = parse("---\n调号：D\n拍号：4/4\n---\nQ 1 #2 3' 0 ||");
    expect(errors).toEqual([]);
    const events = scheduleNotes(score!);
    expect(events.map(event => event.note.type === 'note' ? syllableForDegree(event.note.pitch) : undefined))
      .toEqual(['do', 're', 'mi', undefined]);
    expect(events[0].frequency).toBeCloseTo(293.665);
    expect(events[1].frequency).toBeCloseTo(349.228);
    expect(events[2].frequency).toBeCloseTo(739.989);
    expect(events[3].frequency).toBeNull();
  });

  it('默认谱可完整演唱且休止不发声，延时线保留原唱名', () => {
    const { score, errors } = parse(SINGING_SAMPLE.source);
    expect(errors).toEqual([]);
    expect(scheduleNotes(score!).filter(event => event.note.type === 'rest').every(event => event.frequency === null)).toBe(true);
    const acrossBar = parse('Q 1 2 3 5 | - 0 2 1 ||').score!;
    const segment = selectMeasureSegment(scheduleNotes(acrossBar), { startMeasure: 2, endMeasure: 2 });
    expect(segment?.events[0].frequency).toBeCloseTo(391.995);
    expect(syllableForDegree(segment?.events[0].continuationScaleDegree)).toBe('sol');
  });

  it('不同音色改变频谱；相同元音用不同辅音区分 mi 与 si、fa 与 la', () => {
    const mi = phonemesForDegree(3)!;
    const si = phonemesForDegree(7)!;
    const fa = phonemesForDegree(4)!;
    const la = phonemesForDegree(6)!;
    expect(mi.vowel).toEqual(si.vowel);
    expect(mi.onset).toBeDefined();
    expect(si.noise).toBeDefined();
    expect(fa.noise).toBeDefined();
    expect(la.onset).toBeDefined();
    expect(phonemesForDegree(5)?.coda).toBeDefined();
    expect(phonemesForDegree(0)).toBeUndefined();
    const spectra = SINGING_VOICES.map(voice => vocalSpectrum(440, mi.vowel, voice, 48000));
    expect(new Set(spectra.map(wave => Array.from(wave).join(','))).size).toBe(3);
    expect(spectra.every(wave => wave[0] === 0 && wave[1] > 0.6 && wave.every(Number.isFinite))).toBe(true);
  });
});
