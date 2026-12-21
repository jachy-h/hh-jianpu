export const SINGING_LAB_PATH = '/labs/sing-score';
export const SINGING_LAB_TITLE = '唱谱';
export const SINGING_LAB_DESCRIPTION = '选择真人采样或合成人声，按原谱音高和节奏唱出 do、re、mi。';

export const SINGING_SAMPLE = {
  id: 'sample:scale',
  title: '七个唱名',
  source: `---
标题：七个唱名
调号：C
拍号：4/4
速度：96
---
Q 1 2 3 4 | 5 6 7 1' | 7/6/ 5 0 3 | 1 - - - ||`,
};

export const SINGING_COPY = {
  loading: '正在打开唱谱…',
  score: '练习曲谱',
  tone: '人声音色',
  part: '演唱声部',
  local: '本地曲谱',
  sample: '内置曲谱',
  unnamed: '未命名曲谱',
  scoreRegion: '唱谱预览',
  guide: '按首调唱名演唱：1 = do，2 = re，依此类推。调号、升降号和八度改变音高，不改变唱名；休止不发声。',
  localEmpty: '还没有本地曲谱，可以先播放内置曲谱。',
  noNotes: '这份曲谱没有可唱的音符。',
  audioError: '人声播放失败，请重试或切换到清亮人声。',
  preparing: '正在准备人声…',
  play: '播放',
  pause: '暂停',
  resume: '继续',
  stop: '停止',
  checkStorage: '检查存储位置',
};

export const SINGING_PARTS = [
  { value: 'upper', label: '上声部' },
  { value: 'lower', label: '下声部' },
  { value: 'both', label: '双声部' },
] as const;

export type SingingPart = typeof SINGING_PARTS[number]['value'];
