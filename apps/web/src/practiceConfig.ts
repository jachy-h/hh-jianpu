/** 练习次数区间与对应鼓励语；数字越大，语气越“熟练/老手”。 */
export interface PracticeEncouragementRange {
  readonly min: number;
  readonly max: number | null;
  readonly messages: readonly string[];
}

export const PRACTICE_ENCOURAGEMENT_RANGES: readonly PracticeEncouragementRange[] = [
  {
    min: 1,
    max: 2,
    messages: [
      '第一次练习，已经迈出第一步！',
      '开个好头，继续保持！',
      '手感正在苏醒～',
    ],
  },
  {
    min: 3,
    max: 9,
    messages: [
      '越来越顺了！',
      '节奏感在线！',
      '进步看得见！',
      '这一遍很认真～',
    ],
  },
  {
    min: 10,
    max: 29,
    messages: [
      '十遍之后，明显更稳了！',
      '熟练度正在上涨！',
      '这段旋律开始听你的了！',
      '坚持练习，音准会更好！',
    ],
  },
  {
    min: 30,
    max: 99,
    messages: [
      '已经是老手了！',
      '稳定输出，太强了！',
      '这份坚持很酷！',
      '每一次练习都算数！',
    ],
  },
  {
    min: 100,
    max: null,
    messages: [
      '百遍成曲，真正的练习家！',
      '传奇练习次数！',
      '你和这首曲子已经很熟了！',
    ],
  },
];

/** 按练习次数挑一条随机鼓励语。 */
export function practiceEncouragementForCount(count: number): string {
  if (count <= 0) return '';
  const range = PRACTICE_ENCOURAGEMENT_RANGES.find(item =>
    count >= item.min && (item.max === null || count <= item.max)
  ) ?? PRACTICE_ENCOURAGEMENT_RANGES[PRACTICE_ENCOURAGEMENT_RANGES.length - 1];
  return range.messages[Math.floor(Math.random() * range.messages.length)] ?? '';
}
