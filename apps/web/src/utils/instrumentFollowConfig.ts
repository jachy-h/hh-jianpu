import type { KeyName } from '@hh-jianpu/core';
import type { FollowInstrumentKind } from './followInstruments';

/** 定调联合推断只适用于有固定相对指法的乐器；口哨在定调模式走音域覆盖测试。 */
export type CalibrationInstrumentKind = Exclude<FollowInstrumentKind, 'whistle'>;

/** 麦克风采集异常提示（权限、设备与中断）。 */
export const MICROPHONE_ERROR_MESSAGES: Readonly<Record<string, string>> = {
  NotAllowedError: '麦克风权限被拒绝，请在浏览器中允许后重试。',
  SecurityError: '麦克风权限被拒绝，请在浏览器中允许后重试。',
  NotFoundError: '没有找到可用的麦克风。',
  NotReadableError: '无法读取麦克风，请检查设备是否被其他应用占用。',
};

export const MICROPHONE_UNAVAILABLE_MESSAGE = '浏览器无法访问麦克风，请使用支持麦克风的浏览器并通过安全连接打开。';
export const MICROPHONE_INTERRUPTED_MESSAGE = '麦克风检测已中断，请检查设备后重试。';
export const MICROPHONE_AUDIO_UNAVAILABLE_MESSAGE = '当前浏览器无法分析麦克风音高，请更换浏览器后重试。';

export const INSTRUMENT_FOLLOW_MODE_LABELS = {
  audition: '试听',
  practice: '练习',
  calibrate: '定调',
  follow: '跟练',
} as const;

export interface CalibrationStepConfig {
  /** 仅用于画参考指法图的示范音高，不参与实际调判断。 */
  readonly referenceMidi: number;
  /** 相对基准音的半音差。 */
  readonly offsetSemitones: number;
  readonly title: string;
  readonly instruction: string;
}

export interface CalibrationInstrumentConfig {
  /** 仅用于把参考指法显示为相对简谱音级，不是可选择的调，也不参与推断。 */
  readonly referenceKey: KeyName;
  /** 参考乐器的基准音高；实际调只按相对音程推断。 */
  readonly referenceBaseMidi: number;
  /** 基准音到主音的半音差：箫/笛筒音作 5（上方纯四度），口琴第 1 孔吹音为主音。 */
  readonly tonicOffsetSemitones: number;
  readonly baseName: string;
  readonly steps: readonly CalibrationStepConfig[];
}

/** 三种乐器的定调步骤；相对音程模式 [0, +5, +7] 与 [0, +2, +12]。 */
export const CALIBRATION_INSTRUMENTS: Readonly<Record<CalibrationInstrumentKind, CalibrationInstrumentConfig>> = {
  xiao: {
    referenceKey: 'G',
    referenceBaseMidi: 62,
    tonicOffsetSemitones: 5,
    baseName: '筒音',
    steps: [
      { referenceMidi: 62, offsetSemitones: 0, title: '第 1 音 · 全按筒音', instruction: '八个孔全部按严，平稳吹低音 5（筒音），保持约 1 秒。' },
      { referenceMidi: 67, offsetSemitones: 5, title: '第 2 音 · 中音 1', instruction: '按图示打开第 1、3、4 孔，其余按严，吹中音 1，保持约 1 秒。' },
      { referenceMidi: 69, offsetSemitones: 7, title: '第 3 音 · 中音 2', instruction: '按图示打开第 1、3、4、5 孔，其余按严，吹中音 2，保持约 1 秒。' },
    ],
  },
  dizi: {
    referenceKey: 'G',
    referenceBaseMidi: 62,
    tonicOffsetSemitones: 5,
    baseName: '筒音',
    steps: [
      { referenceMidi: 62, offsetSemitones: 0, title: '第 1 音 · 全按筒音', instruction: '六个孔全部按严，平稳吹低音 5（筒音），保持约 1 秒。' },
      { referenceMidi: 67, offsetSemitones: 5, title: '第 2 音 · 中音 1', instruction: '按图示打开第 1、2、3 孔，其余按严，吹中音 1，保持约 1 秒。' },
      { referenceMidi: 69, offsetSemitones: 7, title: '第 3 音 · 中音 2', instruction: '按图示打开第 1、2、3、4 孔，其余按严，吹中音 2，保持约 1 秒。' },
    ],
  },
  harmonica: {
    referenceKey: 'C',
    referenceBaseMidi: 60,
    tonicOffsetSemitones: 0,
    baseName: '基准音',
    steps: [
      { referenceMidi: 60, offsetSemitones: 0, title: '第 1 音 · 第 1 孔吹气', instruction: '第 1 孔吹气，不按推键，吹中音 1，保持约 1 秒。' },
      { referenceMidi: 62, offsetSemitones: 2, title: '第 2 音 · 第 1 孔吸气', instruction: '第 1 孔吸气，不按推键，吹中音 2，保持约 1 秒。' },
      { referenceMidi: 72, offsetSemitones: 12, title: '第 3 音 · 第 5 孔吹气', instruction: '第 5 孔吹气，不按推键，吹高音 1，保持约 1 秒。' },
    ],
  },
};

