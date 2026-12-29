import { detectPitch } from '../services/pitch';
import { createToneGate } from '../utils/toneGate';
import { describe, expect, it } from 'vitest';
import { parse, type Score } from '@hh-jianpu/core';
import {
  EMPTY_FOLLOW_DETECTOR_STATE, applyScoreFollowAction, consumeFollowPitchFrame,
  createScoreFollowProgress, createScoreFollowSteps, getCurrentScoreFollowStep,
  updateScoreFollowProgress, type FollowDetectorState, type FollowPitchFrame, type ScoreFollowStep,
} from '../utils/instrumentScoreFollow';

function parseScore(source: string): Score {
  const { score, errors } = parse(source);
  if (!score || errors.length > 0) throw new Error(errors[0]?.message ?? '测试曲谱解析失败');
  return score;
}

const frame = (midi: number | null, energy = 0.2): FollowPitchFrame => ({ midi, energy });

function feed(
  state: FollowDetectorState,
  frames: readonly FollowPitchFrame[],
) {
  let current = state;
  const events: number[] = [];
  for (const item of frames) {
    const result = consumeFollowPitchFrame(current, item);
    current = result.state;
    if (result.event) events.push(result.event.midi);
  }
  return { state: current, events };
}

const three = (midi: number | null, energy = 0.2): FollowPitchFrame[] => [frame(midi, energy), frame(midi, energy), frame(midi, energy)];

const manualSteps = (midis: readonly number[]): readonly ScoreFollowStep[] => midis.map((midi, index) => ({
  index,
  midi,
  pitch: `M${midi}`,
  notation: { pitch: 1, octave: 0 },
  measureNumber: 1,
  startBeat: index,
  durationBeats: 1,
}));

const event = (midi: number) => ({ midi, continuousMidi: midi, cents: 0 });

describe('跟练步骤生成', () => {
  it('只提取发声音符，跳过休止与延长线，并保留原谱索引', () => {
    const steps = createScoreFollowSteps(parseScore('调号：C\nQ 1 0 2 - | 3 4 5 6 |'));
    expect(steps.map(step => step.midi)).toEqual([60, 62, 64, 65, 67, 69]);
    expect(steps.map(step => step.index)).toEqual([0, 2, 4, 5, 6, 7]);
    expect(steps[0]).toMatchObject({ pitch: 'C4', notation: { pitch: 1, octave: 0 }, measureNumber: 1 });
  });

  it('忽略倚音与下声部，只跟上声部主旋律', () => {
    const grace = createScoreFollowSteps(parseScore('调号：C\nQ ^4/ 5 - 3 - |'));
    expect(grace.map(step => step.midi)).toEqual([67, 64]);

    const duet = createScoreFollowSteps(parseScore('调号：C\nQ[upper] 3 0 2 1 |\nQ[lower] 1 - 4 4 |'));
    expect(duet.map(step => step.midi)).toEqual([64, 62, 60]);
  });

  it('反复段按实际播放顺序展开，仍指向同一谱面音符', () => {
    const steps = createScoreFollowSteps(parseScore("调号：C\nQ ||: 1' 2' 0 0 :|| 3' - - - ||"));
    expect(steps.map(step => step.midi)).toEqual([72, 74, 72, 74, 76]);
    expect(steps.map(step => step.index)).toEqual([0, 1, 0, 1, 4]);
  });

  it('全休止曲谱没有可跟练步骤', () => {
    expect(createScoreFollowSteps(parseScore('Q 0 0 0 0 |'))).toEqual([]);
  });
});

describe('跟练起音提取', () => {
  it('稳定若干帧后才形成一次发音，持续同音不重复触发', () => {
    const first = feed(EMPTY_FOLLOW_DETECTOR_STATE, [frame(60), frame(60)]);
    expect(first.events).toEqual([]);
    const third = consumeFollowPitchFrame(first.state, frame(60));
    expect(third.event).toMatchObject({ midi: 60, continuousMidi: 60, cents: 0 });
    const held = feed(third.state, [frame(60), frame(60), frame(60), frame(60)]);
    expect(held.events).toEqual([]);
  });

  it('短暂单帧噪声或不足三轮的跳动不发音', () => {
    const noise = feed(EMPTY_FOLLOW_DETECTOR_STATE, [frame(null), frame(64), frame(64), frame(null), frame(65), frame(65)]);
    expect(noise.events).toEqual([]);
  });

  it('换到不同音高时直接形成新音；稳定窗口内的抖动不触发', () => {
    const first = feed(EMPTY_FOLLOW_DETECTOR_STATE, three(60));
    expect(first.events).toEqual([60]);
    const moving = feed(first.state, [frame(64), frame(64.01), frame(64.02)]);
    expect(moving.events).toEqual([64]);
    const unstable = feed(moving.state, [frame(67), frame(65), frame(67), frame(65), frame(67)]);
    expect(unstable.events).toEqual([]);
  });

  it('同音反复需要断开间隙，单帧短暂丢失不重复触发', () => {
    const first = feed(EMPTY_FOLLOW_DETECTOR_STATE, three(60));
    expect(first.events).toEqual([60]);
    const brief = feed(first.state, [frame(null), ...three(60)]);
    expect(brief.events).toEqual([]);
    const gap = feed(brief.state, [frame(null), frame(null), ...three(60)]);
    expect(gap.events).toEqual([60]);
  });

  it('同音能量明显下探再恢复时视为重新起音；持续低能量不触发', () => {
    const first = feed(EMPTY_FOLLOW_DETECTOR_STATE, [...three(60, 0.5), frame(60, 0.5)]);
    expect(first.events).toEqual([60]);
    const dip = feed(first.state, [frame(60, 0.1), frame(60, 0.08)]);
    expect(dip.events).toEqual([]);
    const stillLow = feed(dip.state, [frame(60, 0.1), frame(60, 0.1), frame(60, 0.1), frame(60, 0.1)]);
    expect(stillLow.events).toEqual([]);
    const recovered = feed(stillLow.state, [frame(60, 0.4), frame(60, 0.45), frame(60, 0.42)]);
    expect(recovered.events).toEqual([60]);
  });

  it('静音帧本身不会产生音高事件', () => {
    const silent = feed(EMPTY_FOLLOW_DETECTOR_STATE, [frame(null), frame(null), frame(null), frame(null)]);
    expect(silent.events).toEqual([]);
    expect(silent.state.gapFrames).toBe(4);
  });
});

