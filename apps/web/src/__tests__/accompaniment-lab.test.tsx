import { readFileSync } from 'node:fs';
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it, vi } from 'vitest';
import { ACCOMPANIMENT_PATH, STYLES } from '../features/accompaniment/config';
import { APP_SHELL_ROUTES } from '../appRoutes';
import samples from '../services/timbre-samples.json';
import AccompanimentLabPage from '../pages/AccompanimentLabPage';

vi.mock('react-router-dom', () => ({ Link: 'a' }));

it('伴奏实验室提供独立路由、四件乐器、三种听法和默认曲目', () => {
  expect(APP_SHELL_ROUTES).toContain(ACCOMPANIMENT_PATH);
  const html = renderToStaticMarkup(<AccompanimentLabPage />);
  for (const label of ['茉莉花', '合听', '只听旋律', '只听伴奏', '试听单音', '流水琶音', '散音问答', '圆点为起音', 'CC BY 4.0', ...STYLES.map(s => s.name)]) {
    expect(html).toContain(label);
  }
  expect(html).toContain('ac-phrase');
});

it.each(['guqin', 'guzheng'] as const)('%s 多音高采样可读取并具有自然收尾与峰值余量', instrument => {
  const notes = Object.values(samples[instrument]);
  expect(notes).toHaveLength(instrument === 'guqin' ? 7 : 10);
  for (const { url } of notes) {
    const wav = readFileSync(new URL('../../public/labs/timbres/' + url, import.meta.url));
    expect(wav.toString('ascii', 0, 4)).toBe('RIFF');
    expect(wav.toString('ascii', 8, 12)).toBe('WAVE');
    expect(wav.readUInt16LE(22)).toBe(1);
    expect(wav.readUInt32LE(24)).toBe(24000);
    expect(wav.readUInt16LE(34)).toBe(16);
    expect(wav.readUInt32LE(40)).toBe(wav.byteLength - 44);
    const pcm = new Int16Array(wav.buffer, wav.byteOffset + 44, (wav.byteLength - 44) / 2);
    const peak = pcm.reduce((max, sample) => Math.max(max, Math.abs(sample)), 0);
    expect(peak).toBeGreaterThan(1000);
    expect(peak).toBeLessThan(32000);
    expect(pcm[pcm.length - 1]).toBe(0);
    if (instrument === 'guqin') {
      // 延长的是逐渐衰减的余音，不能仅在短采样末尾补静音。
      const rms = (at: number) => {
        const block = pcm.slice(at * 24000, at * 24000 + 4800);
        return Math.sqrt(block.reduce((sum, v) => sum + v * v, 0) / block.length);
      };
      expect(rms(1.2)).toBeGreaterThan(80);
      expect(rms(1.2)).toBeLessThan(rms(0.6));
      expect(rms(2)).toBeLessThan(rms(1.2));
    }
  }
});
