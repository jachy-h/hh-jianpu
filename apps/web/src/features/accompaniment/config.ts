import type { AccompanimentStyle } from '@hh-jianpu/core';

export const ACCOMPANIMENT_PATH = '/labs/accompaniment';
export const ACCOMPANIMENT_TITLE = '一键伴奏';
export const ACCOMPANIMENT_DESCRIPTION = '选一段旋律，听古筝、古琴、钢琴和古典吉他的四种伴奏。';
export const STYLES = [
  { id: 'guzheng', name: '古筝', detail: '流水琶音', hint: '低音托住节拍，旋律拉长时，几声拨弦由高到低轻轻收住。' },
  { id: 'guqin', name: '古琴', detail: '散音问答', hint: '低弦起句，高弦应答，旋律密集时留出呼吸。' },
  { id: 'piano', name: '钢琴', detail: '分解和弦', hint: '低音落在重拍，和弦内音依次展开。' },
  { id: 'guitar', name: '古典吉他', detail: '轻拨律动', hint: '低音与短促的拨弦交替，衬出节拍。' },
] as const satisfies readonly { id: AccompanimentStyle; name: string; detail: string; hint: string }[];

export const MODES = { mix: '合听', melody: '只听旋律', backing: '只听伴奏' };
export type ListenMode = keyof typeof MODES;
export const COPY = {
  legend: '圆点为起音，实线延续，虚线可有余韵',
  silenceBar: '本小节无新起音',
  duet: '请选择单声部简谱，双声部已有自己的伴奏。',
  empty: '请输入含有音符的单声部简谱。',
  silence: '这段旋律没有适合当前乐器的落点，可试试其他伴奏。',
  failed: '音色加载或播放失败，请检查网络后重试。',
  sample: '试听单音',
  preparing: '正在准备音色…',
  placeholder: '粘贴简谱，例如 1 1 5 5 | 6 6 5 - |',
};
