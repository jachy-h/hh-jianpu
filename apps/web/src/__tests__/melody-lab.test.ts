import { makeDraft } from '../features/melody-lab/editorAdapter';
import { describe, expect, it } from 'vitest';
import { parse, scheduleNotes } from '@hh-jianpu/core';
import {
  appendMelodySection,
  estimateGrid,
  SAMPLE_RATE,
  selectMelody,
  type MelodyNote,
} from '../features/melody-lab/transcription';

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
      const firstPlayed = scheduleNotes(result.score!, result.score!.metadata.tempo ?? 120).find(
        (event) => event.frequency !== null,
      );
      expect(firstPlayed?.frequency).toBeCloseTo(369.994, 2);
    }
  });

  it('保持已有旋律，忽略同时出现的低音与短噪声', () => {
    const notes = selectMelody(
      [
        { midi: 67, start: 0, end: 0.7, strength: 0.73 },
        { midi: 43, start: 0, end: 0.7, strength: 0.95 },
        { midi: 79, start: 0.28, end: 0.32, strength: 0.9 },
        { midi: 69, start: 0.7, end: 1, strength: 0.7 },
      ],
      1,
    );
    expect(notes.map((note) => note.midi)).toEqual([67, 69]);
  });

  it('长音频分段保留原音时间，并衔接跨段的音符', () => {
    const notes: MelodyNote[] = [];
    appendMelodySection(notes, [{ midi: 67, start: 23.5, end: 24.5, strength: 0.8 }], 0, 0, 24);
    appendMelodySection(
      notes,
      [
        { midi: 67, start: 0.5, end: 1.5, strength: 0.8 },
        { midi: 69, start: 8, end: 8.5, strength: 0.8 },
      ],
      23,
      24,
      48,
    );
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

describe('听音扒谱回读', () => {
  const grid = { tempo: 120, firstBeat: 0 };
  const note = (start: number, end: number, midi = 66) => ({ start, end, midi, strength: 0.8 });
  it('跨小节的两个八分音符只起音一次，不补前后空白', () => {
    const draft = makeDraft([note(1.76, 2.24)], grid, 'Eb', '跨节')!;
    expect(draft.events.map((e) => [e.startTick, e.durationTicks, e.tieIn, e.tieOut])).toEqual([
      [1680, 240, false, true],
      [1920, 240, true, false],
    ]);
    expect(draft.error).toBe('');
    expect(draft.played).toHaveLength(1);
    expect(draft.played[0].duration).toBeCloseTo(0.5);
  });
  it.each(['2/4', '3/4', '4/4', '6/8'] as const)('弱起、同音、休止、八度和附点 %s', (meter) => {
    const notes = [note(0.25, 0.5), note(0.5, 2.25), note(5, 5.75, 85), note(5.75, 6, 48)];
    for (const key of ['C', 'Bb', 'G'] as const) {
      const draft = makeDraft(notes, { ...grid, meter, firstBeat: 0.5 }, key, '弱起')!;
      expect(draft.error, draft.source).toBe('');
      expect(draft.events[0].startTick).toBe(-240);
      expect(draft.played).toHaveLength(4);
      expect(draft.events.filter((e) => !e.midi).every((e) => !e.tieIn && !e.tieOut)).toBe(true);
    }
  });
  it('八分网格撞点回退，三连音按复拍子等时回读', () => {
    const notes = [note(0, 0.125), note(0.125, 0.25)];
    expect(makeDraft(notes, { ...grid, step: 240 }, 'C', '回退')!.played).toHaveLength(2);
    const draft = makeDraft(
      [note(0, 1 / 6), note(1 / 6, 2 / 6), note(2 / 6, 0.5)],
      { ...grid, step: 160 },
      'C',
      '测试',
    )!;
    expect(draft.error).toBe('');
    expect(draft.played[2].startTime).toBeCloseTo(1 / 3);
  });
  it('非法值过滤、无新起音的同音合并，连续吐音分开', () => {
    const notes = [
      note(NaN, 1),
      note(0, 0.5),
      { ...note(0.51, 0.75), onset: 0.05 },
      { ...note(0.75, 1), onset: 0.9 },
    ];
    expect(selectMelody(notes, 1, 'harp').map((n) => n.start)).toEqual([0, 0.75]);
  });
});

it('本地快速跟踪保留四次独立起音，静音无结果', async () => {
  const { trackMono } = await import('../features/melody-lab/monophonic');
  const clip = new Float32Array(4 * SAMPLE_RATE);
  expect(trackMono(clip)).toEqual([]);
  clip.forEach((_, i) => {
    if (i % SAMPLE_RATE < 18000) clip[i] = 0.4 * Math.sin((i * 2 * Math.PI * 440) / SAMPLE_RATE);
  });
  expect(selectMelody(trackMono(clip), 4).map((n) => n.midi)).toEqual([69, 69, 69, 69]);
});

it('变速强拍按原始秒数映射，恢复速度与调号后无漂移', () => {
  const notes = [{ midi: 69, start: 0.5, end: 5.5, strength: 0.8 }];
  const settings = { tempo: 120, firstBeat: 0.5, downbeats: [2, 5] };
  const draft = makeDraft(notes, settings, 'C', '变速')!;
  expect(draft.events.map((e) => e.durationTicks)).toEqual([1920, 1920, 480]);
  expect(draft.error).toBe('');
  makeDraft(notes, { ...settings, tempo: 240 }, 'A', '变速');
  expect(makeDraft(notes, settings, 'C', '变速')!.source).toBe(draft.source);
});
