import { readFileSync } from 'node:fs';
import { readJpw } from '../adapters/audio/jpw';
import catalog from '../services/jpw.json';
import { expect, it } from 'vitest';
import { families, LAB_INSTRUMENTS, presets } from '../services/labTimbres';

it('标准库 128 个音色按 GM 编号分为 16 组，全部使用增强版', () => {
  expect(families).toHaveLength(16);
  for (const family of families) expect(presets.filter(p => p.family === family)).toHaveLength(8);
  expect(new Set(LAB_INSTRUMENTS.map(v => v.id)).size).toBe(128);
  expect(LAB_INSTRUMENTS.every(v => v.id.endsWith('-enhanced'))).toBe(true);
  expect(presets[67]).toMatchObject({ number: '#068', name: 'Baritone Sax' });
  expect(presets[127].number).toBe('#128');
});

it('首页三种快捷音色在实验室 SF2 内均有可解码的非静音采样', () => {
  const bank = readFileSync(new URL('../../public/labs/timbres/Jpw_NORMAL.sf2', import.meta.url));
  const data = Uint8Array.from(bank).buffer;
  for (const program of [0, 24, 40]) {
    const preset = catalog.find(p => p.key === 'NORMAL' && p.bank === 0 && p.program === program);
    if (!preset) throw new Error('缺少快捷音色');
    const zones = readJpw(data, preset.i);
    expect(zones.some(zone => zone.pcm.some(sample => sample !== 0))).toBe(true);
  }
});
