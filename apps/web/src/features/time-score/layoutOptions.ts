export const LAYOUT_OPTIONS = [
  { value: 'natural', label: '自然排版', description: '根据内容和节奏灵活分配空间' },
  { value: 'aligned', label: '小节对齐', description: '各行对应小节和相同拍点对齐' },
  { value: 'time', label: '时值排版', description: '播放线匀速，密集音符局部缩小' },
] as const;

export type PlaybackLayoutMode = (typeof LAYOUT_OPTIONS)[number]['value'];
