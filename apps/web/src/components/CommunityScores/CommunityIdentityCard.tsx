import React from 'react';
import { communityAvatarText as avatarCopy } from '../../communityAvatars';
import { communityText as copy } from '../../communityScoresConfig';
import { Badge, Button } from '../ui/shadcn';
import Tooltip from '../ui/Tooltip';
import CommunityAvatar from './CommunityAvatar';

interface CommunityIdentityCardProps {
  readonly nickname: string;
  readonly avatarUrl: string | null;
  readonly profileLoading: boolean;
  readonly profileError: string;
  readonly editing: boolean;
  readonly editDisabled?: boolean;
  readonly editButtonRef?: React.Ref<HTMLButtonElement>;
  readonly onToggleEdit: () => void;
  readonly onRetryProfile: () => void;
}

const EditIcon: React.FC = () => (
  <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
    <path strokeLinecap="round" strokeLinejoin="round" d="M4 20h4l10-10a2.8 2.8 0 0 0-4-4L4 16v4Z" />
    <path strokeLinecap="round" strokeLinejoin="round" d="m13.5 7.5 3 3" />
  </svg>
);

const MusicBadgeIcon: React.FC = () => (
  <svg className="h-3 w-3" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
    <path strokeLinecap="round" strokeLinejoin="round" d="M9 18V5l10-2v13" />
    <circle cx="6" cy="18" r="3" />
    <circle cx="16" cy="16" r="3" />
  </svg>
);

/** 个人中心右侧栏的身份小卡片内容：头像、昵称、账号标识与资料编辑入口。 */
const CommunityIdentityCard: React.FC<CommunityIdentityCardProps> = ({
  nickname, avatarUrl, profileLoading, profileError, editing, editDisabled = false,
  editButtonRef, onToggleEdit, onRetryProfile,
}) => (
  <section aria-label={avatarCopy.cardAriaLabel} aria-busy={profileLoading} className="space-y-3">
    <div className="flex items-start justify-between gap-2">
      <Badge className="gap-1 border-link/20 bg-selection px-2 py-0.5 text-link">
        <MusicBadgeIcon />
        {avatarCopy.cardBadge}
      </Badge>
      {!editing && (
        <Tooltip content={avatarCopy.editProfileTip} placement="bottom" disabled={editDisabled}>
          <Button
            ref={editButtonRef}
            type="button"
            variant="ghost"
            size="sm"
            className="-mr-1 -mt-1 shrink-0 text-secondary"
            disabled={editDisabled}
            onClick={onToggleEdit}
          >
            <EditIcon />
            {avatarCopy.editProfile}
          </Button>
        </Tooltip>
      )}
    </div>
    <div className="flex items-center gap-3">
      <span className={`inline-flex shrink-0 items-center justify-center rounded-full bg-paper p-px ring-1 ring-divider transition-opacity ${profileLoading ? 'opacity-60' : ''}`}>
        <CommunityAvatar
          avatarUrl={avatarUrl}
          size="xl"
          className="transition-transform duration-150 ease-out hover:rotate-6 hover:scale-[1.2]"
        />
      </span>
      <div className="min-w-0 flex-1">
        <h3 className="break-words text-base font-semibold leading-6 text-ink">{nickname}</h3>
        <p className="mt-0.5 text-xs leading-5 text-secondary">{copy.accountHeaderSubtitle}</p>
      </div>
    </div>
    {profileLoading && <span role="status" className="sr-only">{avatarCopy.loadingProfile}</span>}
    {profileError && (
      <div className="flex flex-wrap items-center gap-2">
        <p role="alert" className="text-xs text-error">{profileError}</p>
        <Button type="button" variant="outline" size="sm" disabled={profileLoading} onClick={onRetryProfile}>
          {copy.retry}
        </Button>
      </div>
    )}
  </section>
);

export default CommunityIdentityCard;
