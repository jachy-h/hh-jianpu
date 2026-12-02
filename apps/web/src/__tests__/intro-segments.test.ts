import { describe, expect, it } from 'vitest';
import { createLayout, parse } from '@hh-jianpu/core';
import type { Score } from '@hh-jianpu/core';
import { createIntroSegments } from '../components/ScoreView/intro-segments';

const score: Score = {
  metadata: { key: 'C', timeSignature: { beats: 4, beatValue: 4 }, tempo: 120 },
  measures: Array.from({ length: 3 }, (_, index) => ({
    number: index + 1,
    notes: [{ type: 'note', pitch: 1, octave: 0, duration: { base: 4, dots: 0 }, dot: false, introGroup: 1 }],
  })),
};

const pathNumbers = (path: string): number[] => path.match(/-?\d+(?:\.\d+)?/g)!.map(Number);

describe('前奏小括号', () => {
  it('每一行独立成对，包括只有一个前奏音符的中间行', () => {
    const layout = createLayout(score, { width: 320, measuresPerLine: 1 });
    const segments = createIntroSegments(layout, 18);
    expect(segments).toHaveLength(3);
    expect(segments.map(segment => segment.line)).toEqual([0, 1, 2]);
    for (const segment of segments) {
      const open = pathNumbers(segment.openPath);
      const close = pathNumbers(segment.closePath);
      // 括号两端 x 相同、y 从顶到底；控制点向外鼓出。
      expect(open[0]).toBe(open[4]);
      expect(close[0]).toBe(close[4]);
      expect(open[1]).toBeLessThan(open[5]);
      expect(open[2]).toBeLessThan(open[0]);
      expect(close[2]).toBeGreaterThan(close[0]);
      expect(segment.notes).toHaveLength(1);
    }
  });

  it('同一行只画一对括号，并保留各音符索引用于高亮', () => {
    const layout = createLayout(score, { width: 800, measuresPerLine: 4 });
    const segments = createIntroSegments(layout, 18);
    expect(segments).toHaveLength(1);
    expect(segments[0].notes.map(note => note.index)).toEqual([0, 1, 2]);
  });

  it('右括号包住组内末尾的延长线', () => {
    const parsed = parse('Q [3 - 1 - | 3 - 1 - | 5, 1 3 1 | 3 - 1 -] |').score!;
    const layout = createLayout(parsed, { width: 1200 });
    const [segment] = createIntroSegments(layout, 18);
    const last = segment.notes[segment.notes.length - 1];
    expect(last.note.type).toBe('tie');
    expect(pathNumbers(segment.closePath)[0]).toBeGreaterThan(last.x);
  });

  it('圆滑线不会产生前奏括号', () => {
    const slurred = parse('Q (1 2 3 4) |').score!;
    const layout = createLayout(slurred, { width: 800 });
    expect(createIntroSegments(layout, 18)).toEqual([]);
  });

  it('上下声部相同组号各自成对', () => {
    const duet = parse('Q[upper] [1 2 3 4] |\nQ[lower] [3 4 5 6] |').score!;
    const layout = createLayout(duet, { width: 400, measuresPerLine: 1 });
    const segments = createIntroSegments(layout, 24);
    expect(segments).toHaveLength(2);
    expect(new Set(segments.map(segment => segment.voiceId))).toEqual(new Set(['upper', 'lower']));
  });
});
