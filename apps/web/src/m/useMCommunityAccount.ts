import { useCallback, useEffect, useState } from 'react';
import {
  communityConfigured,
  getCommunityAccountProfileIfSignedIn,
  type CommunityAccountProfile,
} from '../services/communityScores';
import { getCommunityLoginEmail } from '../services/communityAccountEmail';
import { subscribeCommunityAccountChanged } from '../services/communityEvents';

export type MCommunityAccountStatus = 'loading' | 'ready' | 'error' | 'unavailable';

export interface MCommunityAccountView {
  readonly status: MCommunityAccountStatus;
  readonly profile: CommunityAccountProfile | null;
  readonly loginEmail: string | null;
  readonly reload: () => void;
}

/** 读取并订阅当前社区账号资料，供 M 站「我的」展示登录态。 */
export function useMCommunityAccount(): MCommunityAccountView {
  const [status, setStatus] = useState<MCommunityAccountStatus>(
    () => (communityConfigured ? 'loading' : 'unavailable'),
  );
  const [profile, setProfile] = useState<CommunityAccountProfile | null>(null);
  const [loginEmail, setLoginEmail] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const reload = useCallback(() => setAttempt(previous => previous + 1), []);

  useEffect(() => subscribeCommunityAccountChanged(reload), [reload]);

  useEffect(() => {
    const handleVisibility = () => {
      if (document.visibilityState === 'visible') reload();
    };
    document.addEventListener('visibilitychange', handleVisibility);
    return () => document.removeEventListener('visibilitychange', handleVisibility);
  }, [reload]);

  useEffect(() => {
    if (!communityConfigured) {
      setStatus('unavailable');
      setProfile(null);
      setLoginEmail(null);
      return undefined;
    }
    let active = true;
    setStatus(previous => (previous === 'ready' ? previous : 'loading'));
    void Promise.all([
      getCommunityAccountProfileIfSignedIn(),
      getCommunityLoginEmail(),
    ])
      .then(([next, email]) => {
        if (!active) return;
        setProfile(next);
        setLoginEmail(next ? email : null);
        setStatus('ready');
      })
      .catch(() => {
        if (!active) return;
        setProfile(null);
        setLoginEmail(null);
        setStatus('error');
      });
    return () => { active = false; };
  }, [attempt]);

  return { status, profile, loginEmail, reload };
}
