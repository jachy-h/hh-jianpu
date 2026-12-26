import { KEY_SEMITONE_OFFSET, noteToAbsoluteMidi, scheduleNotes, type Score } from '@hh-jianpu/core';
import { SCORE_FOLLOW_RULES } from './instrumentFollowConfig';
import { followNotation, formatFollowPitch, type FollowNotation } from './instrumentFollow';
import { getFollowOctaveShift } from './instrumentPitchGuide';

export interface ScoreFollowStep {
  /** 与 ScoreView 的 currentNoteIndex 使用同一音符索引。 */
  readonly index: number;
  readonly midi: number;
  readonly pitch: string;
  readonly notation: FollowNotation;
  readonly measureNumber: number;
  readonly startBeat: number;
  readonly durationBeats: number;
}

/**
 * 按实际播放顺序提取上声部主旋律事件作为跟练步骤。
 * 忽略休止、延音线、连音合并事件与倚音；反复段由调度器展开；双声部只取上声部。
 */
export function createScoreFollowSteps(score: Score): readonly ScoreFollowStep[] {
  const key = score.metadata.key;
  const keyOffset = KEY_SEMITONE_OFFSET[key];
  return scheduleNotes(score)
    .filter(event => event.voiceId !== 'lower'
      && event.frequency !== null
      && event.note.type === 'note'
      && !event.note.isGrace)
    .sort((a, b) => a.startBeat - b.startBeat || a.index - b.index)
    .map(event => {
      const frequency = event.frequency;
      if (frequency === null) throw new Error('跟练步骤缺少发声音高');
      const midi = Math.round(69 + 12 * Math.log2(frequency / 440));
      const written = event.note.type === 'note' ? event.note : null;
      const notation = written && noteToAbsoluteMidi(written, keyOffset) === midi
        ? { pitch: written.pitch, octave: written.octave, accidental: written.accidental }
        : followNotation(midi, key);
      return {
        index: event.index,
        midi,
        pitch: formatFollowPitch(midi),
        notation,
        measureNumber: event.measureNumber,
        startBeat: event.startBeat,
        durationBeats: event.soundingDurationBeats ?? event.durationBeats,
      };
    });
}

export interface FollowPitchFrame {
  readonly midi: number | null;
  /** 当前分析窗口的 RMS 能量，用于区分换气/重新起音与持续长音。 */
  readonly energy: number;
}

export interface FollowNoteEvent {
  readonly midi: number;
  readonly continuousMidi: number;
  readonly cents: number;
}

export interface FollowDetectorState {
  readonly stableFrames: readonly number[];
  readonly activeMidi: number | null;
  readonly activePeakEnergy: number;
  readonly gapFrames: number;
  readonly retriggerReady: boolean;
  readonly dipSeen: boolean;
}

export const EMPTY_FOLLOW_DETECTOR_STATE: FollowDetectorState = {
  stableFrames: [],
  activeMidi: null,
  activePeakEnergy: 0,
  gapFrames: 0,
  retriggerReady: false,
  dipSeen: false,
};

export interface FollowDetectorRules {
  readonly stableFrameCount: number;
  readonly stableSpanSemitones: number;
  readonly minGapFrames: number;
  readonly energyDipRatio: number;
  readonly energyRecoverRatio: number;
}

function emitNote(state: FollowDetectorState, stableFrames: readonly number[], frame: FollowPitchFrame): {
  state: FollowDetectorState;
  event: FollowNoteEvent;
} {
  const sorted = [...stableFrames].sort((a, b) => a - b);
  const continuousMidi = sorted[Math.floor(sorted.length / 2)];
  const midi = Math.round(continuousMidi);
  return {
    state: {
      stableFrames: [],
      activeMidi: midi,
      activePeakEnergy: frame.energy,
      gapFrames: 0,
      retriggerReady: false,
      dipSeen: false,
    },
    event: {
      midi,
      continuousMidi,
      cents: Math.round((continuousMidi - midi) * 100),
    },
  };
}

/**
 * 把逐帧音高转换为「一次起音」。
 * 只有稳定若干帧的音才算发音；持续同音不重复触发；
 * 同音必须出现断开间隙，或能量明显下探后再恢复，才视为重新起音。
 */
