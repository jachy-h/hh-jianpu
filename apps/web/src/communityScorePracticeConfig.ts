/**
 * 社区曲谱卡片练习者展示配置。
 *
 * 固定文案、头像数量上限、批量读取范围与格式化逻辑集中在此，
 * 组件与服务只读取配置，不复制文案。
 */

/** 卡片右上角最多展示的练习者头像数量；超出后显示 +N 徽标。 */
export const COMMUNITY_SCORE_PRACTICE_AVATAR_LIMIT = 3;
/** 单次批量读取摘要最多允许的曲谱数量（列表一页 24 首，留出余量）。 */
export const COMMUNITY_SCORE_PRACTICE_BATCH_LIMIT = 60;
/** 本机最多保存多少首曲谱的上次查看人数基准，超出时淘汰最早记录。 */
export const COMMUNITY_SCORE_PRACTICE_BASELINE_LIMIT = 100;
/** 单台设备最多同步的社区曲谱练习条目数量。 */
export const COMMUNITY_SCORE_PRACTICE_SYNC_LIMIT = 2000;

export const communityScorePracticeText = {
  receiptTitle: 'Crew',
  participantStackLabel: '练习过此曲谱的乐友',
  participantStackAriaLabel: (count: number) => `${count} 人练习过此曲谱`,
  participantAvatarAriaLabel: (nickname: string) => `${nickname} 的头像`,
  avatarMore: (hiddenCount: number) => `+${hiddenCount}`,
  participantFallbackNickname: '社区乐友',
  recentPracticeLabel: '最近一次',
  recentPracticeSuffix: '练习',
  loadError: '暂时无法读取曲谱练习记录，请重试。',
  invalidData: '曲谱练习记录格式异常。',
  invalidPracticeEntry: '曲谱练习记录参数不合法。',
  participantChange: (increase: number) => `比上次查看多 ${increase} 个账号练过`,
} as const;

/** 摘要气泡里的参与者昵称：缺失或空白时回退固定文案。 */
export function formatCommunityScorePracticeNickname(nickname: string | null | undefined): string {
  const trimmed = typeof nickname === 'string' ? nickname.trim() : '';
  return trimmed || communityScorePracticeText.participantFallbackNickname;
}

/** 把最近练习时间按北京时间格式化为 `YYYY-MM-DD HH:mm`。 */
export function formatCommunityScorePracticeTime(value: string | number | Date | null | undefined): string {
  if (value === null || value === undefined) return '';
  const date = value instanceof Date ? value : new Date(value);
  if (!Number.isFinite(date.getTime())) return '';
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Shanghai',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(date);
  const get = (type: Intl.DateTimeFormatPartTypes) => parts.find(part => part.type === type)?.value ?? '';
  return `${get('year')}-${get('month')}-${get('day')} ${get('hour')}:${get('minute')}`;
}

/** 生成小票上半句：Jachy、Amy、张三 等 12 人练习过。 */
export function formatCommunityScorePracticeNames(
  nicknames: readonly (string | null | undefined)[],
  participantCount: number,
): string {
  const count = Number.isFinite(participantCount) && participantCount > 0
    ? Math.floor(participantCount)
    : 0;
  if (count === 0) return '';
  const names = nicknames
    .slice(0, COMMUNITY_SCORE_PRACTICE_AVATAR_LIMIT)
    .map(formatCommunityScorePracticeNickname);
  if (names.length === 0) return `共 ${count} 人练习过`;
  if (count <= 1) return `${names[0]} 练习过`;
  return `${names.join('、')} 等 ${count} 人练习过`;
}

/** 生成头像气泡的小票正文：名字与人数，最近一次北京时间练习。 */
export function formatCommunityScorePracticeReceipt(summary: {
  readonly participantCount: number;
  readonly participantNicknames: readonly (string | null | undefined)[];
  readonly lastPracticedAt: string | null | undefined;
}): string {
  const names = formatCommunityScorePracticeNames(summary.participantNicknames, summary.participantCount);
  if (!names) return '';
  const time = formatCommunityScorePracticeTime(summary.lastPracticedAt);
  if (!time) return names;
  return `${names}，最近一次 ${time} 练习`;
}
