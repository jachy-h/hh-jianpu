import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it } from 'vitest';
import PracticeCalendarGrid from '../components/MyScores/PracticeCalendarGrid';
import { buildPracticeHeatmap } from '../services/practiceLog';

function labels(start: string) {
  const { weeks } = buildPracticeHeatmap({}, new Date(2026, 11, 28, 12));
  const index = weeks.findIndex(week => week.days[0].dateKey === start);
  expect(index).toBeGreaterThanOrEqual(0);
  return renderToStaticMarkup(
    <PracticeCalendarGrid weeks={weeks.slice(index, index + 8)} getCellClassName={() => ''} />,
  );
}

it('跨年首周不挤压新年和一月标签', () => {
  const html = labels('2025-12-29');
  expect(html).not.toContain('>2025<');
  expect(html).not.toContain('>12月<');
  expect(html).toContain('>2026<');
  expect(html).toContain('>1月<');
});

it('同年截取时仅隐藏空间不足的月份', () => {
  const short = labels('2026-01-19');
  expect(short).toContain('>2026<');
  expect(short).not.toContain('>1月<');
  expect(short).toContain('>2月<');
  expect(labels('2026-01-12')).toContain('>1月<');
});
