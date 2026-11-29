/**
 * 练习拍数统计与排行榜的纯逻辑。
 *
 * 只做计数、取整与文案格式化，不接触容器 API，方便单独测试。
 */

/** 排行榜分数允许区间，来自小工具 submitScore 契约。 */
export const LEADERBOARD_SCORE_MIN = -1_000_000;
export const LEADERBOARD_SCORE_MAX = 1_000_000;

export type LeaderboardBoardId = 'total' | 'session';

export interface LeaderboardBoardDefinition {
  readonly id: LeaderboardBoardId;
  /** 小工具榜位编号，1–5。 */
  readonly board: number;
  readonly label: string;
  readonly hint: string;
  readonly unit: string;
}

/**
 * 两个榜位共用一次练习拍数：
 * - 1 号榜记录历史累计拍数，越练越大；
 * - 2 号榜记录单次练习拍数，取历史最好的一次。
 * submitScore 每个周期只保留最好成绩，两个榜都是单调不减的分数，语义一致。
 */
export const LEADERBOARD_BOARDS: readonly LeaderboardBoardDefinition[] = [
  {
    id: 'total',
    board: 1,
    label: '累计总拍数',
    hint: '历史累计的练习拍数',
    unit: '拍',
  },
  {
    id: 'session',
    board: 2,
    label: '单次练习',
    hint: '一次练习的拍数，取历史最好',
    unit: '拍',
  },
];

export const LEADERBOARD_BOARD_MAP: Record<LeaderboardBoardId, LeaderboardBoardDefinition> = {
  total: LEADERBOARD_BOARDS[0],
  session: LEADERBOARD_BOARDS[1],
};

export const LEADERBOARD_BOARD_IDS: readonly LeaderboardBoardId[] = ['total', 'session'];

export type LeaderboardPeriod = 'all' | 'month' | 'week' | 'day';

export interface LeaderboardPeriodOption {
  readonly id: LeaderboardPeriod;
  readonly label: string;
  readonly hint: string;
}

export const LEADERBOARD_PERIODS: readonly LeaderboardPeriodOption[] = [
  { id: 'all', label: '总榜', hint: '历史最好成绩' },
  { id: 'month', label: '本月', hint: '本月最好成绩' },
  { id: 'week', label: '本周', hint: '本周最好成绩' },
  { id: 'day', label: '今日', hint: '今日最好成绩' },
];

/** 本地累计存档的状态。 */
export type PracticeStorageStatus = 'loading' | 'saved' | 'unavailable' | 'failed';

/** 排行榜能力的可用状态。运行期提交失败不会把入口隐藏，只在面板内提示。 */
export type LeaderboardAvailability = 'checking' | 'available' | 'unavailable';

export interface BeatCountStep {
  /** 下一次比较使用的绝对拍游标。 */
  readonly cursor: number;
  /** 本次新完成的拍数。 */
  readonly delta: number;
}

/**
 * 根据连续的拍位置统计新完成的整拍数量。
 *
 * 拍位置回退（换拍号重置、停止回到起点）时只把游标退回去，
 * 不产生负数，也不会重复计入已经完成的拍。
 */
export const countBeats = (cursor: number, positionBeats: number): BeatCountStep => {
  if (!Number.isFinite(positionBeats)) return { cursor, delta: 0 };
  const whole = Math.max(0, Math.floor(positionBeats));
  if (whole <= cursor) return { cursor: whole, delta: 0 };
  return { cursor: whole, delta: whole - cursor };
};

/** 把分数收敛到排行榜允许的区间；非有限值按 0 处理。 */
export const clampLeaderboardScore = (value: number): number => {
  if (!Number.isFinite(value)) return 0;
  const rounded = Math.round(value);
  return Math.min(LEADERBOARD_SCORE_MAX, Math.max(LEADERBOARD_SCORE_MIN, rounded));
};

/** 千分位格式化，避免依赖 Intl 在旧内核上的差异。 */
export const formatBeatCount = (value: number): string => {
  if (!Number.isFinite(value)) return '0';
  const whole = Math.max(0, Math.floor(value));
  return String(whole).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
};
