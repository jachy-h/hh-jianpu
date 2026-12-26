import { formatFollowPitch } from './instrumentFollow';
import { CALIBRATION_INSTRUMENTS, CALIBRATION_RULES, type CalibrationInstrumentKind } from './instrumentFollowConfig';

export const CALIBRATION_KEY_NAMES = ['C', 'D♭', 'D', 'E♭', 'E', 'F', 'F♯', 'G', 'A♭', 'A', 'B♭', 'B'] as const;

const MAX_STABILITY_SPREAD_CENTS = Math.round(CALIBRATION_RULES.maxSpanSemitones * 100);

export interface CalibrationObservation {
  readonly stepIndex: number;
  readonly midi: number;
  readonly spreadCents: number;
}

export interface CalibrationStepResult {
  readonly stepIndex: number;
  readonly title: string;
  readonly midi: number;
  readonly pitchLabel: string;
  /** 相对该步应有音高的合并偏差（音分）。 */
  readonly deviationCents: number;
  readonly spreadCents: number;
}

export interface InstrumentCalibrationResult {
  readonly instrument: CalibrationInstrumentKind;
  readonly keyLabel: string;
  readonly baseName: string;
  readonly baseMidi: number;
  readonly basePitch: string;
  /** 合并后的整体音准偏差，正值偏高、负值偏低。 */
  readonly offsetCents: number;
  /** 单音稳定窗口中的最大波动（音分）。 */
  readonly stabilityCents: number;
  /** 三个参考音扣掉相对音程后，相对整体基准的最大偏差（音分）。 */
  readonly consistencyCents: number;
  readonly steps: readonly CalibrationStepResult[];
}

export type CalibrationInference =
  | { readonly status: 'incomplete' }
  | {
    readonly status: 'retry';
    readonly stepIndex: number;
    readonly reason: 'unstable' | 'interval';
    readonly spreadCents?: number;
    readonly residualCents?: number;
  }
  | { readonly status: 'confirm'; readonly stepIndex: 0; readonly baseEstimate: number }
  | { readonly status: 'complete'; readonly result: InstrumentCalibrationResult };

export interface CalibrationWindow {
  readonly status: 'waiting' | 'unstable' | 'ready';
  readonly frames: number;
  readonly centerMidi?: number;
  readonly spreadCents?: number;
}

function median(values: readonly number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0 ? (sorted[middle - 1] + sorted[middle]) / 2 : sorted[middle];
}

function normalizeZero(value: number): number {
  return value === 0 ? 0 : value;
}

/** 判断一段连续有声帧是否已经形成稳定的长音窗口。 */
export function assessCalibrationFrames(frames: readonly number[]): CalibrationWindow {
  const required = CALIBRATION_RULES.stableFrameCount;
  if (frames.length < required) return { status: 'waiting', frames: frames.length };
  const window = frames.slice(-required);
  const spreadSemitones = Math.max(...window) - Math.min(...window);
  if (spreadSemitones > CALIBRATION_RULES.maxSpanSemitones) {
    return { status: 'unstable', frames: window.length };
  }
  return {
    status: 'ready',
    frames: required,
    centerMidi: median(window),
    spreadCents: Math.round(spreadSemitones * 100),
  };
}

/** 格式化实时检测到的音高与音分偏差；无稳定音高时返回 null。 */
export function formatDetectedPitch(midi: number | null): { readonly pitch: string; readonly cents: number; readonly text: string } | null {
  if (midi === null) return null;
  const rounded = Math.round(midi);
  const cents = normalizeZero(Math.round((midi - rounded) * 100));
  const pitch = formatFollowPitch(rounded);
  return {
    pitch,
    cents,
    text: cents === 0 ? `${pitch} · 0 音分` : `${pitch} · ${cents > 0 ? '偏高' : '偏低'} ${Math.abs(cents)} 音分`,
  };
}