export const CALIBRATION_RULES = {
  /** 连续稳定帧数（每帧约 60 ms）。 */
  stableFrameCount: 10,
  /** 稳定窗口内允许的最大音高跨度（半音，0.20 = 20 音分）。 */
  maxSpanSemitones: 0.20,
  /** 各参考音相对整体偏差的残差上限（音分），超出则要求重吹偏差最大的音。 */
  stepToleranceCents: 35,
  /** 整体偏差靠近半音中点时的复测阈值（音分）。 */
  boundaryCents: 40,
  /** 起音后忽略的帧数，避免把起音瞬间算进稳定度。 */
  settleFrames: 2,
  /** 采集完成后再进入下一步，需连续无声达到该帧数才视为松开。 */
  releaseFrames: 2,
} as const;

export const CALIBRATION_TEXT = {
  intro: '选择乐器后按引导吹奏 3 个参考音。定调只按吹出的相对音程判断，不读取也不显示预设调；只识别当前这一次，不保存结果，也不改变试听、练习和跟练的调或指法。',
  startMic: '开启麦克风开始定调',
  continueMic: '继续定调',
  stopMic: '关闭麦克风',
  restart: '重新定调',
  waiting: '请按图示指法吹奏并保持',
  holding: (frames: number, total: number) => `保持稳定 ${frames}/${total}`,
  captured: (step: number, next: number) => `第 ${step} 个音已记录，下一步请吹第 ${next} 个音。`,
  retryInterval: (step: number, residualCents: number) => `第 ${step} 个音与另外两个音的音程不符（相差 ${residualCents} 音分），请只重吹这一步。`,
  retryUnstable: (step: number, spreadCents: number) => `第 ${step} 个音波动较大（${spreadCents} 音分），请吹稳后重试。`,
  confirm: '检测到的音高接近两个半音之间，请再吹一次第 1 个音确认。',
  complete: '定调完成（仅本次显示）',
  noStoreNote: '结果不会保存，离开定调模式或切换乐器后即清空；定调不使用、也不修改预设调，不做移调。',
  stepTag: (step: number) => `第 ${step} 步`,
  stepCount: (done: number, total: number) => `已记录 ${done}/${total} 个参考音`,
  liveWaiting: '等待吹奏…',
  liveUnstable: '音高有波动，请吹稳一些',
  offsetNote: '整体偏差已合并乐器本身与本次吹奏的影响，不单独拆分。',
} as const;

/** 练习与跟练共用的「已对准」音分阈值。 */
export const IN_TUNE_CENTS = 20;

export interface FollowPitchGuideRules {
  readonly inTuneCents: number;
  readonly maxCents: number;
  /** 无有效音高帧时保留上一引导的帧数，避免换气闪烁。 */
  readonly holdFrames: number;
  /** 强度量化步长，减少逐帧 DOM 写入。 */
  readonly strengthStep: number;
}

export const FOLLOW_GUIDE_RULES: FollowPitchGuideRules = {
  inTuneCents: IN_TUNE_CENTS,
  /** 达到该音分偏差后背景引导强度饱和。 */
  maxCents: 100,
  holdFrames: 3,
  strengthStep: 0.05,
} as const;

export const FOLLOW_GUIDE_TEXT = {
  inTune: '已对准',
  high: (cents: number) => `比目标高 ${cents} 音分`,
  low: (cents: number) => `比目标低 ${cents} 音分`,
  octaveHigh: '比目标高八度',
  octaveLow: '比目标低八度',
  hint: '吹奏时背景会随音高变化：偏高向上流动、偏低向下流动、对准时柔和呼吸，方便边吹边调整。',
} as const;

export const SCORE_FOLLOW_RULES = {
  /** 连续稳定帧数才形成一次起音。 */
  stableFrameCount: 3,
  /** 稳定窗口内允许的最大音高跨度（半音）。 */
  stableSpanSemitones: 0.35,
  /** 同音反复需要至少连续静音/无音高的帧数（约 120 ms）。 */
  minGapFrames: 2,
  /** 持续音能量降到峰值以下该比例时，视为可能换气/重新起音。 */
  energyDipRatio: 0.35,
  /** 能量从低谷恢复到峰值该比例以上才允许判定重新起音。 */
  energyRecoverRatio: 0.60,
  /** 漏音时最多向前检查多少个音。 */
  lookaheadSteps: 4,
} as const;

