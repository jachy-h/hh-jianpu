export const COMMUNITY_DEFAULT_NICKNAME_PREFIX = '社区乐友';
export const COMMUNITY_NICKNAME_MAX_LENGTH = 32;

const COMMUNITY_NICKNAME_CONTROL_PATTERN = /[\p{Cc}\u2028\u2029]/u;

/** 社区账号昵称规则：非空、前后空白去除后最多 32 个字符、不能包含控制字符或换行。 */
export function isValidCommunityNickname(value: string): boolean {
  if (typeof value !== 'string' || COMMUNITY_NICKNAME_CONTROL_PATTERN.test(value)) return false;
  const nickname = value.trim();
  return nickname.length > 0 && Array.from(nickname).length <= COMMUNITY_NICKNAME_MAX_LENGTH;
}

/**
 * 生成默认昵称：社区乐友 + 当前时间戳进制36 + 随机数进制36（去掉 0. 前缀）。
 * 唯一性由创建账号前的查重与数据库唯一索引共同保证。
 */
export function createDefaultCommunityNickname(
  now: number = Date.now(),
  random: () => number = Math.random,
): string {
  const timestampPart = Math.floor(now).toString(36);
  const randomValue = random();
  const randomPart = Number.isFinite(randomValue) ? randomValue.toString(36).slice(2) : '';
  return `${COMMUNITY_DEFAULT_NICKNAME_PREFIX}${timestampPart}${randomPart || '0'}`;
}
