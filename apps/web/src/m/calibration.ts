import { KEY_SEMITONE_OFFSET } from '@hh-jianpu/core';
import { getMInstrument, M_CALIBRATION_STEPS, M_CALIBRATION_TEXT } from './config';
import type { MInstrumentCalibration, MInstrumentKey, MPreferences } from './types';
import { formatFollowPitch } from '../utils/instrumentFollow';
import { CALIBRATION_RULES } from '../utils/instrumentFollowConfig';

const MAX_STABILITY_SPREAD_CENTS = Math.round(CALIBRATION_RULES.maxSpanSemitones * 100);

export interface MCalibrationObservation {
  readonly stepIndex: number;
  readonly midi: number;
  readonly spreadCents: number;
}

export interface MCalibrationStepResult {
  readonly degree: '1' | '3' | '5';
  readonly pitchLabel: string;
  readonly deviationCents: number;
  readonly spreadCents: number;
}

export interface MCalibrationResult {
  readonly offsetCents: number;
  readonly stabilityCents: number;
  readonly consistencyCents: number;
  readonly steps: readonly MCalibrationStepResult[];
}

export type MCalibrationInference =
  | { readonly status: 'incomplete' }
  | {
    readonly status: 'retry';
    readonly stepIndex: number;
    readonly reason: 'unstable' | 'interval' | 'wrong-note';
    readonly spreadCents?: number;
    readonly residualCents?: number;
  }
  | { readonly status: 'complete'; readonly result: MCalibrationResult };

export interface MCalibrationPitchMatch {
  readonly ok: true;
  readonly deviationCents: number;
  readonly pitchLabel: string;
}

export interface MCalibrationPitchMismatch {
  readonly ok: false;
  readonly expectedDegree: string;
  readonly detectedPitch: string;
}

/** 校准完成后写入全局偏好的字段，供曲谱播放页与小工具共用。 */
export function calibrationPreferencePatch(
  calibration: MInstrumentCalibration,
): Pick<MPreferences, 'instrumentId' | 'instrumentKey' | 'instrumentCalibration'> {
  return {
    instrumentId: calibration.instrumentId,
    instrumentKey: calibration.key,
    instrumentCalibration: calibration,
  };
}

export function mCalibrationSavedNotice(calibration: MInstrumentCalibration): string {
  return M_CALIBRATION_TEXT.savedToast(getMInstrument(calibration.instrumentId, calibration.key).short);
}

function normalizePc(value: number): number {
  return ((value % 12) + 12) % 12;
}

function median(values: readonly number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0 ? (sorted[middle - 1] + sorted[middle]) / 2 : sorted[middle];
}

function normalizeZero(value: number): number {
  return value === 0 ? 0 : value;
}

export function expectedMCalibrationPitchClass(key: MInstrumentKey, stepIndex: number): number {
  const step = M_CALIBRATION_STEPS[stepIndex];
  if (!step) throw new Error(`缺少第 ${stepIndex + 1} 步校准设置`);
  return normalizePc(KEY_SEMITONE_OFFSET[key] + step.semitone);
}

export function matchMCalibrationPitch(
  key: MInstrumentKey,
  stepIndex: number,
  midi: number,
): MCalibrationPitchMatch | MCalibrationPitchMismatch {
  const step = M_CALIBRATION_STEPS[stepIndex];
  if (!step) throw new Error(`缺少第 ${stepIndex + 1} 步校准设置`);
  const rounded = Math.round(midi);
  const expectedPc = expectedMCalibrationPitchClass(key, stepIndex);
  if (normalizePc(rounded) !== expectedPc) {
    return {
      ok: false,
      expectedDegree: step.degree,
      detectedPitch: formatFollowPitch(rounded),
    };
  }
  return {
    ok: true,
    deviationCents: normalizeZero(Math.round((midi - rounded) * 100)),
    pitchLabel: formatFollowPitch(rounded),
  };
}

/** 按所选调验证 1、3、5 三个参考音，联合计算整体偏差、稳定度与参考音一致性。 */
export function inferMCalibration(
  key: MInstrumentKey,
  input: readonly MCalibrationObservation[],
): MCalibrationInference {
  const observations = [...input].sort((a, b) => a.stepIndex - b.stepIndex);
  const presentSteps = new Set(observations.map(item => item.stepIndex));
  const valid = observations.length === M_CALIBRATION_STEPS.length
    && M_CALIBRATION_STEPS.every((_, index) => presentSteps.has(index))
    && observations.every(item => Number.isFinite(item.midi) && Number.isFinite(item.spreadCents));
  if (!valid) return { status: 'incomplete' };

  const unstable = observations.reduce<MCalibrationObservation | null>((worst, item) => {
    if (item.spreadCents <= MAX_STABILITY_SPREAD_CENTS) return worst;
    return !worst || item.spreadCents > worst.spreadCents ? item : worst;
  }, null);
  if (unstable) {
    return { status: 'retry', stepIndex: unstable.stepIndex, reason: 'unstable', spreadCents: unstable.spreadCents };
  }

  const matches = observations.map(item => ({
    item,
    match: matchMCalibrationPitch(key, item.stepIndex, item.midi),
  }));
  const mismatch = matches.find(entry => !entry.match.ok);
  if (mismatch) {
    return { status: 'retry', stepIndex: mismatch.item.stepIndex, reason: 'wrong-note' };
  }

  const deviations = matches.map(entry => {
    if (!entry.match.ok) throw new Error('参考音与所选调不符');
    return entry.match.deviationCents;
  });
  const overallCents = Math.round(median(deviations));
  const residuals = deviations.map(value => normalizeZero(value - overallCents));
  let worstIndex = 0;
  for (let index = 1; index < residuals.length; index += 1) {
    if (Math.abs(residuals[index]) > Math.abs(residuals[worstIndex])) worstIndex = index;
  }
  const worstResidual = residuals[worstIndex];
  if (Math.abs(worstResidual) > CALIBRATION_RULES.stepToleranceCents) {
    return {
      status: 'retry',
      stepIndex: observations[worstIndex].stepIndex,
      reason: 'interval',
      residualCents: worstResidual,
    };
  }

  const steps = observations.map((item, index) => {
    const step = M_CALIBRATION_STEPS[item.stepIndex];
    const match = matches[index].match;
    if (!step || !match.ok) throw new Error('校准结果缺少参考音');
    return {
      degree: step.degree,
      pitchLabel: match.pitchLabel,
      deviationCents: match.deviationCents,
      spreadCents: Math.round(item.spreadCents),
    } satisfies MCalibrationStepResult;
  });
  return {
    status: 'complete',
    result: {
      offsetCents: overallCents,
      stabilityCents: Math.round(Math.max(...observations.map(item => item.spreadCents))),
      consistencyCents: Math.round(Math.max(...residuals.map(Math.abs))),
      steps,
    },
  };
}
