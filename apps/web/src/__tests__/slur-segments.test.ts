import { describe, expect, it } from 'vitest';
import { createLayout, parse } from '@hh-jianpu/core';
import type { Score } from '@hh-jianpu/core';
import { createSlurSegments, createTieSegments } from '../components/ScoreView/slur-segments';

const score: Score = {
  metadata: { key: 'C', timeSignature: { beats: 4, beatValue: 4 }, tempo: 120 },
  measures: Array.from({ length: 3 }, (_, index) => ({
    number: index + 1,
    notes: [{ type: 'note', pitch: 1, octave: 0, duration: { base: 4, dots: 0 }, dot: false, slurGroup: 1 }],
  })),
};

describe('跨行圆滑线', () => {
  it('每一行独立画弧，包括只有一个圆滑音符的中间行', () => {
    const layout = createLayout(score, { width: 320, measuresPerLine: 1 });
    const segments = createSlurSegments(layout, 18);
    expect(segments).toHaveLength(3);
    expect(segments.map((segment) => segment.line)).toEqual([0, 1, 2]);
    for (const segment of segments) {
      const coordinates = segment.path.match(/-?\d+(?:\.\d+)?/g)!.map(Number);
      expect(coordinates[1]).toBe(coordinates[5]);
      expect(coordinates[4]).toBeGreaterThan(coordinates[0]);
      expect(segment.notes).toHaveLength(1);
    }
  });

  it('同一行只画一条弧，并保留各音符索引用于高亮', () => {
    const layout = createLayout(score, { width: 800, measuresPerLine: 4 });
    const segments = createSlurSegments(layout, 18);
    expect(segments).toHaveLength(1);
    expect(segments[0].notes.map((note) => note.index)).toEqual([0, 1, 2]);
  });

  it('演奏级字号下圆滑线贴近音符并保持在行框内', () => {
    const slurred = parse('Q (1 2 3 4) |').score!;
    const layout = createLayout(slurred, {
      width: 800,
      noteFontSize: 36,
      lineHeight: Math.max(60, 36 * 3.3),
    });
    const segment = createSlurSegments(layout, 36)[0];
    const coordinates = segment.path.match(/-?\d+(?:\.\d+)?/g)!.map(Number);
    const chordY = coordinates[1];
    const controlY = coordinates[3];
    const apexY = (chordY + controlY) / 2;
    const first = segment.notes[0];
    const line = layout.lines[segment.line];

    // 端点只在数字顶部上方留出约 0.3em 的间隙。
    expect(first.y - chordY).toBeCloseTo(36 * 0.66, 1);
    // 弧顶不再固定抬高到 1.9em。
    expect(first.y - apexY).toBeLessThan(36 * 1.1);
    expect(apexY).toBeGreaterThan(line.y);
  });
});


describe('同音连线弧段', () => {
  it('括号内整组同音不再画圆滑线，改由同音连线弧段绘制', () => {
    const score = parse('Q (1 1) 2 3 |').score!;
    const layout = createLayout(score, { width: 800 });
    expect(createSlurSegments(layout, 18)).toHaveLength(0);
    const ties = createTieSegments(layout, 18);
    expect(ties).toHaveLength(1);
    expect(ties[0].notes.map(note => note.index)).toEqual([0, 1]);
  });

  it('单个括号音延续前音时也画出同音连线', () => {
    const score = parse('Q 1 (1) 2 3 |').score!;
    const layout = createLayout(score, { width: 800 });
    expect(createSlurSegments(layout, 18)).toHaveLength(0);
    const ties = createTieSegments(layout, 18);
    expect(ties).toHaveLength(1);
    expect(ties[0].notes.map(note => note.index)).toEqual([0, 1]);
  });

  it('混合圆滑线中附着的同音延续保留圆滑线并绘制同音连线', () => {
    const score = parse('Q (2 1) (1) 2 |').score!;
    const layout = createLayout(score, { width: 800 });
    expect(createSlurSegments(layout, 18)[0].notes.map(note => note.index)).toEqual([0, 1]);
    expect(createTieSegments(layout, 18)[0].notes.map(note => note.index)).toEqual([1, 2]);
  });
});

it('isolates identical slur group numbers in upper and lower staves', () => {
  const score = parse('Q[upper] (1 2 3 4 | 5 6 7 1) |\nQ[lower] (3 4 5 6 | 7 1 2 3) |').score!;
  const layout = createLayout(score, { width: 400, measuresPerLine: 1 });
  const segments = createSlurSegments(layout, 24);
  expect(segments).toHaveLength(4);
  for (const segment of segments) {
    expect(new Set(segment.notes.map(note => note.voiceId))).toEqual(new Set([segment.voiceId]));
  }
});
