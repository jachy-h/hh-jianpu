import { describe, expect, it } from 'vitest';
import { parse } from '../parser/index.js';
import { createLayout } from '../renderer/layout.js';
import { LAYOUT_TUNING, LAYOUT_PRESETS } from '../renderer/layout-tuning.js';

const single = () => parse('Q 1 2 3 4 |\nQ 5 6 7 1 |').score!;
const duet = () => parse('Q[upper] 1 2 3 4 |\nQ[lower] 1 2 3 4 |').score!;

describe('排版配置', () => {
  it('显式传入默认配置与不传配置结果一致', () => {
    const score = single();
    for (const layoutMode of ['natural', 'aligned', 'time'] as const) {
      const base = createLayout(score, { width: 800, layoutMode });
      const explicit = createLayout(score, { width: 800, layoutMode, tuning: LAYOUT_TUNING });
      expect(explicit.lines).toEqual(base.lines);
      expect(explicit.height).toBe(base.height);
    }
  });

  it('自然排版行距覆盖生效', () => {
    const base = createLayout(single(), { width: 800, noteFontSize: 18 });
    const tuning = {
      ...LAYOUT_TUNING,
      shared: { ...LAYOUT_TUNING.shared, lyricOffsetRatio: 0 },
      natural: {
        ...LAYOUT_TUNING.natural,
        lineGapRatio: 0.5,
        minLineGap: 0,
        lyricClearanceRatio: 0,
      },
    };
    const tuned = createLayout(single(), { width: 800, noteFontSize: 18, tuning });
    const baseGap = base.lines[1].y - (base.lines[0].y + base.lines[0].height);
    const tunedGap = tuned.lines[1].y - (tuned.lines[0].y + tuned.lines[0].height);
    expect(tunedGap).toBeCloseTo(18 * 0.5);
    expect(tunedGap).toBeLessThan(baseGap);
  });

  it('紧凑预设行距减半、音符与小节左右边距收紧，且音符仍位于小节内', () => {
    const score = single();
    for (const noteFontSize of [18, 22]) {
      const base = createLayout(score, { width: 390, noteFontSize });
      const compact = createLayout(score, { width: 390, noteFontSize, tuning: LAYOUT_PRESETS.compact });
      const baseGap = base.lines[1].y - (base.lines[0].y + base.lines[0].height);
      const compactGap = compact.lines[1].y - (compact.lines[0].y + compact.lines[0].height);
      expect(compactGap).toBeCloseTo(baseGap * 0.65);
    }

    const tightScore = parse('Q 1 2 3 4 | 5 6 7 1 ||').score!;
    const base = createLayout(tightScore, { width: 390, noteFontSize: 22 });
    const compactTuning = {
      ...LAYOUT_PRESETS.compact,
      natural: { ...LAYOUT_PRESETS.compact.natural, fillLines: false },
    };
    const compact = createLayout(tightScore, { width: 390, noteFontSize: 22, tuning: compactTuning });
    expect(compact.allNotes[1].x - compact.allNotes[0].x).toBeLessThan(base.allNotes[1].x - base.allNotes[0].x);
    const baseMeasure = base.lines[0].measures[0];
    const compactMeasure = compact.lines[0].measures[0];
    expect(compact.allNotes[0].x - compactMeasure.x).toBeLessThan(base.allNotes[0].x - baseMeasure.x);
    for (const line of compact.lines) {
      for (const item of line.measures) {
        expect(item.notes.every(note => note.x > item.x && note.x < item.x + item.width)).toBe(true);
      }
    }
  });

  it('紧凑预设每行拉伸占满可用宽度', () => {
    const score = parse('Q 1 2 3 4 | 5 6 7 1 ||').score!;
    const layout = createLayout(score, { width: 390, noteFontSize: 28, tuning: LAYOUT_PRESETS.compact });
    const right = Math.max(...layout.lines.flatMap(line => line.measures.map(item => item.x + item.width)));
    expect(right).toBeCloseTo(390 - LAYOUT_PRESETS.compact.shared.marginLeft, 1);
  });

  it('时值排版行距覆盖生效', () => {
    const tuning = { ...LAYOUT_TUNING, time: { ...LAYOUT_TUNING.time, lineGap: 80 } };
    const layout = createLayout(single(), { width: 800, layoutMode: 'time', tuning });
    expect(layout.lines[1].y - layout.lines[0].y).toBeCloseTo(layout.lines[0].height + 80);
  });

  it('双声部行距覆盖只改变上下声部间距', () => {
    const base = createLayout(duet(), { width: 800 }).lines[0];
    const tuning = { ...LAYOUT_TUNING, duet: { ...LAYOUT_TUNING.duet, rowGapRatio: 2 } };
    const tuned = createLayout(duet(), { width: 800, tuning }).lines[0];
    const baseGap = base.secondaryMeasures![0].y - base.measures[0].y;
    const tunedGap = tuned.secondaryMeasures![0].y - tuned.measures[0].y;
    expect(tunedGap - baseGap).toBeCloseTo(18 * (2 - LAYOUT_TUNING.duet.rowGapRatio));
  });
});
