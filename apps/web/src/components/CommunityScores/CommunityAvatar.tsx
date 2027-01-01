import React, { useEffect, useState } from 'react';
import { communityAvatarText as copy, isCommunityAvatarUrl } from '../../communityAvatars';

interface CommunityAvatarProps {
  readonly avatarUrl?: string | null;
  readonly size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl' | 'topbar';
  /** 作为装饰图时不暴露 img 语义。 */
  readonly decorative?: boolean;
  readonly className?: string;
}

const SIZE_CLASS: Record<NonNullable<CommunityAvatarProps['size']>, string> = {
  xs: 'h-[18px] w-[18px]',
  sm: 'h-9 w-9',
  md: 'h-12 w-12',
  lg: 'h-16 w-16',
  xl: 'h-[54px] w-[54px]',
  topbar: 'h-6 w-6',
};

/** 社区账号头像：只展示 xxapi 随机头像，未设置或加载失败时显示通用占位图。 */
const CommunityAvatar: React.FC<CommunityAvatarProps> = ({
  avatarUrl, size = 'md', decorative = false, className = '',
}) => {
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  useEffect(() => {
    setFailedUrl(null);
  }, [avatarUrl]);
  const externalUrl = isCommunityAvatarUrl(avatarUrl) && failedUrl !== avatarUrl ? avatarUrl : null;
  const label = externalUrl ? copy.randomAvatarLabel : copy.defaultAvatarLabel;
  return (
    <span
      role={decorative ? undefined : 'img'}
      aria-label={decorative ? undefined : copy.avatarAlt(label)}
      aria-hidden={decorative ? true : undefined}
      className={`inline-flex shrink-0 overflow-hidden rounded-full ${SIZE_CLASS[size]} ${className}`.trim()}
    >
      {externalUrl ? (
        <img
          src={externalUrl}
          alt=""
          referrerPolicy="no-referrer"
          loading="lazy"
          draggable={false}
          className="h-full w-full object-cover"
          onError={() => setFailedUrl(externalUrl)}
        />
      ) : (
        <svg viewBox="0 0 64 64" className="h-full w-full" aria-hidden="true" focusable="false">
          <rect width="64" height="64" fill="#eef2ff" />
          <circle cx="32" cy="25" r="11" fill="#9db2e8" />
          <path d="M12 57c2-11 10-17 20-17s18 6 20 17" fill="#9db2e8" />
          <circle cx="51" cy="13" r="3" fill="#ffd95b" />
        </svg>
      )}
    </span>
  );
};

export default CommunityAvatar;
