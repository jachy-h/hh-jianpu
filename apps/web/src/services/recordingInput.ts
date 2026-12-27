import type { KeyName } from '@hh-jianpu/core';
import { basePitch } from '../utils/followOctave';
import { FOLLOW_INSTRUMENTS, getDefaultFollowTuning, type FollowInstrumentKind } from '../utils/followInstruments';
import { TUNING_PRACTICE } from '../utils/instrumentPractice';

export interface RecordingInput {
  instrument: FollowInstrumentKind;
  octave: number;
  noiseSuppression: boolean;
}

const storageKey = 'hh-jianpu-recording-input';
const defaults: RecordingInput = { instrument: 'harmonica', octave: 0, noiseSuppression: true };

export function recordingRange(input: RecordingInput, key: KeyName) {
  const tuning = getDefaultFollowTuning(input.instrument);
  const { notes } = TUNING_PRACTICE[tuning.id];
  const shift = basePitch(key) - basePitch(tuning.key);
  const delta = shift + (input.instrument === 'whistle' ? input.octave * 12 : 0);
  return { min: notes[0].midi + delta, max: notes[notes.length - 1].midi + delta, shift };
}

export function readRecordingInput(): RecordingInput {
  try {
    const value = JSON.parse(localStorage.getItem(storageKey) ?? 'null');
    if (FOLLOW_INSTRUMENTS.some(item => item.id === value?.instrument)
      && typeof value.noiseSuppression === 'boolean' && Number.isInteger(value.octave)
      && value.octave >= -1 && value.octave <= 3) {
      const { min, max } = recordingRange(value, 'C');
      const pitch = 60 + value.octave * 12;
      if (value.instrument === 'whistle' ? Math.abs(value.octave) <= 1 : pitch >= min && pitch <= max) return value;
    }
  } catch { /* 隐私模式下使用默认设置 */ }
  return defaults;
}

export function saveRecordingInput(input: RecordingInput) {
  try { localStorage.setItem(storageKey, JSON.stringify(input)); }
  catch { /* 当前会话仍然有效 */ }
}

export function recordingConstraints(input = defaults): MediaTrackConstraints {
  return { channelCount: 1, noiseSuppression: input.noiseSuppression, echoCancellation: false, autoGainControl: false };
}

// 仅将评分和曲线映射回谱面八度，保留原始录音。
export function relativePitch(midi: number, octave: number) {
  return Number((midi - octave * 12).toFixed(1));
}
