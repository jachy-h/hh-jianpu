import React, { useEffect, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import {
  communityConfigured, getCommunityAccountProfileIfSignedIn,
} from '../../services/communityScores';
import {
  notifyCommunityPracticeChanged,
  subscribeCommunityAccountChanged,
} from '../../services/communityEvents';
import {
  communityText as copy, formatCommunityAccountLabel,
} from '../../communityScoresConfig';
import TopBarActionButton from '../Layout/TopBarActionButton';
import CommunityLoginDialog from './CommunityLoginDialog';
import CommunityAvatar from './CommunityAvatar';

const ACCOUNT_CENTER_PATH = '/me';

export interface CommunityAccountButtonViewProps {
  readonly visible: boolean;
  readonly nickname: string;
  readonly avatarUrl: string | null;
  readonly active?: boolean;
  readonly onClick: () => void;
}

/**
 * 顶栏账号入口视图：未登录显示「登录」，点击打开登录弹窗；
 * 已登录只显示头像并作为链接进入个人中心，昵称放在悬浮提示里。
 * 独立于顶栏胶囊动作组，不共用胶囊底与边框。
 */
export const CommunityAccountButtonView: React.FC<CommunityAccountButtonViewProps> = ({
  visible, nickname, avatarUrl, active = false, onClick,
}) => {
  if (!visible) return null;
  const trimmedNickname = nickname.trim();
  const loggedIn = Boolean(trimmedNickname);
  return (
    <TopBarActionButton
      icon={loggedIn ? (
        <CommunityAvatar avatarUrl={avatarUrl} size="topbar" decorative />
      ) : (
        <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <circle cx="12" cy="8" r="3.5" />
          <path d="M5 20a7 7 0 0 1 14 0" />
        </svg>
      )}
      label={loggedIn ? trimmedNickname : copy.login}
      iconOnly={loggedIn}
      tip={loggedIn ? trimmedNickname : copy.loginTip}
      ariaLabel={formatCommunityAccountLabel(trimmedNickname)}
      to={loggedIn ? ACCOUNT_CENTER_PATH : undefined}
      onClick={loggedIn ? undefined : onClick}
      active={loggedIn && active}
    />
  );
};

/** 顶栏社区账号入口：读取当前登录态，未登录打开登录弹窗，已登录链接到个人中心。 */
const CommunityAccountButton: React.FC = () => {
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const [open, setOpen] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [nickname, setNickname] = useState('');
  const [avatarUrl, setAvatarUrl] = useState<string | null>(null);
  const [refreshKey, setRefreshKey] = useState(0);

  useEffect(() => {
    if (!communityConfigured) return;
    let active = true;
    void getCommunityAccountProfileIfSignedIn()
      .then((profile) => {
        if (!active) return;
        setNickname(profile?.nickname ?? '');
        setAvatarUrl(profile?.avatar_url ?? null);
      })
      .catch(() => {
        if (!active) return;
        setNickname('');
        setAvatarUrl(null);
      })
      .finally(() => {
        if (active) setLoaded(true);
      });
    return () => { active = false; };
  }, [refreshKey]);

  useEffect(
    () => subscribeCommunityAccountChanged(() => setRefreshKey(previous => previous + 1)),
    [],
  );

  const handleClose = () => {
    setOpen(false);
    setRefreshKey(previous => previous + 1);
  };

  const handleAuthenticated = () => {
    setOpen(false);
    notifyCommunityPracticeChanged();
    navigate(ACCOUNT_CENTER_PATH);
  };

  const loggedIn = Boolean(nickname.trim());

  return (
    <>
      <CommunityAccountButtonView
        visible={communityConfigured && loaded}
        nickname={nickname}
        avatarUrl={avatarUrl}
        active={pathname === ACCOUNT_CENTER_PATH || pathname === `${ACCOUNT_CENTER_PATH}/`}
        onClick={() => setOpen(true)}
      />
      {open && !loggedIn && (
        <CommunityLoginDialog
          onClose={handleClose}
          onAuthenticated={handleAuthenticated}
        />
      )}
    </>
  );
};

export default CommunityAccountButton;
