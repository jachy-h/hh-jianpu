import catalog from './jpw.json';
import { jpwInstrument } from '../adapters/audio/jpw';
import { translateJpwPresetName } from './jpwPresetNames';

export const families = [
  '钢琴', '键盘打击乐', '风琴', '吉他', '贝司', '弦乐', '合奏', '铜管',
  '簧管', '吹管', '合成主音', '合成音垫', '合成效果', '民族乐器', '打击乐', '音效',
];

export const presets = catalog.filter(p => p.key === 'NORMAL' && p.bank === 0)
  .sort((a, b) => a.program - b.program)
  .map(p => ({
    program: p.program,
    number: '#' + String(p.program + 1).padStart(3, '0'),
    label: translateJpwPresetName(p.name),
    name: p.name,
    family: families[Math.floor(p.program / 8)],
    voice: jpwInstrument(p.key, p.i, p.name, true),
  }));

export const LAB_INSTRUMENTS = presets.map(p => p.voice);
