export const COMMUNITY_INVITE_ALPHABET = '0123456789abcdefghjkmnpqrstvwxyz';

// 小写 Crockford Base32，去掉易混淆的 i、l、o、u。
const COMMUNITY_INVITE_PATTERN = /^[0-9a-hjkmnp-tv-z]{6}$/;

export function normalizeCommunityInvite(invite: string): string {
  return invite.trim().toLowerCase();
}

export function isValidCommunityInvite(code: string): boolean {
  return COMMUNITY_INVITE_PATTERN.test(code);
}
