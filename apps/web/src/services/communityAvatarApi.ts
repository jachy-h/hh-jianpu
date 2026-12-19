import {
  COMMUNITY_AVATAR_API_ENDPOINT,
  communityAvatarText,
  parseCommunityAvatarApiResponse,
} from '../communityAvatars';

/** 调用 xxapi 随机头像接口，只返回通过域名与扩展名校验的图片地址。 */
export async function fetchRandomCommunityAvatar(): Promise<string> {
  const response = await fetch(COMMUNITY_AVATAR_API_ENDPOINT, {
    method: 'GET',
    headers: { Accept: 'application/json' },
    cache: 'no-store',
    referrerPolicy: 'no-referrer',
    signal: AbortSignal.timeout(10000),
  });
  if (!response.ok) throw new Error(communityAvatarText.randomAvatarError);
  let payload: unknown;
  try {
    payload = await response.json();
  } catch {
    throw new Error(communityAvatarText.randomAvatarError);
  }
  const url = parseCommunityAvatarApiResponse(payload);
  if (!url) throw new Error(communityAvatarText.randomAvatarError);
  return url;
}
