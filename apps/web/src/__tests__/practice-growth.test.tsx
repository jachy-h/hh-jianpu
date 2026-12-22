import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import PracticeHeatmap from '../components/MyScores/PracticeHeatmap';
import { buildPracticeHeatmap } from '../services/practiceLog';
import {
  buildPersonalGrowthFeedback,
  formatScoreMilestone,
} from '../services/practiceGrowth';
import { PERSONAL_PRACTICE_RETURN_GAP_DAYS } from '../practiceFeedbackConfig';

describe('个人成长反馈', () => {
  it('统计本月第几天练习与本月练习天数，跨月记录不计入', () => {
    const today = new Date(2026, 11, 21, 12);
    const log = {
      '2026-11-30': 2,
      '2026-12-01': 1,
      '2026-12-05': 3,
      '2026-12-10': 2,
      '2026-12-15': 4,
      '2026-12-21': 1,
    };
    const feedback = buildPersonalGrowthFeedback(log, today);
    expect(feedback.monthlyPracticeDayNumber).toBe(5);
    expect(feedback.monthlyPracticeDays).toBe(5);
    expect(feedback.monthlyNotice).toBe('这是你这个月第 5 天练习');
    expect(feedback.welcomeBackNotice).toBeNull();
  });

  it('今天未练习时展示本月练习天数，不伪造序号', () => {
    const feedback = buildPersonalGrowthFeedback(
      { '2026-12-01': 1, '2026-12-05': 2 },
      new Date(2026, 11, 10, 12),
    );
    expect(feedback.monthlyPracticeDayNumber).toBeNull();
    expect(feedback.monthlyPracticeDays).toBe(2);
    expect(feedback.monthlyNotice).toBe('这个月已练习 2 天');
    expect(buildPersonalGrowthFeedback({}, new Date(2026, 11, 10)).monthlyNotice).toBeNull();
  });

  it('间隔一段时间重新练习后给出欢迎回来，不做断签惩罚', () => {
    const today = new Date(2026, 11, 21, 12);
    const gapLog = { '2026-12-01': 1, '2026-12-21': 2 };
    expect(buildPersonalGrowthFeedback(gapLog, today).welcomeBackNotice)
      .toBe(`欢迎回来，距上次练习 ${20} 天，今天又留下了练习记录。`);
    // 间隔不足阈值不提示。
    const shortLog = { [`2026-12-${String(21 - PERSONAL_PRACTICE_RETURN_GAP_DAYS + 1).padStart(2, '0')}`]: 1, '2026-12-21': 1 };
    expect(buildPersonalGrowthFeedback(shortLog, today).welcomeBackNotice).toBeNull();
    // 最近一次练习不是今天时不提示回归。
    expect(buildPersonalGrowthFeedback({ '2026-12-01': 1, '2026-12-20': 1 }, today).welcomeBackNotice)
      .toBeNull();
    // 第一次练习没有回归提示。
    expect(buildPersonalGrowthFeedback({ '2026-12-21': 1 }, today).welcomeBackNotice).toBeNull();
  });

  it('单曲累计里程碑按阈值向上取最近一档', () => {
    expect(formatScoreMilestone(0)).toBeNull();
    expect(formatScoreMilestone(undefined)).toBeNull();
    expect(formatScoreMilestone(1)).toBe('单曲累计 1 遍');
    expect(formatScoreMilestone(4)).toBe('单曲累计 1 遍');
    expect(formatScoreMilestone(5)).toBe('单曲累计 5 遍');
    expect(formatScoreMilestone(123)).toBe('单曲累计 100 遍');
    expect(formatScoreMilestone(999)).toBe('单曲累计 500 遍');
  });

  it('个人练习记录展示月度反馈与回归提示', () => {
    const today = new Date(2026, 11, 21, 12);
    const data = buildPracticeHeatmap({ '2026-12-01': 1, '2026-12-21': 2 }, today);
    const growth = buildPersonalGrowthFeedback({ '2026-12-01': 1, '2026-12-21': 2 }, today);
    const html = renderToStaticMarkup(<PracticeHeatmap data={data} growth={growth} />);
    expect(html).toContain('这是你这个月第 2 天练习');
    expect(html).toContain('欢迎回来，距上次练习 20 天，今天又留下了练习记录。');
    expect(html).not.toContain('断签');
  });
});
