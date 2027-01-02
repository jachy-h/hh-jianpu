import { useCallback, useEffect, useSyncExternalStore } from 'react';
import {
  ensureMCommunityAccountLoaded,
  getMCommunityAccountState,
  refreshMCommunityAccount,
  subscribeMCommunityAccount,
  type MCommunityAccountState,
  type MCommunityAccountStatus,
} from './mAccountState';

export type { MCommunityAccountStatus } from './mAccountState';

export interface MCommunityAccountView {
  readonly status: MCommunityAccountStatus;
  readonly profile: MCommunityAccountState['profile'];
  readonly loginEmail: string | null;
  readonly reload: () => void;
}

/** 读取并订阅当前社区账号资料，供 M 站「我的」展示登录态；跨页面复用缓存。 */
export function useMCommunityAccount(): MCommunityAccountView {
  const state = useSyncExternalStore(
    subscribeMCommunityAccount,
    getMCommunityAccountState,
    getMCommunityAccountState,
  );
  const reload = useCallback(() => {
    void refreshMCommunityAccount();
  }, []);

  useEffect(() => {
    ensureMCommunityAccountLoaded();
  }, []);

  return {
    status: state.status,
    profile: state.profile,
    loginEmail: state.loginEmail,
    reload,
  };
}
