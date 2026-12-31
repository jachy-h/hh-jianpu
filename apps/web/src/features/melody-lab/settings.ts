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
export const REVIEW_GUIDANCE = [
  '听音扒谱从识别结果中标出多声部重叠、时长不足 0.1 秒的音符，以及对齐节拍后起止点重合、未写入谱面的音符。点条目可定位回听。',
  '在本页拆合音符或调整节拍后，清单会重新计算。触发条件解除时，对应提示才会消失，识别时标出的声部重叠可能保留。保存到简谱编辑器后，可在「待校验」中定位并修改对应谱文。',
] as const;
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

export function reviewSuggestion(reason: string) {
  if (reason.startsWith('起止点')) {
    return '回听前后音确认是否漏音。如果能听到独立音符，在标记处补写音高和时值，再核对小节拍数。';
  }
  if (reason === '音符过短') {
    return '回听确认是否是噪声、装饰音或独立音符，再决定删去、与邻音合并或保留短时值。';
  }
  if (reason === '多个声部重叠') {
    return '回听辨认主旋律，保留该声部的音高和时值，再试听前后音是否连贯。';
  }
  return '回听该音及前后音，核对音高和时值。';
}
