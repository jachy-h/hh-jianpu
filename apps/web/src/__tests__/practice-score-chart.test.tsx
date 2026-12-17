import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import PracticeScoreChart from '../components/MyRecordings/PracticeScoreChart';
import type { ScoreChartPoint } from '../components/MyRecordings/recordingPresentation';

const points: readonly ScoreChartPoint[] = [
  {
    id: 'a',
    orderNo: 1,
    createdAt: Date.now(),
    total: 100,
    grade: 'perfect',
    xPercent: 0,
    yPercent: 0,
  },
  {
    id: 'b',
    orderNo: 3,
    createdAt: Date.now(),
    total: 70,
    grade: 'good',
    xPercent: 100,
    yPercent: 50,
  },
];

describe('PracticeScoreChart', () => {
  it('渲染评分趋势卡片、折线、点位与无评分录音提示', () => {
    const html = renderToStaticMarkup(<PracticeScoreChart points={points} />);
    expect(html).toContain('aria-label="评分趋势"');
    expect(html).toContain('共 2 条有评分录音');
    expect(html).toContain('<polyline');
    expect(html).toContain('第 1 条');
    expect(html).toContain('第 3 条');
    expect(html).toContain('aria-label="第 1 条录音，100 分，完美，');
    expect(html).toContain('aria-label="第 3 条录音，70 分，不错，');
    expect(html).toContain('bg-success-mark');
    expect(html).toContain('bg-countdown-mark');
  });

  it('没有可评分录音时显示空状态', () => {
    const html = renderToStaticMarkup(<PracticeScoreChart points={[]} />);
    expect(html).toContain('有音高轨迹的录音会在这里画出评分变化。');
    expect(html).not.toContain('<polyline');
  });
});
