import {
  FOLLOW_GUIDE_RULES, FOLLOW_GUIDE_TEXT, type FollowPitchGuideRules,
} from './instrumentFollowConfig';

export type FollowPitchGuideDirection = 'idle' | 'low' | 'in-tune' | 'high';

/** 吹奏相对当前目标音的实时引导；无有效音高或未跟练时为 idle。 */
export interface FollowPitchGuide {
  readonly direction: FollowPitchGuideDirection;
  readonly cents: number | null;
  /** 0–1 的量化强度，供背景层控制明暗与流动速度。 */
  readonly strength: number;
  /** 相对目标音的八度偏移；±1、±2 用于文字提示，不判为对准。 */
  readonly octaveShift: number;
}

export const IDLE_FOLLOW_PITCH_GUIDE: FollowPitchGuide = {
  direction: 'idle',
  cents: null,
  strength: 0,
  octaveShift: 0,
};

export interface FollowPitchGuideFrame {
  readonly midi: number | null;
}

export interface FollowPitchGuideState {
  readonly guide: FollowPitchGuide;
  readonly silentFrames: number;
  readonly targetMidi: number | null;
}

export const EMPTY_FOLLOW_PITCH_GUIDE_STATE: FollowPitchGuideState = {
  guide: IDLE_FOLLOW_PITCH_GUIDE,
  silentFrames: 0,
  targetMidi: null,
};

/** 与跟练状态机共用的错八度判定：整半音且正好相差 1–2 个八度。 */
export function getFollowOctaveShift(detectedMidi: number, targetMidi: number): number {
  const distance = detectedMidi - targetMidi;
  return distance !== 0 && distance % 12 === 0 && Math.abs(distance / 12) <= 2 ? distance / 12 : 0;
}

function quantizeStrength(cents: number, rules: FollowPitchGuideRules): number {
  const raw = Math.min(1, Math.max(0, Math.abs(cents) / Math.max(1, rules.maxCents)));
  const step = rules.strengthStep > 0 ? rules.strengthStep : 0.05;
  const quantized = Math.round(Math.min(1, Math.max(step, Math.round(raw / step) * step)) * 1000) / 1000;
  return quantized;
}

/** 将单帧连续音高相对当前目标音分类为偏高、偏低、已对准或中性。 */
export function classifyFollowPitchGuide(
  frame: FollowPitchGuideFrame,
  targetMidi: number | null,
  active: boolean,
  rules: FollowPitchGuideRules = FOLLOW_GUIDE_RULES,
): FollowPitchGuide {
  if (!active || targetMidi === null || frame.midi === null) return IDLE_FOLLOW_PITCH_GUIDE;
  const cents = Math.round((frame.midi - targetMidi) * 100);
  if (Math.abs(cents) <= rules.inTuneCents) {
    return { direction: 'in-tune', cents, strength: 1, octaveShift: 0 };
  }
  return {
    direction: cents > 0 ? 'high' : 'low',
    cents,
    strength: quantizeStrength(cents, rules),
    octaveShift: getFollowOctaveShift(Math.round(frame.midi), targetMidi),
  };
}

/**
 * 逐帧推进引导状态。
 * 无有效音高时保留上一引导短暂时间再淡出；目标音切换时立即丢弃旧目标的引导。
 */
export function updateFollowPitchGuide(
  state: FollowPitchGuideState,
  frame: FollowPitchGuideFrame,
  targetMidi: number | null,
  active: boolean,
  rules: FollowPitchGuideRules = FOLLOW_GUIDE_RULES,
): FollowPitchGuideState {
  if (!active || targetMidi === null) return EMPTY_FOLLOW_PITCH_GUIDE_STATE;
  const base = state.targetMidi === targetMidi
    ? state
    : { ...EMPTY_FOLLOW_PITCH_GUIDE_STATE, targetMidi };

  if (frame.midi === null) {
    const silentFrames = base.silentFrames + 1;
    if (base.guide.direction !== 'idle' && silentFrames <= rules.holdFrames) {
      return { ...base, silentFrames };
    }
    return { guide: IDLE_FOLLOW_PITCH_GUIDE, silentFrames, targetMidi };
  }

  return {
    guide: classifyFollowPitchGuide(frame, targetMidi, true, rules),
    silentFrames: 0,
    targetMidi,
  };
}

/** 生成实时读数旁的文字兜底；无引导时返回空字符串。 */
export function formatFollowPitchGuide(guide: FollowPitchGuide): string {
  if (guide.direction === 'idle') return '';
  if (guide.direction === 'in-tune') return FOLLOW_GUIDE_TEXT.inTune;
  if (guide.octaveShift > 0) return FOLLOW_GUIDE_TEXT.octaveHigh;
  if (guide.octaveShift < 0) return FOLLOW_GUIDE_TEXT.octaveLow;
  const cents = Math.abs(guide.cents ?? 0);
  return guide.direction === 'high' ? FOLLOW_GUIDE_TEXT.high(cents) : FOLLOW_GUIDE_TEXT.low(cents);
}