/** 联合三步观测推断调、基准音与合并整体偏差；相对音程不符或单步不稳定时指出重吹步骤。 */
export function inferInstrumentCalibration(
  instrument: CalibrationInstrumentKind,
  input: readonly CalibrationObservation[],
  confirmed = false,
): CalibrationInference {
  const spec = CALIBRATION_INSTRUMENTS[instrument];
  const observations = [...input].sort((a, b) => a.stepIndex - b.stepIndex);
  const presentSteps = new Set(observations.map(item => item.stepIndex));
  const hasAllSteps = spec.steps.every((_, index) => presentSteps.has(index))
    && observations.every(item => item.stepIndex >= 0 && item.stepIndex < spec.steps.length
      && Number.isFinite(item.midi) && Number.isFinite(item.spreadCents));
  const expectedCount = confirmed ? spec.steps.length + 1 : spec.steps.length;
  if (!hasAllSteps || observations.length !== expectedCount) return { status: 'incomplete' };

  const unstable = observations.reduce<CalibrationObservation | null>((worst, item) => {
    if (item.spreadCents <= MAX_STABILITY_SPREAD_CENTS) return worst;
    return !worst || item.spreadCents > worst.spreadCents ? item : worst;
  }, null);
  if (unstable) {
    return { status: 'retry', stepIndex: unstable.stepIndex, reason: 'unstable', spreadCents: unstable.spreadCents };
  }

  const aligned = observations.map(item => ({
    ...item,
    base: item.midi - spec.steps[item.stepIndex].offsetSemitones,
  }));
  const baseEstimate = median(aligned.map(item => item.base));
  const residuals = aligned.map(item => normalizeZero(Math.round((item.base - baseEstimate) * 100)));

  let worstIndex = 0;
  for (let index = 1; index < residuals.length; index += 1) {
    if (Math.abs(residuals[index]) > Math.abs(residuals[worstIndex])) worstIndex = index;
  }
  const worstResidual = residuals[worstIndex];
  if (Math.abs(worstResidual) > CALIBRATION_RULES.stepToleranceCents) {
    return {
      status: 'retry',
      stepIndex: aligned[worstIndex].stepIndex,
      reason: 'interval',
      residualCents: worstResidual,
    };
  }

  const roundedBase = Math.round(baseEstimate);
  const rawOffsetCents = (baseEstimate - roundedBase) * 100;
  if (!confirmed && Math.abs(rawOffsetCents) >= CALIBRATION_RULES.boundaryCents) {
    return { status: 'confirm', stepIndex: 0, baseEstimate };
  }

  const baseMidi = roundedBase;
  const offsetCents = normalizeZero(Math.round(rawOffsetCents));
  const keyPc = ((baseMidi + spec.tonicOffsetSemitones) % 12 + 12) % 12;
  const stabilityCents = Math.round(Math.max(...observations.map(item => item.spreadCents)));
  const consistencyCents = Math.round(Math.max(...residuals.map(Math.abs)));
  const steps = spec.steps.map((step, stepIndex) => {
    const matching = aligned.filter(candidate => candidate.stepIndex === stepIndex);
    const item = matching[matching.length - 1];
    if (!item) throw new Error(`缺少第 ${stepIndex + 1} 步定调结果`);
    const expectedMidi = baseMidi + step.offsetSemitones;
    return {
      stepIndex,
      title: step.title,
      midi: item.midi,
      pitchLabel: formatFollowPitch(Math.round(item.midi)),
      deviationCents: normalizeZero(Math.round((item.midi - expectedMidi) * 100)),
      spreadCents: Math.round(item.spreadCents),
    };
  });

  return {
    status: 'complete',
    result: {
      instrument,
      keyLabel: `${CALIBRATION_KEY_NAMES[keyPc]} 调`,
      baseName: spec.baseName,
      baseMidi,
      basePitch: formatFollowPitch(baseMidi),
      offsetCents,
      stabilityCents,
      consistencyCents,
      steps,
    },
  };
}

export function formatCalibrationOffset(offsetCents: number): string {
  if (offsetCents === 0) return '整体偏差 0 音分';
  return `整体${offsetCents < 0 ? '偏低' : '偏高'} ${Math.abs(offsetCents)} 音分`;
}

export function formatCalibrationStability(result: Pick<InstrumentCalibrationResult, 'stabilityCents' | 'consistencyCents'>): string {
  return `单音波动 ≤ ${result.stabilityCents} 音分 · 各参考音相差 ≤ ${result.consistencyCents} 音分`;
}

export function formatCalibrationStepDeviation(cents: number): string {
  if (cents === 0) return '0 音分';
  return `${cents < 0 ? '偏低' : '偏高'} ${Math.abs(cents)} 音分`;
}
