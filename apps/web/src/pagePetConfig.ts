/** 小黑猫气泡里显示的候选邀请码；由 Supabase 实时查询过滤出仍未使用的码。 */
export const PAGE_PET_INVITE_CODES: readonly string[] = [
  'ntck80',
  'hywyge',
  'j6bb6v',
  '3mg2qa',
  'neexsw',
];

export const PAGE_PET_INVITE_BUBBLE_MS = 8000;
export const PAGE_PET_INVITE_LOADING_MESSAGE = '喵，正在找邀请码…';
export const PAGE_PET_INVITE_EMPTY_MESSAGE = '喵, 暂时没有邀请码了';
export const PAGE_PET_INVITE_ERROR_MESSAGE = '喵，暂时看不到邀请码了';
export const PAGE_PET_HIT_HINT = '点我看邀请码；右键让我躲起来';

/** 只选择第一个可用邀请码；没有时返回 null。 */
export function pickPagePetInviteCode(
  codes: readonly string[] = PAGE_PET_INVITE_CODES,
  isAvailable: (code: string) => boolean = () => true,
): string | null {
  for (const code of codes) {
    const trimmed = code.trim();
    if (trimmed && isAvailable(trimmed)) return trimmed;
  }
  return null;
}
