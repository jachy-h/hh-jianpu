/**
 * 本机个人成长反馈：
 * - 本月第几天练习 / 本月练习天数
 * - 间隔一段时间重新练习后的回归提示
 * - 单曲累计遍数里程碑
 *
 * 全部为纯函数，输入来自本机每日练习记录与曲谱累计遍数，不写存储、不弹窗。
 */

import {
  PERSONAL_PRACTICE_MILESTONE_THRESHOLDS,
  PERSONAL_PRACTICE_RETURN_GAP_DAYS,
  personalPracticeFeedbackText as copy,
} from '../practiceFeedbackConfig';
import { differenceInDays, formatDateKey, isValidDateKey } from '../practiceReport/dates.js';
import type { PracticeLog } from './practiceLog';

export interface PersonalGrowthFeedback {
  /** 今天练习时，这是本月第几天练习；今天未练习时为 null。 */
  readonly monthlyPracticeDayNumber: number | null;
  /** 本月截至今天的练习天数。 */
  readonly monthlyPracticeDays: number;
  /** 本月练习反馈文案；没有记录时为 null。 */
  readonly monthlyNotice: string | null;
  /** 间隔一段时间重新练习后的欢迎语；没有回归时为 null。 */
  readonly welcomeBackNotice: string | null;
}

function activeDatesInRange(
  log: PracticeLog,
  startKey: string,
  endKey: string,
): readonly string[] {
  return Object.entries(log)
    .filter(([dateKey, count]) => (
      isValidDateKey(dateKey)
      && dateKey >= startKey
      && dateKey <= endKey
      && Number.isFinite(count)
      && count > 0
    ))
    .map(([dateKey]) => dateKey)
    .sort();
}

export function buildPersonalGrowthFeedback(
  log: PracticeLog,
  today: Date = new Date(),
): PersonalGrowthFeedback {
  const todayKey = formatDateKey(today);
  const monthStartKey = formatDateKey(new Date(today.getFullYear(), today.getMonth(), 1));
  const monthActiveDates = activeDatesInRange(log, monthStartKey, todayKey);
  const todayPracticed = (log[todayKey] ?? 0) > 0;
  const monthlyPracticeDayNumber = todayPracticed
    ? monthActiveDates.indexOf(todayKey) + 1
    : null;
  const monthlyPracticeDays = monthActiveDates.length;
  let monthlyNotice: string | null = null;
  if (monthlyPracticeDayNumber !== null) {
    monthlyNotice = copy.monthOrdinal(monthlyPracticeDayNumber);
  } else if (monthlyPracticeDays > 0) {
    monthlyNotice = copy.monthSummary(monthlyPracticeDays);
  }

  const allActiveDates = activeDatesInRange(log, '2000-01-01', todayKey);
  const latestDate = allActiveDates[allActiveDates.length - 1];
  const previousDate = allActiveDates[allActiveDates.length - 2];
  let welcomeBackNotice: string | null = null;
  if (latestDate === todayKey && previousDate) {
    const gapDays = differenceInDays(previousDate, latestDate);
    if (gapDays >= PERSONAL_PRACTICE_RETURN_GAP_DAYS) {
      welcomeBackNotice = copy.welcomeBack(gapDays);
    }
  }

  return {
    monthlyPracticeDayNumber,
    monthlyPracticeDays,
    monthlyNotice,
    welcomeBackNotice,
  };
}

/** 返回单曲累计遍数达到的最近一个里程碑文案；0 遍返回 null。 */
export function formatScoreMilestone(practiceCount: number | undefined): string | null {
  if (typeof practiceCount !== 'number' || !Number.isFinite(practiceCount) || practiceCount <= 0) {
    return null;
  }
  const count = Math.floor(practiceCount);
  let threshold: number | null = null;
  for (const candidate of PERSONAL_PRACTICE_MILESTONE_THRESHOLDS) {
    if (count >= candidate) threshold = candidate;
  }
  return threshold === null ? null : copy.scoreMilestone(threshold);
}
