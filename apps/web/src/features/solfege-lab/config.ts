export const SOLFEGE_LAB_PATH = '/labs/solfege';
export const SOLFEGE_LAB_TITLE = '唱名与节奏';
export const SOLFEGE_LAB_DESCRIPTION = '看着唱名识谱，沿着节奏线数拍。';

export const SOLFEGE_SAMPLES = [
  {
    id: 'four',
    name: '四拍练习',
    source: `---
标题：四拍练习
调号：G
拍号：4/4
速度：84
---
Q 1 2/3/ 5 - | 6. 5/ 3 0 | 2/3/ 5 6/5/ 3 | 2 - 1 - |
C 跟 着 拍 子 往 前 唱 每 个 音 有 长 短 慢 慢
Q 3 3/4/ 5 5 | 6 1'/7/ 6 0 | 5. 3/ 2 3 | 1 - - - ||
C 一 起 听 拍 子 再 来 一 次 把 这 歌 唱 完`,
  },
  {
    id: 'six',
    name: '六八拍练习',
    source: `---
标题：六八拍练习
拍号：6/8
速度：70
---
Q ||: 1/ 2/ 3/ 5/. 3// 2/ | 1. 0/ 3/ 5/ :||
Q @3/4@ 6 5/4/ 3 | 2 1 - ||`,
  },
  {
    id: 'duet',
    name: '双声部练习',
    source: `---
标题：双声部练习
拍号：4/4
速度：76
---
Q[upper] 3/5/ 7/1'/ 1' - | 7 6/5/ 3 - ||
C[upper] 春 风 吹 过 来 又 吹 过 去
Q[lower] 1 0 0 1 | 5, - 1 - ||`,
  },
] as const;

export const SOLFEGE_LAB_COPY = {
  score: '曲谱',
  custom: '自定义简谱',
  source: '简谱文本',
  placeholder: '例如 Q 1 2 3 4 | 5 - 0 1 ||',
  solfege: '首调唱名',
  rhythm: '节奏线',
  rhythmGuide: '每拍先向下、再向上。箭头标记时值的结束，空心箭头表示休止。',
  empty: '粘贴简谱文本后即可试唱。',
  noNotes: '这份曲谱没有可播放的音符。',
  checking: '正在解析曲谱…',
  preparing: '正在准备音频…',
  audioError: '播放失败，请重试。',
  loading: '正在打开唱名与节奏…',
};
