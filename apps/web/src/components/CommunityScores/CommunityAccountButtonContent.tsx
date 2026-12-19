import React from 'react';
import { formatCommunityAccountLabel } from '../../communityScoresConfig';
import CommunityAvatar from './CommunityAvatar';

export interface CommunityAccountButtonContentProps {
  readonly nickname: string;
  readonly avatarUrl: string | null;
}

/** 社区曲谱列表右上角入口：已登录时在「社区账号 · 昵称」后展示头像。 */
const CommunityAccountButtonContent: React.FC<CommunityAccountButtonContentProps> = ({
  nickname, avatarUrl,
}) => (
  <span className="flex min-w-0 items-center gap-1.5">
    <span className="truncate">
      {formatCommunityAccountLabel(nickname)}
    </span>
    {nickname && (
      <CommunityAvatar
        avatarUrl={avatarUrl}
        size="xs"
        decorative
        className="ring-1 ring-divider"
      />
    )}
  </span>
);

export default CommunityAccountButtonContent;
