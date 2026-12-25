import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import manifestJson from '../services/timbre-manifest.json';
import source from '../services/timbre-samples.json';
import type { TimbreManifest } from '../services/timbreCache';

const manifest = manifestJson as TimbreManifest;
type SourceInstrument = Record<string, { url: string; loopStart?: number; loopEnd?: number }>;
const sourceInstruments = source as Record<string, SourceInstrument>;
const publicFile = (path: string) => new URL(`../../public/${path}`, import.meta.url);
const sha256 = (bytes: Buffer) => createHash('sha256').update(bytes).digest('hex');

describe('音色清单', () => {
  it('覆盖钢琴与全部录音音色，且每个采样的体积和哈希与文件一致', () => {
    expect(Object.keys(manifest.instruments)).toEqual([
      'natural-piano', 'harmonica', 'harmonica-c', 'guitar', 'violin', 'xiao', 'dizi', 'guqin', 'guzheng',
    ]);
    expect(Object.keys(manifest.instruments['natural-piano'].samples)).toHaveLength(30);
    expect(Object.keys(sourceInstruments).sort()).toEqual(['dizi', 'guitar', 'guqin', 'guzheng', 'harmonica', 'harmonica-c', 'violin', 'xiao']);

    for (const [instrumentId, instrument] of Object.entries(manifest.instruments)) {
      for (const [note, sample] of Object.entries(instrument.samples)) {
        expect(sample.url, `${instrumentId}/${note}`).toBeTruthy();
        const bytes = readFileSync(publicFile(`${instrument.baseUrl}${sample.url}`));
        expect(sample.bytes, `${instrumentId}/${note}`).toBe(bytes.byteLength);
        expect(sample.sha256, `${instrumentId}/${note}`).toBe(sha256(bytes));
        expect((sample.loopStart === undefined) === (sample.loopEnd === undefined), `${instrumentId}/${note}`).toBe(true);
      }
    }
  });

  it('保留录音音色的循环点，并让清单版本由素材内容决定', () => {
    for (const [instrumentId, notes] of Object.entries(sourceInstruments)) {
      for (const [note, definition] of Object.entries(notes)) {
        const sample = manifest.instruments[instrumentId].samples[note];
        expect(sample.url, `${instrumentId}/${note}`).toBe(definition.url);
        expect(sample.loopStart, `${instrumentId}/${note}`).toBe(definition.loopStart);
        expect(sample.loopEnd, `${instrumentId}/${note}`).toBe(definition.loopEnd);
      }
    }

    const fingerprint = Object.entries(manifest.instruments).flatMap(([instrumentId, instrument]) =>
      Object.entries(instrument.samples).map(([note, sample]) => [
        instrumentId, note, sample.url, sample.bytes, sample.sha256,
        sample.loopStart ?? null, sample.loopEnd ?? null,
      ]),
    );
    const version = createHash('sha256').update(JSON.stringify(fingerprint)).digest('hex').slice(0, 16);
    expect(manifest.version).toBe(version);
    expect(manifest.version).toMatch(/^[0-9a-f]{16}$/);
  });
});
