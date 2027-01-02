import { getCommunityClient } from './communityScores';
import {
  communityText as copy,
  isValidCommunityEmail,
  normalizeCommunityEmail,
} from '../communityScoresConfig';

export interface CommunityEmailChange {
  readonly email: string;
  readonly password: string;
}

/** 把改邮箱函数的错误码映射为界面固定文案。 */
export function mapCommunityEmailUpdateErrorCode(code: unknown): string {
  switch (code) {
    case 'email_taken':
      return copy.emailTaken;
    case 'invalid_password':
      return copy.invalidPassword;
    case 'same_email':
      return copy.emailSame;
    case 'rate_limited':
      return copy.rateLimited;
    case 'unauthorized':
      return copy.invalidCredentials;
    case 'invalid_fields':
      return copy.invalidEmail;
    default:
      return copy.emailUpdateError;
  }
}

/** 读取当前登录账号在 Supabase Auth 中的邮箱（老账号为内部合成邮箱）。 */
export async function getCommunityLoginEmail(): Promise<string | null> {
  const client = await getCommunityClient();
  const { data, error } = await client.auth.getSession();
  if (error) throw error;
  return data.session?.user.email ?? null;
}

/** 修改/绑定当前登录账号的真实邮箱；完成后刷新本机会话中的用户信息。 */
export async function updateCommunityLoginEmail(values: CommunityEmailChange): Promise<string> {
  const nextEmail = normalizeCommunityEmail(values.email);
  if (!isValidCommunityEmail(nextEmail)) throw new Error(copy.invalidEmail);
  if (!values.password) throw new Error(copy.currentPasswordRequired);

  const client = await getCommunityClient();
  const { data, error } = await client.functions.invoke('community-account-email', {
    body: { email: nextEmail, password: values.password },
  });
  if (error) {
    const response: unknown = error.context;
    let failure = copy.emailUpdateError as string;
    if (response instanceof Response) {
      const body: unknown = await response.json().catch(() => null);
      if (body && typeof body === 'object' && 'code' in body) {
        failure = mapCommunityEmailUpdateErrorCode(body.code);
      }
    }
    throw new Error(failure);
  }
  const savedEmail = data && typeof data === 'object' && 'email' in data && typeof data.email === 'string'
    ? data.email
    : nextEmail;
  try {
    const refreshed = await client.auth.refreshSession();
    return refreshed.data?.session?.user?.email ?? savedEmail;
  } catch {
    return savedEmail;
  }
}
