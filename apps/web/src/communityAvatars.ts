export const COMMUNITY_AVATAR_API_ENDPOINT = 'https://v2.xxapi.cn/api/head';
const COMMUNITY_AVATAR_URL_PATTERN =
  /^https:\/\/images\.xxapi\.cn\/images\/head\/[A-Za-z0-9_-]+\.(?:jpg|jpeg|png|webp)$/;

/** 只接受 xxapi 随机头像接口返回的头像图片地址。 */
export function isCommunityAvatarUrl(value: unknown): value is string {
  return typeof value === 'string'
    && value.length <= 300
    && COMMUNITY_AVATAR_URL_PATTERN.test(value);
}

export function parseCommunityAvatarApiResponse(data: unknown): string | null {
  if (!data || typeof data !== 'object' || Array.isArray(data)) return null;
  const record = data as Record<string, unknown>;
  const code = typeof record.code === 'string' ? Number(record.code) : record.code;
  if (code !== 200) return null;
  return isCommunityAvatarUrl(record.data) ? record.data : null;
}

export const communityAvatarText = {
  cardAriaLabel: '社区账号身份卡',
  cardBadge: '社区账号',
  loadingProfile: '正在读取头像…',
  defaultAvatarLabel: '默认头像',
  randomAvatarLabel: '随机头像',
  avatarAlt: (label: string) => `头像：${label}`,
  randomAvatar: '换一个随机头像',
  fetchingRandomAvatar: '正在获取随机头像…',
  randomAvatarError: '暂时无法获取随机头像，请重试。',
  avatarSaved: '头像已更新。',
  avatarLoadError: '暂时无法读取头像，请重试。',
  avatarSectionLabel: '头像',
  avatarHint: '更换后立即生效，并同步到顶栏。',
  editProfile: '编辑资料',
  editProfileTip: '编辑头像和昵称',
} as const;
