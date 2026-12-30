import { describe, expect, it } from 'vitest';
import { parse, scheduleNotes } from '@hh-jianpu/core';
import { appendMelodySection, estimateGrid, makeDraft, SAMPLE_RATE, selectMelody, type MelodyNote } from '../features/melody-lab/transcription';

describe('听歌识谱实验室', () => {
  it('校准速度和第一拍后仍能定位同一个原音，并生成足拍小节', () => {
    const notes: MelodyNote[] = [
      { midi: 66, start: 0.12, end: 0.37, strength: 0.9 },
      { midi: 71, start: 0.75, end: 2.92, strength: 0.8 },
      { midi: 69, start: 3.04, end: 3.57, strength: 0.7 },
    ];
    const first = makeDraft(notes, { tempo: 100, firstBeat: 0 }, 'G', '校准测试');
    const changed = makeDraft(notes, { tempo: 120, firstBeat: 0.5 }, 'Bb', '校准测试');
    expect(first?.source).not.toEqual(changed?.source);
    for (const draft of [first, changed]) {
      expect(draft?.cues[0].time).toBe(0.12);
      const result = parse(draft!.source);
      expect(result.errors).toEqual([]);
      expect(result.score).not.toBeNull();
      const firstPlayed = scheduleNotes(result.score!, result.score!.metadata.tempo ?? 120)
        .find(event => event.frequency !== null);
      expect(firstPlayed?.frequency).toBeCloseTo(369.994, 2);
    }
  });

  it('保持已有旋律，忽略同时出现的低音与短噪声', () => {
    const notes = selectMelody([
      { midi: 67, start: 0, end: 0.7, strength: 0.73 },
      { midi: 43, start: 0, end: 0.7, strength: 0.95 },
      { midi: 79, start: 0.28, end: 0.32, strength: 0.9 },
      { midi: 69, start: 0.7, end: 1, strength: 0.7 },
    ], 1);
    expect(notes.map(note => note.midi)).toEqual([67, 69]);
  });

  it('长音频分段保留原音时间，并衔接跨段的音符', () => {
    const notes: MelodyNote[] = [];
    appendMelodySection(notes, [
      { midi: 67, start: 23.5, end: 24.5, strength: 0.8 },
    ], 0, 0, 24);
    appendMelodySection(notes, [
      { midi: 67, start: 0.5, end: 1.5, strength: 0.8 },
      { midi: 69, start: 8, end: 8.5, strength: 0.8 },
    ], 23, 24, 48);
    expect(notes).toEqual([
      { midi: 67, start: 23.5, end: 24.5, strength: 0.8 },
      { midi: 69, start: 31, end: 31.5, strength: 0.8 },
    ]);
  });

  it('从等间隔的瞬态估计速度', () => {
    const pulses = new Float32Array(SAMPLE_RATE * 8);
    for (let time = 0.2; time < 8; time += 0.5) {
      pulses.fill(0.65, Math.round(time * SAMPLE_RATE), Math.round((time + 0.012) * SAMPLE_RATE));
    }
    expect(estimateGrid(pulses).tempo).toBeCloseTo(120, -1);
  });
});
