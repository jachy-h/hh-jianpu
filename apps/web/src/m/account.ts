// ============================================================
// account.ts — M 站社区账号操作封装（复用主站认证服务与事件契约）
// ============================================================
import { registerCommunityAccount, signInToCommunity } from '../services/communityScores';
import { signOutCommunityAccount } from '../services/communitySession';
import { notifyCommunityAccountChanged, notifyCommunityPracticeChanged } from '../services/communityEvents';

export type MAccountAuthMode = 'login' | 'register';

export interface MAccountAuthValues {
  /** 登录时使用：邮箱或旧版用户名。 */
  readonly identifier?: string;
  /** 注册时使用：邮箱。 */
  readonly email?: string;
  readonly password: string;
}

/** 登录或邮箱注册，成功后广播账号变更。 */
export async function authenticateMCommunity(
  mode: MAccountAuthMode,
  values: MAccountAuthValues,
): Promise<string> {
  const nickname = mode === 'register'
    ? await registerCommunityAccount({
      email: values.email ?? '',
      password: values.password,
    })
    : await signInToCommunity({
      identifier: values.identifier ?? '',
      password: values.password,
    });
  notifyCommunityAccountChanged();
  notifyCommunityPracticeChanged();
  return nickname;
}

/** 退出当前社区账号；只清会话，不动本机曲谱与练习记录。 */
export async function signOutMCommunity(): Promise<void> {
  await signOutCommunityAccount();
  notifyCommunityAccountChanged();
  notifyCommunityPracticeChanged();
}
