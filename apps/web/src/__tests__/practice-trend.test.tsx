import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import PracticeTrend from '../components/MyScores/PracticeTrend';
import {
  buildPracticeTrend,
  trendBarHeight,
  visibleTrendBars,
} from '../services/practiceTrend';

const sessions = [
  { id: 'c', scoreId: 'score-1', at: 3000 },
  { id: 'a', scoreId: 'score-1', at: 1000, total: 96 },
  { id: 'b', scoreId: 'score-1', at: 2000, total: 72 },
  { id: 'd', scoreId: 'score-2', at: 1500, total: 88 },
] as const;

describe('练习趋势数据', () => {
  it('按曲谱分组并按时间升序，没有评分的练习保留空位', () => {
    const trend = buildPracticeTrend(sessions);
    expect(trend.get('score-1')).toEqual([
      { at: 1000, total: 96 },
      { at: 2000, total: 72 },
      { at: 3000, total: null },
    ]);
    expect(trend.get('score-2')).toEqual([{ at: 1500, total: 88 }]);
  });

  it('按格子数取最近一段，空位仍然占格', () => {
    const points = buildPracticeTrend(sessions).get('score-1') ?? [];
    expect(visibleTrendBars(points, 2)).toEqual([
      { total: 72, grade: 'good' },
      null,
    ]);
  });

  it('格子数为 0 或没有练习时不画', () => {
    const points = buildPracticeTrend(sessions).get('score-1') ?? [];
    expect(visibleTrendBars(points, 0)).toEqual([]);
    expect(visibleTrendBars([], 10)).toEqual([]);
  });

  it('分数映射到行高的一半，最低分也留可见高度，越界值截断', () => {
    expect(trendBarHeight(0)).toBe(6);
    expect(trendBarHeight(20)).toBeCloseTo(14.8);
    expect(trendBarHeight(50)).toBe(28);
    expect(trendBarHeight(100)).toBe(50);
    expect(trendBarHeight(120)).toBe(50);
  });
});

describe('PracticeTrend', () => {
  it('渲染绝对定位的 SVG 背景，按评级合并路径', () => {
    const html = renderToStaticMarkup(
      <PracticeTrend points={[{ at: 1, total: 96 }, { at: 2, total: null }]} slotCount={10} />,
    );
    expect(html).toContain('pointer-events-none absolute inset-0');
    expect(html).toContain('viewBox="0 0 60 100"');
    expect(html).toContain('preserveAspectRatio="none"');
    expect(html).toContain('fill-success-mark/15');
    expect(html).toContain('aria-hidden="true"');
  });

  it('没有练习数据时不渲染任何内容', () => {
    expect(renderToStaticMarkup(<PracticeTrend points={[]} slotCount={10} />)).toBe('');
    expect(renderToStaticMarkup(<PracticeTrend points={[{ at: 1, total: 80 }]} slotCount={0} />)).toBe('');
  });
});
