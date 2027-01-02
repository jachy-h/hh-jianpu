import { makeDraft } from '../features/melody-lab/editorAdapter';
import { reconcileDraftReview, reviewFromDraft } from '../features/melody-lab/draftReview';
import { describe, expect, it } from 'vitest';
import { createLayout, parse, scheduleNotes } from '@hh-jianpu/core';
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

  it('待校验提示生成对应源码范围，并在编辑后重映射', () => {
    const draft = makeDraft([note(0, 0.05), note(0.5, 1)], grid, 'C', '待校验')!;
    expect(draft.warnings.length).toBeGreaterThan(0);
    const review = reviewFromDraft(draft);
    expect(review.source).toBe(draft.source);
    expect(review.items).toHaveLength(draft.warnings.length);
    expect(review.items.every(item => item.from >= 0 && item.to >= item.from)).toBe(true);
    const mapped = reconcileDraftReview(review, draft.source.replace('标题: 待校验', '标题: 待校验歌曲'));
    expect(mapped.items).toHaveLength(review.items.length);
    expect(mapped.items[0].from).toBe(review.items[0].from + 2);
  });

  it('长音用一个音符加延长线，余下时值用同音延续并恢复回读', () => {
    const fourBeats = makeDraft([note(0, 2, 71)], grid, 'D', '长音')!;
    expect(fourBeats.source).toContain('Q 6 - - - |');
    expect(fourBeats.error).toBe('');
    expect(fourBeats.score!.measures[0].notes.map((item) => item.type)).toEqual([
      'note',
      'tie',
      'tie',
      'tie',
    ]);

    const dotted = makeDraft([note(0, 0.75, 71)], grid, 'D', '附点')!;
    expect(dotted.source).toContain('Q 6. |');
    expect(dotted.error).toBe('');

    const twoAndHalf = makeDraft([note(0, 1.25, 71)], grid, 'D', '跨拍')!;
    expect(twoAndHalf.source).toContain('Q 6 - (6/) |');
    expect(twoAndHalf.error).toBe('');
    expect(twoAndHalf.played).toHaveLength(1);
    expect(twoAndHalf.played[0].duration).toBeCloseTo(1.25);
    const tied = twoAndHalf.score!.measures[0].notes;
    expect(tied.map((item) => item.type)).toEqual(['note', 'tie', 'note']);
    expect(tied[0].type === 'note' && tied[2].type === 'note')
      .toBe(true);
    if (tied[0].type === 'note' && tied[2].type === 'note') {
      expect(tied[0].tieGroup).toBeDefined();
      expect(tied[0].tieGroup).toBe(tied[2].tieGroup);
    }
    const layout = createLayout(twoAndHalf.score!, { width: 800 });
    expect(layout.allNotes.filter((position) => position.tieGroup !== undefined)).toHaveLength(2);
  });

  it('跨小节长音在下一小节以括号同音延续，只起音一次', () => {
    const draft = makeDraft([note(1.75, 2.75, 71)], grid, 'D', '跨节长音')!;
    expect(draft.source).toContain('6/ | (6.) |');
    expect(draft.error).toBe('');
    expect(draft.played).toHaveLength(1);
    expect(draft.played[0].duration).toBeCloseTo(1);
    const notes = draft.score!.measures.flatMap((measure) =>
      measure.notes.filter((item) => item.type === 'note'),
    );
    expect(notes).toHaveLength(2);
    expect(notes[0].type === 'note' && notes[1].type === 'note').toBe(true);
    if (notes[0].type === 'note' && notes[1].type === 'note') {
      expect(notes[0].tieGroup).toBeDefined();
      expect(notes[0].tieGroup).toBe(notes[1].tieGroup);
    }
  });

  it('同一拍的短音共用减时线，跨拍、跨小节和延长线断开', () => {
    const notes = [
      note(0, 0.125, 60),
      note(0.125, 0.25, 62),
      note(0.25, 0.375, 64),
      note(0.375, 0.5, 65),
      note(0.5, 0.625, 67),
      note(0.625, 0.75, 69),
      note(0.75, 0.875, 71),
      note(0.875, 1, 72),
    ];
    const draft = makeDraft(notes, grid, 'C', '连音组')!;
    expect(draft.source).toContain('Q 1//2//3//4// 5//6//7//1\'// |');
    expect(draft.error).toBe('');
    const grouped = draft.score!.measures[0].notes.map((item) => item.type === 'note' || item.type === 'rest' ? item.beamGroup : undefined);
    expect(grouped.slice(0, 4)).toEqual([1, 1, 1, 1]);
    expect(grouped.slice(4, 8)).toEqual([2, 2, 2, 2]);
  });

  it('附点加减时线仍与同拍短音连成一组并按时值回读', () => {
    const draft = makeDraft([note(0, 0.375, 71), note(0.375, 0.5, 73)], grid, 'D', '附点减时线')!;
    expect(draft.source).toContain('Q 6/.7// |');
    expect(draft.error).toBe('');
    const notes = draft.score!.measures[0].notes;
    expect(notes).toHaveLength(2);
    expect(notes[0].type).toBe('note');
    expect(notes[1].type).toBe('note');
    if (notes[0].type === 'note' && notes[1].type === 'note') {
      expect(notes[0].duration).toEqual({ base: 8, dots: 1 });
      expect(notes[1].duration).toEqual({ base: 16, dots: 0 });
      expect(notes[0].beamGroup).toBeDefined();
      expect(notes[0].beamGroup).toBe(notes[1].beamGroup);
    }
    expect(draft.played.map((event) => event.duration)).toEqual([0.375, 0.125]);
  });

  it('复拍子和三连音按拍分组减时线', () => {
    const compound = makeDraft(
      [
        note(0, 0.25, 60),
        note(0.25, 0.5, 62),
        note(0.5, 0.75, 64),
        note(0.75, 1, 65),
        note(1, 1.25, 67),
        note(1.25, 1.5, 69),
      ],
      { ...grid, meter: '6/8' },
      'C',
      '复拍子',
    )!;
    expect(compound.source).toContain('Q 1/2/3/ 4/5/6/ |');
    expect(compound.error).toBe('');

    const triplet = makeDraft(
      [note(0, 1 / 6, 60), note(1 / 6, 2 / 6, 62), note(2 / 6, 0.5, 64)],
      { ...grid, step: 160 },
      'C',
      '三连音',
    )!;
    expect(triplet.source).toContain('Q 1/2/3/ |');
    expect(triplet.error).toBe('');
  });

  it('长休止用延长线补齐时值', () => {
    const draft = makeDraft(
      [note(0, 0.5, 60), note(1.5, 2, 62)],
      grid,
      'C',
      '长休止',
    )!;
    expect(draft.source).toContain('1 0 - 2');
    expect(draft.error).toBe('');
  });

  it('调号、双附点、减时线和长短弧线在解析、布局与播放中保持回归', () => {
    const source = [
      '---',
      '标题: 图2回归',
      '调号: A',
      '拍号: 4/4',
      '速度: 120',
      '---',
      'Q 3.. 2 1 6,// | (6, 1) 3 0/ 0/ | (1 - - - | 1 - - -) ||',
    ].join('\n');
    const result = parse(source);
    expect(result.errors).toEqual([]);
    expect(result.score?.metadata.key).toBe('A');
    const first = result.score!.measures[0].notes;
    expect(first[0].type === 'note' && first[0].duration).toEqual({ base: 4, dots: 2 });
    expect(first[3].type === 'note' && first[3].duration).toEqual({ base: 16, dots: 0 });
    const slurNotes = result.score!.measures[1].notes.slice(0, 2);
    expect(slurNotes.every((item) => item.type === 'note' && item.slurGroup !== undefined && item.tieGroup === undefined)).toBe(true);
    if (slurNotes[0].type === 'note' && slurNotes[1].type === 'note') {
      expect(slurNotes[0].slurGroup).toBe(slurNotes[1].slurGroup);
    }
    const layout = createLayout(result.score!, { width: 800 });
    expect(layout.allNotes.filter((item) => item.tieGroup !== undefined)).toHaveLength(2);
    expect(layout.allNotes.filter((item) => item.slurGroup !== undefined).length).toBeGreaterThanOrEqual(2);
    const played = scheduleNotes(result.score!, 120);
    const longTied = played.filter(
      (event) =>
        event.frequency !== null &&
        Math.abs(event.frequency - 440) < 0.01 &&
        event.duration > 3,
    );
    expect(longTied).toHaveLength(1);
    expect(longTied[0].duration).toBeCloseTo(4);
    const longNote = longTied[0].note;
    expect(longNote.type).toBe('note');
    if (longNote.type === 'note') {
      expect(longNote.slurGroup).toBeDefined();
      expect(longNote.tieGroup).toBeDefined();
    }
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