export const SCORE_FOLLOW_TEXT = {
  intro: '开启麦克风后按谱面顺序吹奏，吹对当前高亮音才会前进。跟练不播放伴奏、不评分节奏，也不要求时值与曲谱一致。',
  startMic: '开始跟练',
  stopMic: '停止跟练',
  restart: '重来',
  previous: '上一音',
  skip: '跳过此音',
  waitingStart: '点击「开始跟练」，从高亮音开始吹奏。',
  opening: '正在请求麦克风…',
  listening: '正在听你吹奏，请从高亮音开始。',
  paused: '麦克风已关闭，进度保留；重新点击「开始跟练」后继续听当前高亮音。',
  stoppedByHidden: '页面切到后台后已自动停止麦克风；返回后进度保留，点击「开始跟练」继续。',
  complete: '已完成全曲跟练，麦克风已自动停止。',
  noSteps: '这份曲谱没有可用于跟练的主旋律（可能全部是休止、倚音或无法发声的内容）。',
  parseFallback: '所选曲谱无法作为跟练谱面，请换一首曲谱。',
  secondaryVoice: '这份曲谱有双声部，跟练只取上声部。',
  targetLabel: '目标音',
  detectedLabel: '实时听到',
  noneDetected: '未检测到稳定音高',
  notListening: '麦克风未开启',
  progress: (current: number, total: number) => `进度 ${current}/${total}`,
  advance: (step: number) => `已跟上第 ${step} 个音，继续吹奏下一个高亮音。`,
  pending: (step: number) => `听到后面第 ${step} 个音附近的音；连续吹对它后面的音才会跳转过去。`,
  mismatch: '还不是当前目标音，高亮保持不动。',
  octaveHigh: '检测到高一个八度，检查气息与超吹。',
  octaveLow: '检测到低一个八度，检查气息与指法。',
  sameNoteRetrigger: '同音反复需要断开再重新起音，或点「跳过此音」。',
  offsetHint: '结果只判断音序；节奏、时值和速度不影响进度。',
  calibrationHint: '定调结果不会自动用于跟练；这里按当前预设调与指法表识别。',
} as const;

/** 口哨练习模式的参考音域（不由此推断实际口哨音域）。 */
export const WHISTLE_PRACTICE_MIN_MIDI = 60;
export const WHISTLE_PRACTICE_MAX_MIDI = 84;

export const WHISTLE_TEXT = {
  modeTitle: '定调 · 口哨音域测试',
  intro: '口哨没有固定调，不需要选择调。这里测试你实际能稳定吹出哪些音：从最容易吹出的音开始，逐级向低、向高扩展，每个音保持约半秒。结果只在本次显示，不保存，不改变试听、练习和跟练，也不做移调。',
  startMic: '开启麦克风开始测试',
  continueMic: '继续测试',
  stopMic: '关闭麦克风',
  opening: '正在请求麦克风…',
  guideStep: '测试方法',
  guideTitle: '逐级吹出你能覆盖的音',
  guide: '先吹最容易的音，再慢慢向低音和高音扩展；每个音保持约半秒，让系统记录稳定音高。覆盖不到的中间音会单独列出。',
  liveLabel: '实时听到',
  liveWaiting: '等待稳定音高…',
  notListening: '麦克风未开启',
  coveredTitle: (count: number) => `本次已记录 ${count} 个音`,
  coveredEmpty: '还没有记录到稳定音高。',
  finish: '完成测试',
  restart: '重新测试',
  clear: '清空重测',
  resultKicker: '音域测试完成（仅本次显示）',
  countLabel: (count: number) => `共覆盖 ${count} 个半音`,
  missing: (notes: string) => `覆盖范围内未检测到：${notes}`,
  noMissing: '最低到最高之间的半音均已稳定覆盖。',
  noStoreNote: '结果不会保存，离开定调模式或切换乐器后即清空；不改变试听、练习和跟练，也不做移调。',
  singleNote: '目前只记录到 1 个音；可以继续向低、向高扩展后重新完成测试。',
  noFingering: '口哨无需指法图',
  fingeringHint: '口哨靠气流与舌位控制音高，没有孔位或按键指法；可先在「定调」中测试能覆盖哪些音。',
  cardTitle: '口哨测试说明',
  cardNote: '这里只测试本次稳定吹出的实际音高，不推断调，也不保存。',
  practiceHint: '口哨没有指法图；可在「定调」中测试实际能覆盖的音。',
  noApplyHint: '与定调、试听、练习、跟练互不影响，也不做移调。',
  targetLabel: '当前目标',
} as const;
