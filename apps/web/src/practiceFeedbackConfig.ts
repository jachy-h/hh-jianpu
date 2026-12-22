/**
 * 个人成长反馈的固定文案、里程碑阈值与回归间隔。
 *
 * 只读取本机练习历史，不读取昵称、账号或录音内容。
 */

export const PERSONAL_PRACTICE_MILESTONE_THRESHOLDS = [1, 5, 10, 25, 50, 100, 200, 500] as const;

/** 间隔多少天重新练习时显示欢迎回来；不做断签惩罚。 */
export const PERSONAL_PRACTICE_RETURN_GAP_DAYS = 7;

export const personalPracticeFeedbackText = {
  monthOrdinal: (dayNumber: number) => `这是你这个月第 ${dayNumber} 天练习`,
  monthSummary: (days: number) => `这个月已练习 ${days} 天`,
  welcomeBack: (gapDays: number) => `欢迎回来，距上次练习 ${gapDays} 天，今天又留下了练习记录。`,
  scoreMilestone: (threshold: number) => `单曲累计 ${threshold} 遍`,
} as const;