export function consumeFollowPitchFrame(
  state: FollowDetectorState,
  frame: FollowPitchFrame,
  rules: FollowDetectorRules = SCORE_FOLLOW_RULES,
): { readonly state: FollowDetectorState; readonly event: FollowNoteEvent | null } {
  if (frame.midi === null) {
    const gapFrames = state.gapFrames + 1;
    const gapLongEnough = state.activeMidi !== null && gapFrames >= rules.minGapFrames;
    return {
      state: {
        ...state,
        stableFrames: [],
        activeMidi: gapLongEnough ? null : state.activeMidi,
        activePeakEnergy: gapLongEnough ? 0 : state.activePeakEnergy,
        gapFrames,
        retriggerReady: gapLongEnough ? true : state.retriggerReady,
        dipSeen: false,
      },
      event: null,
    };
  }

  // 持续同音在能量下探后等待恢复：恢复时重新开始要求稳定帧，随后才触发重新起音。
  if (state.activeMidi !== null && state.dipSeen && !state.retriggerReady) {
    const samePitch = Math.abs(frame.midi - state.activeMidi) <= 0.5;
    if (samePitch && state.activePeakEnergy > 0 && frame.energy >= state.activePeakEnergy * rules.energyRecoverRatio) {
      return {
        state: {
          ...state,
          stableFrames: [frame.midi],
          gapFrames: 0,
          dipSeen: false,
          retriggerReady: true,
        },
        event: null,
      };
    }
    if (samePitch) {
      return {
        state: { ...state, stableFrames: [], gapFrames: 0, dipSeen: true },
        event: null,
      };
    }
    // 能量仍低但音高已经切换，按新音重新累计稳定帧。
    state = { ...state, stableFrames: [], gapFrames: 0, dipSeen: false, retriggerReady: false };
  }

  const previous = state.stableFrames;
  const last = previous[previous.length - 1];
  const base = last !== undefined && Math.abs(frame.midi - last) > rules.stableSpanSemitones ? [] : previous;
  const stableFrames = [...base, frame.midi].slice(-rules.stableFrameCount);
  const nextState: FollowDetectorState = { ...state, stableFrames, gapFrames: 0 };

  if (stableFrames.length < rules.stableFrameCount) return { state: nextState, event: null };
  const spread = Math.max(...stableFrames) - Math.min(...stableFrames);
  if (spread > rules.stableSpanSemitones) {
    return { state: { ...nextState, stableFrames: [frame.midi] }, event: null };
  }

  const sorted = [...stableFrames].sort((a, b) => a - b);
  const detectedMidi = Math.round(sorted[Math.floor(sorted.length / 2)]);

  if (state.activeMidi === null) return emitNote(nextState, stableFrames, frame);
  if (state.activeMidi !== detectedMidi) return emitNote(nextState, stableFrames, frame);
  if (state.retriggerReady) return emitNote(nextState, stableFrames, frame);

  if (state.activePeakEnergy > 0 && frame.energy <= state.activePeakEnergy * rules.energyDipRatio) {
    return {
      state: { ...nextState, stableFrames: [], dipSeen: true },
      event: null,
    };
  }

  return {
    state: { ...nextState, activePeakEnergy: Math.max(state.activePeakEnergy, frame.energy) },
    event: null,
  };
}

export interface ScoreFollowPending {
  readonly matchedIndex: number;
  readonly count: number;
}

export interface ScoreFollowProgress {
  /** 下一个等待用户吹奏的步骤索引；等于步骤数表示已完成。 */
  readonly cursor: number;
  readonly pending: ScoreFollowPending | null;
}

export type ScoreFollowFeedback =
  | { readonly kind: 'complete' }
  | { readonly kind: 'advance'; readonly stepIndex: number }
  | { readonly kind: 'pending'; readonly candidateStepIndex: number }
  | { readonly kind: 'mismatch'; readonly stepIndex: number; readonly detectedMidi: number; readonly octaveShift: number };

export interface ScoreFollowRuleSet {
  readonly lookaheadSteps: number;
}

export function createScoreFollowProgress(): ScoreFollowProgress {
  return { cursor: 0, pending: null };
}

function advanceTo(cursor: number, steps: readonly ScoreFollowStep[], stepIndex: number): {
  progress: ScoreFollowProgress;
  feedback: ScoreFollowFeedback;
} {
  const nextCursor = cursor + 1;
  const progress: ScoreFollowProgress = { cursor: nextCursor, pending: null };
  return nextCursor >= steps.length
    ? { progress, feedback: { kind: 'complete' } }
    : { progress, feedback: { kind: 'advance', stepIndex } };
}

/**
 * 用一次稳定起音推进音序。
 * 命中当前目标才前进；对后面的音只记录候选，必须连续命中两个才确认跳转。
 */
export function updateScoreFollowProgress(
  progress: ScoreFollowProgress,
  steps: readonly ScoreFollowStep[],
  event: FollowNoteEvent,
  rules: Pick<ScoreFollowRuleSet, 'lookaheadSteps'> = SCORE_FOLLOW_RULES,
): { readonly progress: ScoreFollowProgress; readonly feedback: ScoreFollowFeedback } {
  const { cursor } = progress;
  if (cursor >= steps.length) return { progress, feedback: { kind: 'complete' } };

  const expected = steps[cursor];
  if (event.midi === expected.midi) {
    return advanceTo(cursor, steps, cursor);
  }

  const limit = Math.min(steps.length - 1, cursor + rules.lookaheadSteps);
  const pending = progress.pending;
  if (pending) {
    const continued = pending.matchedIndex + 1;
    if (continued <= limit && steps[continued]?.midi === event.midi) {
      const count = pending.count + 1;
      if (count >= 2) return advanceTo(continued, steps, continued);
      return {
        progress: { cursor, pending: { matchedIndex: continued, count } },
        feedback: { kind: 'pending', candidateStepIndex: continued },
      };
    }
  }

  let future = -1;
  for (let index = cursor + 1; index <= limit; index += 1) {
    if (steps[index].midi === event.midi) {
      future = index;
      break;
    }
  }
  if (future >= 0) {
    return {
      progress: { cursor, pending: { matchedIndex: future, count: 1 } },
      feedback: { kind: 'pending', candidateStepIndex: future },
    };
  }

  return {
    progress: { cursor, pending: null },
    feedback: { kind: 'mismatch', stepIndex: cursor, detectedMidi: event.midi, octaveShift: getFollowOctaveShift(event.midi, expected.midi) },
  };
}

export type ScoreFollowAction = 'restart' | 'previous' | 'next';

export function applyScoreFollowAction(
  progress: ScoreFollowProgress,
  action: ScoreFollowAction,
  stepCount: number,
): ScoreFollowProgress {
  if (action === 'restart') return createScoreFollowProgress();
  if (action === 'previous') {
    return { cursor: Math.max(0, Math.min(progress.cursor, stepCount) - 1), pending: null };
  }
  return { cursor: Math.min(stepCount, progress.cursor + 1), pending: null };
}

export function getCurrentScoreFollowStep(
  steps: readonly ScoreFollowStep[],
  progress: ScoreFollowProgress,
): ScoreFollowStep | null {
  return progress.cursor >= 0 && progress.cursor < steps.length ? steps[progress.cursor] : null;
}
