import type { KeyName } from '@hh-jianpu/core';
import { basePitch } from '../utils/followOctave';
import { getDefaultFollowTuning, type FollowInstrumentKind } from '../utils/followInstruments';
import { isRecordingInstrument, recordingProfile, type RecordingInstrument } from './recordingInstruments';
import { KEY_OPTIONS } from './recordingKeyPrompt';
import { TUNING_PRACTICE } from '../utils/instrumentPractice';

export interface RecordingInput {
  instrument: RecordingInstrument;
  octave: number;
  noiseSuppression: boolean;
}

const storageKey = 'hh-jianpu-recording-input';
const defaults: RecordingInput = { instrument: 'harmonica', octave: 0, noiseSuppression: true };

export function recordingRange(input: RecordingInput, key: KeyName) {
  const profile = recordingProfile(input.instrument);
  if (profile) return { min: profile.min, max: profile.max, shift: 0 };
  const tuning = getDefaultFollowTuning(input.instrument as FollowInstrumentKind);
  const { notes } = TUNING_PRACTICE[tuning.id];
  const shift = basePitch(key) - basePitch(tuning.key);
  const delta = shift + (input.instrument === 'whistle' ? input.octave * 12 : 0);
  return { min: notes[0].midi + delta, max: notes[notes.length - 1].midi + delta, shift };
}

export function recordingOctaves(instrument: RecordingInstrument, key: KeyName, min: number, max: number) {
  if (instrument === 'whistle') return [-1, 0, 1];
  return [-2, -1, 0, 1, 2, 3].filter(octave => {
    const pitch = basePitch(key) + octave * 12;
    return pitch >= min && pitch <= max;
  });
}

export function fitRecordingInput(input: RecordingInput, key: KeyName) {
  const { min, max } = recordingRange(input, key);
  const options = recordingOctaves(input.instrument, key, min, max);
  const preferred = recordingProfile(input.instrument)?.octave ?? 0;
  const fallback = options.find(n => n === preferred) ?? options.reduce((a, b) =>
    Math.abs(b - preferred) < Math.abs(a - preferred) ? b : a, options[0] ?? 0);
  return { ...input, octave: options.includes(input.octave) ? input.octave : fallback };
}

export function instrumentSettings(instrument: RecordingInstrument) {
  const profile = recordingProfile(instrument);
  const key = profile?.key ?? getDefaultFollowTuning(instrument as FollowInstrumentKind).key;
  try {
    const saved = JSON.parse(localStorage.getItem(storageKey + ':' + instrument) ?? 'null');
    if (KEY_OPTIONS.includes(saved?.key) && Number.isInteger(saved.octave)) {
      return { key: saved.key as KeyName, octave: saved.octave as number };
    }
  } catch { /* 使用乐器默认值 */ }
  return { key, octave: profile?.octave ?? 0 };
}

export function readRecordingInput(): RecordingInput {
  try {
    const value = JSON.parse(localStorage.getItem(storageKey) ?? 'null');
    if (isRecordingInstrument(value?.instrument) && typeof value.noiseSuppression === 'boolean'
      && Number.isInteger(value.octave)) {
      return fitRecordingInput(value, instrumentSettings(value.instrument).key);
    }
  } catch { /* 隐私模式下使用默认设置 */ }
  return defaults;
}

export function saveRecordingInput(input: RecordingInput, key?: KeyName) {
  try {
    localStorage.setItem(storageKey, JSON.stringify(input));
    if (key) localStorage.setItem(storageKey + ':' + input.instrument, JSON.stringify({ key, octave: input.octave }));
  }
  catch { /* 当前会话仍然有效 */ }
}

export function recordingConstraints(input = defaults): MediaTrackConstraints {
  return { channelCount: 1, noiseSuppression: input.noiseSuppression, echoCancellation: false, autoGainControl: false };
}

// 仅将评分和曲线映射回谱面八度，保留原始录音。
export function relativePitch(midi: number, octave: number) {
  return Number((midi - octave * 12).toFixed(1));
}
