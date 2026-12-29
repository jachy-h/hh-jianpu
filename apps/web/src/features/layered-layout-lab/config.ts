import type { LayeredViewMode } from './types';

export const LAYERED_LAB_DEFAULTS = {
  bpm: 96,
  k: 0.5,
  melody: true,
  metronome: false,
  view: 'practice' as LayeredViewMode,
} as const;

export const LAYERED_BPM_LIMIT = { min: 48, max: 180, step: 1 } as const;

export const LAYERED_K_LIMIT = { min: 0.3, max: 1, step: 0.01 } as const;

export const LAYERED_LAYOUT_CONFIG = {
  baseWidth: 52,
  minWidth: 32,
  denseGroupMinWidth: 64,
  measurePaddingX: 10,
  measureGap: 8,
  /** 长音尾段占整个时值的比例（视觉参考取 20%）。 */
  tailRatio: 0.2,
  /** 进入长音倒计时与尾段提示的最短时值。 */
  longNoteMinBeats: 1.5,
  /** 三十二分音符与半拍密集组。 */
  thirtySecondBeats: 1 / 8,
  denseGroupBeats: 0.5,
  /** 附点在主拍末尾的二次锚点。 */
  secondaryAnchorBeats: 1,
  /** 1 = C4 的 C 大调音高映射。 */
  baseMidi: 60,
  /** 全局谱面每拍进度条的段间隙与最小宽度。 */
  beatSegmentGap: 4,
  beatSegmentMinWidth: 8,
} as const;

/** Zoom Strip 固定时间线 + 移动曲谱轨道的几何参数。 */
export const LAYERED_ZOOM_CONFIG = {
  defaultViewportWidth: 1000,
  playheadRatio: 0.3,
  visibleBeats: 5,
  minPxPerBeat: 132,
  maxPxPerBeat: 220,
  promptCenterPadding: 132,
} as const;

export const LAYERED_VIEW_MODES: readonly { readonly id: LayeredViewMode; readonly name: string; readonly hint: string }[] = [
  { id: 'practice', name: '跟练模式', hint: '固定时间线、曲谱向左滚动；已演奏遮罩、高亮、倒计时与尾段提示全部显示。' },
  { id: 'sightRead', name: '视奏模式', hint: '曲谱仍滚动，但隐藏已演奏遮罩、弱化高亮；突出静态时值卡、拍点刻度与文字读数。' },
  { id: 'compare', name: '纯谱面对比', hint: '不做逐帧滚动并隐藏动态叠加层，只比较上下两层静态谱面。' },
];

export const LAYERED_COPY = {
  panelAria: '分层排版工作台',
  toolbarAria: '分层排版播放与显示设置',
  transportAria: '播放控制',
  play: '播放',
  pause: '暂停',
  resume: '继续',
  replay: '重播',
  stop: '停止',
  bpm: 'BPM',
  metronome: '节拍器',
  melody: '旋律试听',
  k: '压缩指数',
  view: '视图模式',
  spaceHint: '空格 播放/暂停',
  globalTitle: '上半区 · 全局非线性紧凑谱面',
  globalSubtitle: '4 小节 / 4/4 拍 · 非线性空间预判层',
  globalHint: '提示：点击任意小节或音符直接跳转；拖动压缩指数 k 至 1.00 可看到长音如何撑开全局谱面。',
  zoomTitle: '下半区 · 局部时间轴 Zoom Strip',
  zoomSubtitle: '当前小节 100% 线性展开 · 固定时间线，曲谱向左移动',
  zoomBadgePrefix: '正在放大：',
  scrollHint: '左右滑动查看完整谱面',
  measurePrefix: '第',
  measureSuffix: '小节',
  beatUnit: '拍',
  tailLabel: '尾段',
  breathLabel: '∨ 换气',
  breathPrompt: '换气',
  anchorLabel: '锚点',
  longRemaining: '长音剩余',
  remainingPrefix: '剩',
  tailPrompt: '收尾 · 准备换气',
  endcap: '曲终',
  legendNormal: '普通音符 / 延音时值',
  legendDense: '三十二分音符（线性展开清晰可见）',
  legendTail: '长音最后 20% 收尾 / 换气提示',
  legendHint: '点击时间轴中任意音符或刻度可跳转到该拍',
  notesAria: '分层排版设计说明',
  formulaTitle: '非线性宽度公式',
  formulaDescription: '同一 k 同时作用于音符、长音与半拍密集组；密集组使用更大的最小宽度兜底。',
  ratioTitle: 'k 值对宽度比的影响',
  ratioDescription: '长音与密集组都按同一公式计算；k 越小，长度差异被压得越平。',
  currentTitle: '当前小节时钟信息',
  currentDescription: '当前小节与播放头共用同一 currentBeat 时钟；切换 k 只重排上层。',
  footerClockNote: '音频、节拍器与两层动画共用同一 currentBeat 时钟；rAF 只读取时钟，不做 delta 累加。',
  audioUnavailable: '音频不可用，已切换为静默时钟；谱面与计时仍可继续。',
  keyUnavailable: '浏览器未提供 Web Audio，已切换为静默时钟。',
  densityGroupLabel: '三十二分音群',
  dotLabel: '附点',
  longLabel: '长音延时线',
  restLabel: '休止',
  measureTitles: {
    m1: '常规节奏',
    m2: '密集三十二分',
    m3: '附点与二次锚点',
    m4: '长音与换气',
  },
} as const;
