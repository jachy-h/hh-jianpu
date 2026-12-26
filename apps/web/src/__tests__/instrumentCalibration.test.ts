import { describe, expect, it } from 'vitest';
import {
  CALIBRATION_KEY_NAMES,
  assessCalibrationFrames,
  formatCalibrationOffset,
  formatCalibrationStability,
  formatCalibrationStepDeviation,
  formatDetectedPitch,
  inferInstrumentCalibration,
  type CalibrationObservation,
} from '../utils/instrumentCalibration';
import { CALIBRATION_INSTRUMENTS } from '../utils/instrumentFollowConfig';

function observationsFor(
  instrument: keyof typeof CALIBRATION_INSTRUMENTS,
  baseMidi: number,
  offsetSemitones: number,
  spreads: readonly number[] = [6, 8, 7],
): CalibrationObservation[] {
  return CALIBRATION_INSTRUMENTS[instrument].steps.map((step, index) => ({
    stepIndex: index,
    midi: baseMidi + step.offsetSemitones + offsetSemitones,
    spreadCents: spreads[index],
  }));
}

describe('乐器定调：稳定窗口与联合推断', () => {
  it('连续稳定帧达到窗口才可采集，并给出中位音高和跨度', () => {
    const frames = [62, 62.02, 61.98, 62.01, 61.99];
    expect(assessCalibrationFrames(frames)).toEqual({ status: 'waiting', frames: 5 });
    const stable = [...frames, 62.03, 61.97, 62, 62.02, 61.98];
    expect(assessCalibrationFrames(stable)).toMatchObject({ status: 'ready', frames: 10, centerMidi: 62, spreadCents: 6 });
  });

  it('稳定窗口内跨度超过上限时提示波动，不采集', () => {
    const frames = [62, 62.05, 62.01, 62.2, 62, 62.03, 62.02, 61.98, 62.01, 62];
    expect(assessCalibrationFrames(frames)).toMatchObject({ status: 'unstable', frames: 10 });
  });

  it('洞箫/笛子三步识别 G 调与筒音 D4', () => {
    for (const instrument of ['xiao', 'dizi'] as const) {
      const result = inferInstrumentCalibration(instrument, observationsFor(instrument, 62, 0));
      expect(result).toMatchObject({
        status: 'complete',
        result: {
          instrument,
          keyLabel: 'G 调',
          baseName: '筒音',
          baseMidi: 62,
          basePitch: 'D4',
          offsetCents: 0,
          stabilityCents: 8,
          consistencyCents: 0,
        },
      });
    }
  });

  it('把正负整体偏差合并到同一次判断，仍识别同一调', () => {
    const flat = inferInstrumentCalibration('xiao', observationsFor('xiao', 62, -0.3, [8, 10, 7]));
    expect(flat).toMatchObject({
      status: 'complete',
      result: { keyLabel: 'G 调', basePitch: 'D4', offsetCents: -30, stabilityCents: 10, consistencyCents: 0 },
    });
    const sharp = inferInstrumentCalibration('dizi', observationsFor('dizi', 62, 0.28, [5, 6, 8]));
    expect(sharp).toMatchObject({
      status: 'complete',
      result: { keyLabel: 'G 调', offsetCents: 28, stabilityCents: 8 },
    });
  });

  it('十二个半音调都能由基准音推导', () => {
    for (let baseMidi = 60; baseMidi <= 71; baseMidi += 1) {
      const result = inferInstrumentCalibration('xiao', observationsFor('xiao', baseMidi, 0));
      if (result.status !== 'complete') throw new Error('应完成定调');
      expect(result.result.keyLabel).toBe(`${CALIBRATION_KEY_NAMES[(baseMidi + 5) % 12]} 调`);
      expect(result.result.baseMidi).toBe(baseMidi);
    }
  });

  it('半音阶口琴以第 1 孔吹音为主音，并支持其它调与八度', () => {
    const c = inferInstrumentCalibration('harmonica', observationsFor('harmonica', 60, 0));
    expect(c).toMatchObject({
      status: 'complete',
      result: { keyLabel: 'C 调', baseName: '基准音', basePitch: 'C4', offsetCents: 0 },
    });
    const dFlat = inferInstrumentCalibration('harmonica', observationsFor('harmonica', 61, -0.2));
    expect(dFlat).toMatchObject({
      status: 'complete',
      result: { keyLabel: 'D♭ 调', basePitch: 'C♯4', offsetCents: -20 },
    });
    const highD = inferInstrumentCalibration('harmonica', observationsFor('harmonica', 74, 0));
    expect(highD).toMatchObject({
      status: 'complete',
      result: { keyLabel: 'D 调', baseMidi: 74, basePitch: 'D5' },
    });
  });

  it('某个音与另外两个音的音程不符时只指出重吹该步', () => {
    const observations = observationsFor('xiao', 62, 0);
    observations[1] = { ...observations[1], midi: observations[1].midi + 0.8 };
    expect(inferInstrumentCalibration('xiao', observations)).toMatchObject({
      status: 'retry',
      stepIndex: 1,
      reason: 'interval',
      residualCents: 80,
    });

    const orderShuffled = [observations[2], observations[0], { ...observations[1], midi: 67 }];
    expect(inferInstrumentCalibration('xiao', orderShuffled)).toEqual(expect.objectContaining({ status: 'complete' }));
  });

  it('单步波动超过阈值时优先要求重吹，不继续推断调', () => {
    const observations = observationsFor('xiao', 62, 0, [5, 24, 5]);
    expect(inferInstrumentCalibration('xiao', observations)).toMatchObject({
      status: 'retry',
      stepIndex: 1,
      reason: 'unstable',
      spreadCents: 24,
    });
  });

  it('整体偏差靠近半音边界时要求复测第 1 音，确认后完成', () => {
    const first = inferInstrumentCalibration('xiao', observationsFor('xiao', 62, 0.43));
    expect(first).toMatchObject({ status: 'confirm', stepIndex: 0 });
    expect(inferInstrumentCalibration('xiao', observationsFor('xiao', 62, 0.43), true)).toEqual({ status: 'incomplete' });
    const confirmedObservations = [
      ...observationsFor('xiao', 62, 0.43),
      { stepIndex: 0, midi: 62.45, spreadCents: 6 },
    ];
    const confirmed = inferInstrumentCalibration('xiao', confirmedObservations, true);
    expect(confirmed).toMatchObject({
      status: 'complete',
      result: { keyLabel: 'G 调', offsetCents: 43, stabilityCents: 8 },
    });
    if (confirmed.status !== 'complete') throw new Error('确认后应完成');
    expect(confirmed.result.steps).toHaveLength(3);
  });

  it('缺少任一步时返回未完成；复测中某步偏差大时仍只重吹该步', () => {
    expect(inferInstrumentCalibration('xiao', observationsFor('xiao', 62, 0).slice(0, 2))).toEqual({ status: 'incomplete' });
    const badConfirm = inferInstrumentCalibration('xiao', [
      ...observationsFor('xiao', 62, 0.43),
      { stepIndex: 0, midi: 63.1, spreadCents: 6 },
    ], true);
    expect(badConfirm).toMatchObject({ status: 'retry', stepIndex: 0, reason: 'interval' });
  });

  it('格式化读数：合并偏差、稳定度、检测音与单步偏差', () => {
    expect(formatDetectedPitch(null)).toBeNull();
    expect(formatDetectedPitch(62)).toMatchObject({ pitch: 'D4', cents: 0, text: 'D4 · 0 音分' });
    expect(formatDetectedPitch(61.82)).toMatchObject({ cents: -18, text: 'D4 · 偏低 18 音分' });
    expect(formatDetectedPitch(62.2)).toMatchObject({ cents: 20, text: 'D4 · 偏高 20 音分' });
    expect(formatCalibrationOffset(0)).toBe('整体偏差 0 音分');
    expect(formatCalibrationOffset(-18)).toBe('整体偏低 18 音分');
    expect(formatCalibrationOffset(21)).toBe('整体偏高 21 音分');
    expect(formatCalibrationStability({ stabilityCents: 8, consistencyCents: 12 })).toBe('单音波动 ≤ 8 音分 · 各参考音相差 ≤ 12 音分');
    expect(formatCalibrationStepDeviation(0)).toBe('0 音分');
    expect(formatCalibrationStepDeviation(-12)).toBe('偏低 12 音分');
    expect(formatCalibrationStepDeviation(9)).toBe('偏高 9 音分');
  });
});
