import { getXiaoFingering } from '../../utils/xiaoFingering';
import { getHarmonicaFingering } from '../../utils/harmonicaFingering';
import type { Mode } from './transcription';

export const MODES = [
  { value: 'voice', label: '人声 / 哼唱' },
  { value: 'solo', label: '乐器独奏 · 其他' },
  { value: 'xiao', label: '乐器独奏 · 洞箫' },
  { value: 'harp', label: '乐器独奏 · 口琴' },
  { value: 'mix', label: '完整歌曲 · 实验' },
] as const;
export const METERS = ['2/4', '3/4', '4/4', '6/8'] as const;
export function fingering(mode: Mode, midi: number) {
  if (mode === 'harp') {
    const f = getHarmonicaFingering(midi);
    return f
      ? '十二孔口琴 · ' + f.hole + ' 孔' + (f.slide ? '按键' : '') + (f.breath === 'blow' ? '吹' : '吸')
      : '超出口琴音域';
  }
  if (mode === 'xiao') {
    const f = getXiaoFingering(midi);
    return f
      ? '八孔 G 调洞箫 · ' +
          (f.openHoles.length ? '开孔 ' + f.openHoles.join('、') : '全按') +
          (f.overblow ? ' · 超吹' : '')
      : '暂无对应洞箫指法';
  }
  return '';
}