describe('跟练进度状态机', () => {
  const steps = manualSteps([60, 62, 64, 65]);
  const run = (sequence: readonly number[], start = createScoreFollowProgress()) => {
    let progress = start;
    let feedback = updateScoreFollowProgress(progress, steps, event(-1)).feedback;
    for (const midi of sequence) {
      const next = updateScoreFollowProgress(progress, steps, event(midi));
      progress = next.progress;
      feedback = next.feedback;
    }
    return { progress, feedback };
  };

  it('按顺序命中当前音才前进，最后一个音后完成', () => {
    const one = updateScoreFollowProgress(createScoreFollowProgress(), steps, event(60));
    expect(one.progress).toEqual({ cursor: 1, pending: null });
    expect(one.feedback).toEqual({ kind: 'advance', stepIndex: 0 });
    const two = updateScoreFollowProgress(one.progress, steps, event(62));
    expect(two.progress.cursor).toBe(2);
    const done = run([60, 62, 64, 65]);
    expect(done.progress).toEqual({ cursor: 4, pending: null });
    expect(done.feedback).toEqual({ kind: 'complete' });
    expect(getCurrentScoreFollowStep(steps, done.progress)).toBeNull();
  });

  it('错音停住且不自动后退，并保留八度提示', () => {
    const start = createScoreFollowProgress();
    const wrong = updateScoreFollowProgress(start, steps, event(61));
    expect(wrong.progress).toEqual(start);
    expect(wrong.feedback).toEqual({ kind: 'mismatch', stepIndex: 0, detectedMidi: 61, octaveShift: 0 });

    const high = updateScoreFollowProgress(start, steps, event(72));
    expect(high.progress).toEqual(start);
    expect(high.feedback).toMatchObject({ kind: 'mismatch', detectedMidi: 72, octaveShift: 1 });

    const low = updateScoreFollowProgress(start, steps, event(48));
    expect(low.feedback).toMatchObject({ kind: 'mismatch', octaveShift: -1 });
  });

  it('听到后面的单个音只记候选，不立即跳转；随后吹当前音回到正轨', () => {
    const start = createScoreFollowProgress();
    const candidate = updateScoreFollowProgress(start, steps, event(64));
    expect(candidate.progress).toEqual({ cursor: 0, pending: { matchedIndex: 2, count: 1 } });
    expect(candidate.feedback).toEqual({ kind: 'pending', candidateStepIndex: 2 });
    const corrected = updateScoreFollowProgress(candidate.progress, steps, event(60));
    expect(corrected.progress).toEqual({ cursor: 1, pending: null });
    expect(corrected.feedback).toEqual({ kind: 'advance', stepIndex: 0 });
  });

  it('漏吹一个音时，连续命中后两个音才确认跳转', () => {
    const start = createScoreFollowProgress();
    const first = updateScoreFollowProgress(start, steps, event(62));
    expect(first.feedback).toEqual({ kind: 'pending', candidateStepIndex: 1 });
    const second = updateScoreFollowProgress(first.progress, steps, event(64));
    expect(second.progress).toEqual({ cursor: 3, pending: null });
    expect(second.feedback).toEqual({ kind: 'advance', stepIndex: 2 });
    const done = updateScoreFollowProgress(second.progress, steps, event(65));
    expect(done.feedback).toEqual({ kind: 'complete' });
  });

  it('漏吹多个音时同样需要连续确认；中间夹错音会清空候选', () => {
    const start = createScoreFollowProgress();
    const first = updateScoreFollowProgress(start, steps, event(64));
    const broken = updateScoreFollowProgress(first.progress, steps, event(61));
    expect(broken.progress).toEqual({ cursor: 0, pending: null });
    const nonConsecutive = run([62, 65], start);
    expect(nonConsecutive.progress).toEqual({ cursor: 0, pending: { matchedIndex: 3, count: 1 } });
    const skipTwo = run([64, 65], start);
    expect(skipTwo.progress).toEqual({ cursor: 4, pending: null });
    expect(skipTwo.feedback).toEqual({ kind: 'complete' });
  });

  it('前瞻范围有限，远处的音不记录候选', () => {
    const longSteps = manualSteps([60, 62, 64, 65, 67, 69]);
    const start = createScoreFollowProgress();
    const within = updateScoreFollowProgress(start, longSteps, event(65), { lookaheadSteps: 4 });
    expect(within.feedback).toEqual({ kind: 'pending', candidateStepIndex: 3 });
    const beyond = updateScoreFollowProgress(start, longSteps, event(69), { lookaheadSteps: 4 });
    expect(beyond.progress).toEqual(start);
    expect(beyond.feedback).toMatchObject({ kind: 'mismatch', stepIndex: 0 });
  });

  it('前瞻候选优先延续，不被重复音型误认成新候选', () => {
    const repeated = manualSteps([60, 62, 62, 64, 65]);
    const start = createScoreFollowProgress();
    const first = updateScoreFollowProgress(start, repeated, event(62));
    expect(first.progress.pending).toEqual({ matchedIndex: 1, count: 1 });
    const second = updateScoreFollowProgress(first.progress, repeated, event(62));
    expect(second.progress.cursor).toBe(3);
    expect(second.feedback).toEqual({ kind: 'advance', stepIndex: 2 });
  });

  it('手动重来、上一音、跳过此音与完成后回退', () => {
    const start = createScoreFollowProgress();
    const progressed = run([60, 62]).progress;
    expect(progressed.cursor).toBe(2);
    expect(applyScoreFollowAction(progressed, 'previous', steps.length)).toEqual({ cursor: 1, pending: null });
    expect(applyScoreFollowAction({ cursor: 1, pending: { matchedIndex: 2, count: 1 } }, 'previous', steps.length))
      .toEqual({ cursor: 0, pending: null });
    expect(applyScoreFollowAction(start, 'previous', steps.length)).toEqual({ cursor: 0, pending: null });
    expect(applyScoreFollowAction(progressed, 'next', steps.length)).toEqual({ cursor: 3, pending: null });
    expect(applyScoreFollowAction({ cursor: 3, pending: null }, 'next', steps.length)).toEqual({ cursor: 4, pending: null });
    expect(applyScoreFollowAction({ cursor: 4, pending: null }, 'next', steps.length)).toEqual({ cursor: 4, pending: null });
    expect(applyScoreFollowAction({ cursor: 4, pending: null }, 'previous', steps.length)).toEqual({ cursor: 3, pending: null });
    expect(applyScoreFollowAction({ cursor: 3, pending: { matchedIndex: 4, count: 1 } }, 'restart', steps.length))
      .toEqual({ cursor: 0, pending: null });
    expect(applyScoreFollowAction(progressed, 'next', 0)).toEqual({ cursor: 0, pending: null });
  });

  it('完成后重复事件保持完成状态', () => {
    const done = run([60, 62, 64, 65]).progress;
    const again = updateScoreFollowProgress(done, steps, event(60));
    expect(again.progress).toEqual(done);
    expect(again.feedback).toEqual({ kind: 'complete' });
  });

  it('真实谱面的步骤可以按音序跟完', () => {
    const realSteps = createScoreFollowSteps(parseScore('调号：D\nQ 1 2 3 4 | 1 - 0 5 |'));
    let progress = createScoreFollowProgress();
    for (const midi of realSteps.map(step => step.midi)) {
      progress = updateScoreFollowProgress(progress, realSteps, event(midi)).progress;
    }
    expect(progress.cursor).toBe(realSteps.length);
    expect(progress.pending).toBeNull();
  });
});

it('快速跟练在连续换音时识别每个 96ms 音，强过滤下不重复推进', () => {
  const gate = createToneGate();
  const input = [72,74,72,76,74,72];
  const rate = 24000;
  const audio = new Float32Array(6 * 384 * input.length);
  input.forEach((midi,i) => {
    for(let j=0;j<2304;j++) audio[i*2304+j] = 0.16*Math.sin(2*Math.PI*440*2**((midi-69)/12)*j/rate);
  });
  let state = EMPTY_FOLLOW_DETECTOR_STATE;
  const events:number[] = [];
  for(let end=768;end<=audio.length;end+=384) {
    const signal = detectPitch(audio.subarray(end-512,end),rate,{minCorrelation:0.88,maxFrequency:2500,checkHarmonics:true});
    const result = consumeFollowPitchFrame(state,frame(gate.accept(signal,'strong'),signal.rms));
    state = result.state;
    if(result.event) events.push(result.event.midi);
  }
  expect(events).toEqual(input);
});
