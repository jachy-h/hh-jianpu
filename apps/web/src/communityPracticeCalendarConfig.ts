import { formatPracticeDuration } from './communityScoresConfig';
import {
  formatPracticeCalendarDayLabel,
  type PracticeCalendarDayBase,
} from './services/practiceCalendar';

/** 当天至少有多少个参与社区统计的账号练习才公开汇总。 */
export const COMMUNITY_PRACTICE_MIN_PARTICIPANTS = 1;

/** 摘要最多展示的参与者头像数量；超出时用省略徽标提示。 */
export const COMMUNITY_PRACTICE_AVATAR_LIMIT = 5;

/** 按每日去重账号数划分四级蓝色色阶（0 为灰格/暂无公开数据）。 */
export function communityPracticeLevel(participants: number): 0 | 1 | 2 | 3 | 4 {
  if (!Number.isFinite(participants) || participants < COMMUNITY_PRACTICE_MIN_PARTICIPANTS) return 0;
  if (participants <= 5) return 1;
  if (participants <= 10) return 2;
  if (participants <= 20) return 3;
  return 4;
}

export interface CommunityPracticeDayDisplayInput extends PracticeCalendarDayBase {
  readonly participants: number;
  readonly practiceCount: number;
  readonly durationSeconds: number;
}

export interface CommunityPracticeDaySummaryParts {
  readonly label: string;
  readonly participants: number;
  readonly practiceCount: number;
  readonly duration: string;
}

/** 拆出摘要各部分，供界面在「n 人」后插入头像栈；无公开数据返回 null。 */
export function getCommunityPracticeDaySummaryParts(
  day: CommunityPracticeDayDisplayInput,
  reference = new Date(),
): CommunityPracticeDaySummaryParts | null {
  if (day.isFuture || day.participants < COMMUNITY_PRACTICE_MIN_PARTICIPANTS) return null;
  const duration = day.durationSeconds > 0
    ? formatPracticeDuration(day.durationSeconds)
    : '时长未记录';
  return {
    label: formatPracticeCalendarDayLabel(day, reference),
    participants: day.participants,
    practiceCount: day.practiceCount,
    duration,
  };
}

/** 社区练习记录某一天的摘要：今天/日期 + 人数 · 遍数 · 时长。 */
export function formatCommunityPracticeDaySummary(
  day: CommunityPracticeDayDisplayInput,
  reference = new Date(),
): string {
  const summary = getCommunityPracticeDaySummaryParts(day, reference);
  if (!summary) {
    return `${formatPracticeCalendarDayLabel(day, reference)}\u3000暂无公开数据`;
  }
  return `${summary.label}\u3000${summary.participants} 人 · ${summary.practiceCount} 遍 · ${summary.duration}`;
}

/** 摘要头像气泡内展示的参与者昵称；缺失或空白时回退固定文案。 */
export function formatCommunityPracticeParticipantNickname(
  nickname: string | null | undefined,
): string {
  const trimmed = typeof nickname === 'string' ? nickname.trim() : '';
  return trimmed || communityPracticeCalendarText.participantFallbackNickname;
}

export const communityPracticeCalendarText = {
  heading: '社区练习记录',
  loading: '正在加载社区练习记录…',
  loadError: '社区练习记录加载失败',
  retry: '重试',
  empty: '这段时间还没有可公开的练习记录',
  scope: '含所有曲谱',
  legendPeople: '人数',
  legendLess: '少',
  legendMore: '多',
  legendAriaLabel: '人数色阶：灰色为暂无公开数据，蓝色由浅到深分别为 1–5 人、6–10 人、11–20 人、21 人及以上',
  avatarMore: (hiddenCount: number) => `+${hiddenCount}`,
  participantFallbackNickname: '社区乐友',
  participantStackAriaLabel: '当天参与者',
  participantAvatarAriaLabel: (nickname: string) => `${nickname} 的头像`,
  prevDay: '前一天',
  nextDay: '后一天',
  backToToday: '回到今天',
  about: '统计说明',
  aboutTitle: '社区练习记录怎么算？',
  aboutParagraphs: [
    '范围：包含参与社区统计的账号练过的所有曲谱，不记录曲谱源码、歌词或录音内容；当天摘要最多展示 5 位参与者的头像与昵称，超过 5 人以 +N 表示其余人数，悬停、聚焦或点按头像可查看该参与者的昵称与头像，昵称缺失时显示「社区乐友」。从社区曲谱页发起的练习还会按曲谱公开练习者头像、昵称、人数与最近一次练习时间（曲谱卡片最多展示 3 个头像）。',
    '日期：按练习设备的本地日期归组统计，今天的数字会随同步更新；图表最多展示最近 53 周。',
    '人数与练习量：同一个账号每天只算 1 人；同一账号各设备的练习遍数和时长相加，暂停时间不计。旧记录没有时长时显示「时长未记录」，设备重复同步会替换该设备的当日记录。',
    '公开门槛：每天至少有 1 个账号练习就展示汇总，灰色表示暂无公开数据；任何人（包括游客）都能查看。四档蓝色由浅到深分别表示 1–5 人、6–10 人、11–20 人、21 人及以上。',
    '管理：可在「社区账号」弹窗的「参与社区统计」中关闭，关闭后会删除该账号已上传的全部统计并保留本机练习记录；重新开启可再次参与。',
  ] as const,
  aboutClose: '知道了',
  gridAriaLabel: '练习日期，左右切换周，上下切换天',
} as const;
