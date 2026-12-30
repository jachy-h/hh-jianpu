import { detectPitch } from '../../services/pitch';
import { SAMPLE_RATE, type MelodyNote } from './transcription';

/** 按 20ms 步幅跟踪单音。短暂偏离交给同音合并，能量重新上升则保留起音。 */
export function trackMono(samples: Float32Array, progress?: (value: number) => void) {
  const notes: MelodyNote[] = [];
  let previous = 0;
  const hop = SAMPLE_RATE / 50;
  for (let i = 0; i < samples.length; i += hop) {
    if (i % (hop * 10) === 0) progress?.(i / samples.length);
    const frame = samples.subarray(Math.max(0, i - 300), i + 724);
    const { midi, rms } = detectPitch(frame, SAMPLE_RATE, {
      minCorrelation: 0.68,
      checkHarmonics: true,
      maxFrequency: 2400,
    });
    const onset = rms > previous * 1.65 ? 1 : 0;
    previous = rms;
    if (midi === null) continue;
    const last = notes[notes.length - 1];
    const pitch = Math.round(midi);
    const start = i / SAMPLE_RATE;
    const end = Math.min(samples.length, i + hop) / SAMPLE_RATE;
    if (last?.midi === pitch && last.end === start && !onset) last.end = end;
    else notes.push({ start, end, midi: pitch, onset, strength: Math.min(1, 0.5 + 2 * rms) });
  }
  return notes;
}
