import { describe, expect, it } from 'vitest';
import {
  EMPTY_FOLLOW_PITCH_GUIDE_STATE, IDLE_FOLLOW_PITCH_GUIDE, classifyFollowPitchGuide,
  formatFollowPitchGuide, getFollowOctaveShift, updateFollowPitchGuide,
  type FollowPitchGuideState,
} from '../utils/instrumentPitchGuide';
import { FOLLOW_GUIDE_RULES } from '../utils/instrumentFollowConfig';

const midi = (value: number | null) => ({ midi: value });
const active = (state: FollowPitchGuideState, value: number | null, targetMidi: number | null = 60) =>
  updateFollowPitchGuide(state, midi(value), targetMidi, true);

describe('跟练音高背景引导', () => {
  it('±20 音分内为已对准，边界外按方向分为偏高与偏低', () => {
    expect(classifyFollowPitchGuide(midi(60), 60, true)).toEqual({
      direction: 'in-tune', cents: 0, strength: 1, octaveShift: 0,
    });
    expect(classifyFollowPitchGuide(midi(60.2), 60, true)).toMatchObject({ direction: 'in-tune', cents: 20 });
    expect(classifyFollowPitchGuide(midi(59.8), 60, true)).toMatchObject({ direction: 'in-tune', cents: -20 });
    expect(classifyFollowPitchGuide(midi(60.21), 60, true)).toMatchObject({ direction: 'high', cents: 21 });
    expect(classifyFollowPitchGuide(midi(59.79), 60, true)).toMatchObject({ direction: 'low', cents: -21 });
  });

  it('偏差越大引导越强并量化分档，超过饱和阈值后封顶', () => {
    expect(classifyFollowPitchGuide(midi(60.21), 60, true).strength).toBe(0.2);
    expect(classifyFollowPitchGuide(midi(60.5), 60, true).strength).toBe(0.5);
    expect(classifyFollowPitchGuide(midi(61), 60, true).strength).toBe(1);
    expect(classifyFollowPitchGuide(midi(65), 60, true).strength).toBe(1);
    expect(classifyFollowPitchGuide(midi(59.73), 60, true).strength).toBe(0.25);
    expect(FOLLOW_GUIDE_RULES.inTuneCents).toBe(20);
    expect(FOLLOW_GUIDE_RULES.maxCents).toBe(100);
  });

  it('支持自定义规则且不会输出非法的负强度', () => {
    const rules = { inTuneCents: 10, maxCents: 50, holdFrames: 1, strengthStep: 0.1 };
    expect(classifyFollowPitchGuide(midi(60.15), 60, true, rules)).toMatchObject({ direction: 'high', cents: 15, strength: 0.3 });
    expect(classifyFollowPitchGuide(midi(60.1), 60, true, rules)).toMatchObject({ direction: 'in-tune', strength: 1 });
    expect(classifyFollowPitchGuide(midi(60.05), 60, true, rules).strength).toBe(1);
  });

  it('错八度仍报偏高或偏低，并标记八度偏移而不是对准', () => {
    expect(classifyFollowPitchGuide(midi(72), 60, true)).toMatchObject({
      direction: 'high', cents: 1200, strength: 1, octaveShift: 1,
    });
    expect(classifyFollowPitchGuide(midi(48.2), 60, true)).toMatchObject({
      direction: 'low', octaveShift: -1,
    });
    expect(classifyFollowPitchGuide(midi(84), 60, true)).toMatchObject({ direction: 'high', octaveShift: 2 });
    expect(classifyFollowPitchGuide(midi(60), 60, true).octaveShift).toBe(0);
    expect(getFollowOctaveShift(73, 60)).toBe(0);
    expect(getFollowOctaveShift(97, 60)).toBe(0);
  });

  it('未激活、无目标或无音高时返回中性引导', () => {
    expect(classifyFollowPitchGuide(midi(60), 60, false)).toBe(IDLE_FOLLOW_PITCH_GUIDE);
    expect(classifyFollowPitchGuide(midi(60), null, true)).toBe(IDLE_FOLLOW_PITCH_GUIDE);
    expect(classifyFollowPitchGuide(midi(null), 60, true)).toBe(IDLE_FOLLOW_PITCH_GUIDE);
    expect(updateFollowPitchGuide({ ...EMPTY_FOLLOW_PITCH_GUIDE_STATE, targetMidi: 60 }, midi(61), 60, false))
      .toEqual(EMPTY_FOLLOW_PITCH_GUIDE_STATE);
    expect(updateFollowPitchGuide({ ...EMPTY_FOLLOW_PITCH_GUIDE_STATE, targetMidi: 60 }, midi(61), null, true))
      .toEqual(EMPTY_FOLLOW_PITCH_GUIDE_STATE);
  });

  it('短暂断音保留上一引导 3 帧，超过后淡出为中性；重新出声立即恢复', () => {
    let state = active(EMPTY_FOLLOW_PITCH_GUIDE_STATE, 60.3);
    expect(state.guide).toMatchObject({ direction: 'high', cents: 30 });
    for (let frame = 1; frame <= FOLLOW_GUIDE_RULES.holdFrames; frame += 1) {
      state = active(state, null);
      expect(state.guide).toMatchObject({ direction: 'high', cents: 30 });
      expect(state.silentFrames).toBe(frame);
    }
    state = active(state, null);
    expect(state.guide).toEqual(IDLE_FOLLOW_PITCH_GUIDE);
    expect(state.silentFrames).toBe(4);

    state = active(state, 59.7);
    expect(state.guide).toMatchObject({ direction: 'low', cents: -30 });
    expect(state.silentFrames).toBe(0);
  });

  it('目标音切换时立即丢弃旧引导，不沿用旧方向或断音保留', () => {
    let state = active(EMPTY_FOLLOW_PITCH_GUIDE_STATE, 60.5, 60);
    expect(state.guide.direction).toBe('high');
    state = active(state, 60.5, 62);
    expect(state.guide).toMatchObject({ direction: 'low', cents: -150 });

    const held = active({ ...EMPTY_FOLLOW_PITCH_GUIDE_STATE, targetMidi: 60, guide: state.guide }, 60.5, 60);
    const switched = active(held, null, 62);
    expect(switched.guide).toEqual(IDLE_FOLLOW_PITCH_GUIDE);
    expect(switched.targetMidi).toBe(62);
  });

  it('文字兜底按方向、音分与八度生成', () => {
    expect(formatFollowPitchGuide(IDLE_FOLLOW_PITCH_GUIDE)).toBe('');
    expect(formatFollowPitchGuide(classifyFollowPitchGuide(midi(60), 60, true))).toBe('已对准');
    expect(formatFollowPitchGuide(classifyFollowPitchGuide(midi(60.32), 60, true))).toBe('比目标高 32 音分');
    expect(formatFollowPitchGuide(classifyFollowPitchGuide(midi(59.68), 60, true))).toBe('比目标低 32 音分');
    expect(formatFollowPitchGuide(classifyFollowPitchGuide(midi(72), 60, true))).toBe('比目标高八度');
    expect(formatFollowPitchGuide(classifyFollowPitchGuide(midi(48), 60, true))).toBe('比目标低八度');
  });
});
