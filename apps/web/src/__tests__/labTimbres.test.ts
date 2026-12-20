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
