import { describe, it, expect } from 'vitest';
import { createLayout } from '../renderer/layout.js';
import { clearBoundingBoxCache } from '../renderer/bounding-box.js';
import { Score, Metadata, Measure } from '../types/index.js';

const metadata: Metadata = {
  key: 'C',
  timeSignature: { beats: 4, beatValue: 4 },
  tempo: 120,
};

describe('Dynamic Layout Performance', () => {
  it('should handle large scores', () => {
    // 创建一个大型乐谱
    const measures: Measure[] = [];
    for (let i = 0; i < 100; i++) {
      measures.push({
        number: i + 1,
        notes: Array.from({ length: 8 }, (_, j) => ({
          type: 'note' as const,
          pitch: (j % 7) + 1,
          octave: Math.floor(j / 4) - 1,
          duration: { base: 4 as const, dots: 0 },
          dot: false,
        })),
      });
    }

    const score: Score = { metadata, measures };
    const layout = createLayout(score, { width: 800 });

    expect(layout.allNotes.length).toBe(800);
    expect(layout.lines.length).toBeGreaterThan(0);
  });

  it('should reuse cached bounding boxes for repeated calculations', () => {
    clearBoundingBoxCache();

    const score: Score = {
      metadata,
      measures: [
        {
          number: 1,
          notes: Array.from({ length: 8 }, (_, j) => ({
            type: 'note' as const,
            pitch: (j % 7) + 1,
            octave: 0,
            duration: { base: 4, dots: 0 },
            dot: false,
          })),
        },
      ],
    };

    const first = createLayout(score, { width: 800 });
    const second = createLayout(score, { width: 800 });

    // 缓存命中时第二次计算应得到与第一次完全相同的布局结果。
    expect(second).toEqual(first);
  });

  it('should handle complex notes with multiple symbols', () => {
    const score: Score = {
      metadata,
      measures: [
        {
          number: 1,
          notes: [
            {
              type: 'note',
              pitch: 5,
              octave: 2,
              duration: { base: 8, dots: 0 },
              dot: true,
              trillType: 'single',
            },
            {
              type: 'note',
              pitch: 6,
              octave: -1,
              duration: { base: 4, dots: 0 },
              dot: false,
            },
          ],
        },
      ],
    };

    const layout = createLayout(score, { width: 800 });

    expect(layout.allNotes.length).toBe(2);
  });
});
