import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { PracticeHeatmap } from '../components/PracticeHeatmap';
import {
  buildMPracticeHeatmap,
  buildMPracticeHeatmapFromLog,
  formatMPracticeHeatmapDaySummary,
  M_PRACTICE_HEATMAP_WEEKS,
} from '../practiceStats';
import type { MPracticeRecord } from '../types';

const record = (at: number, seconds: number, id: string): MPracticeRecord => ({
  id,
  scoreId: 'score-1',
  scoreTitle: '测试曲',
  instrumentId: 'xiao8',
  at,
  seconds,
  accuracy: null,
});

describe('M 站练习热力图数据', () => {
  const now = new Date(2026, 11, 9, 12).getTime();

  it('生成 16 周周一到周日的网格，并忽略窗口外与未来记录', () => {
    const data = buildMPracticeHeatmap([
      record(new Date(2026, 11, 9, 9).getTime(), 125, 'a'),
      record(new Date(2026, 11, 8, 9).getTime(), 300, 'b'),
      record(new Date(2026, 11, 7, 9).getTime(), 120, 'c'),
      record(new Date(2026, 11, 7, 10).getTime(), 60, 'd'),
      record(new Date(2026, 11, 10, 9).getTime(), 60, 'future'),
      record(new Date(2026, 6, 1, 9).getTime(), 60, 'outside'),
    ], now);

    expect(data.weeks).toHaveLength(M_PRACTICE_HEATMAP_WEEKS);
    expect(data.weeks.every(week => week.days.length === 7)).toBe(true);
    expect(data.weeks[0]?.days[0]?.dateKey).toBe('2026-08-24');
    expect(data.weeks[0]?.days[0]?.date.getDay()).toBe(1);
    const today = data.weeks[15]?.days[2];
    expect(today).toMatchObject({
      dateKey: '2026-12-09',
      count: 1,
      seconds: 125,
      level: 1,
      isToday: true,
      isFuture: false,
    });
    expect(data.weeks[15]?.days[3]).toMatchObject({
      dateKey: '2026-12-10',
      count: 0,
      level: 0,
      isFuture: true,
    });
    expect(data.weeks[15]?.days[0]).toMatchObject({
      dateKey: '2026-12-07',
      count: 2,
      seconds: 180,
      level: 2,
    });
    expect(data.totalCount).toBe(4);
    expect(data.activeDays).toBe(3);
    expect(data.totalSeconds).toBe(605);
    expect(data.currentStreak).toBe(3);
    expect(data.maxCount).toBe(2);
    expect(data.weeks[0]?.monthLabel).toBe('8月');
    expect(data.weeks.some(week => week.monthLabel === '12月')).toBe(true);
  });

  it('无记录时返回全空网格、零统计', () => {
    const data = buildMPracticeHeatmap([], now);
    expect(data.totalCount).toBe(0);
    expect(data.activeDays).toBe(0);
    expect(data.currentStreak).toBe(0);
    expect(data.weeks.flatMap(week => week.days).every(day => day.level === 0)).toBe(true);
  });

  it('直接按账号云端每日次数与时长生成相同视图', () => {
    const data = buildMPracticeHeatmapFromLog(
      { '2026-12-09': 1, '2026-12-08': 1, '2026-12-07': 2, '2026-12-10': 9 },
      { '2026-12-09': 125, '2026-12-08': 300, '2026-12-07': 180 },
      now,
    );
    expect(data.totalCount).toBe(4);
    expect(data.activeDays).toBe(3);
    expect(data.totalSeconds).toBe(605);
    expect(data.currentStreak).toBe(3);
    expect(data.weeks[15]?.days[0]).toMatchObject({ dateKey: '2026-12-07', count: 2, seconds: 180, level: 2 });
    expect(data.weeks[15]?.days[2]).toMatchObject({ dateKey: '2026-12-09', count: 1, seconds: 125, level: 1 });
    expect(data.weeks[15]?.days[3]).toMatchObject({ dateKey: '2026-12-10', count: 0, isFuture: true });
  });

  it('格式化选中日期的练习次数与时长', () => {
    const render = (at: number, count: number, seconds: number) => {
      const data = buildMPracticeHeatmap([], now);
      const day = data.weeks.flatMap(week => week.days).find(item => item.dateKey === '2026-12-09');
      if (!day) throw new Error('缺少样本日期');
      return formatMPracticeHeatmapDaySummary({
        ...day,
        date: new Date(at),
        count,
        seconds,
        isFuture: false,
      }, now);
    };

    expect(render(new Date(2026, 11, 9).getTime(), 1, 125)).toBe('今天\u3000练习 1 次 · 2 分钟');
    expect(render(new Date(2026, 11, 8).getTime(), 2, 30)).toBe('昨天\u3000练习 2 次 · 1 分钟');
    expect(render(new Date(2026, 11, 7).getTime(), 0, 0)).toBe('12月7日\u3000未练习');
    expect(render(new Date(2025, 11, 7).getTime(), 1, 60)).toBe('2025年12月7日\u3000练习 1 次 · 1 分钟');
  });
});

describe('M 站练习热力图组件', () => {
  it('按云端或游客视图的每日记录渲染摘要、连续天数与全部日期格', () => {
    const now = new Date(2026, 11, 9, 12).getTime();
    const html = renderToStaticMarkup(
      <PracticeHeatmap
        now={now}
        log={{ '2026-12-09': 1, '2026-12-08': 1, '2026-12-07': 1 }}
        durationLog={{ '2026-12-09': 125, '2026-12-08': 300, '2026-12-07': 180 }}
      />,
    );
    expect(html).toContain('近 16 周练习 3 次 · 坚持 3 天');
    expect(html).toContain('连续 3 天');
    expect(html).toContain('aria-label="近 16 周练习热力图：共练习 3 次，坚持 3 天"');
    expect(html).toContain('aria-label="今天\u3000练习 1 次 · 2 分钟"');
    expect(html.match(/class="m-heatmap-cell /g)).toHaveLength(16 * 7);
    expect(html).toContain('m-heatmap-legend');
  });

  it('没有练习时仍显示总次数文案，不显示额外提示文案', () => {
    const html = renderToStaticMarkup(
      <PracticeHeatmap now={new Date(2026, 11, 9, 12).getTime()} log={{}} />,
    );
    expect(html).toContain('近 16 周练习 0 次 · 坚持 0 天');
    expect(html).not.toContain('跟练后这里会点亮');
  });
});
