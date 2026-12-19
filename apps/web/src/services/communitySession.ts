import { getCommunityClient } from './communityScores';
import { clearPracticeSharingCache } from './practiceSharing';
import { setPracticeAccount } from './practiceAccount';

/**
 * 退出当前受邀社区账号的本机会话。
 *
 * 清空练习分享开关缓存，下个账号以服务端读取结果为准；不清理本地练习记录。
 */
export async function signOutCommunityAccount(): Promise<void> {
  const client = await getCommunityClient();
  const { error } = await client.auth.signOut({ scope: 'local' });
  if (error) throw error;
  setPracticeAccount(null);
  clearPracticeSharingCache();
}
