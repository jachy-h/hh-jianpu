import { Button } from '../ui/shadcn';
import React from 'react';
import { communityAvatarText as avatarCopy } from '../../communityAvatars';
import { communityText as copy } from '../../communityScoresConfig';
import ButtonTip from '../ui/ButtonTip';
import CommunityAvatar from './CommunityAvatar';

interface CommunityIdentityCardProps {
  readonly nickname: string;
  readonly avatarUrl: string | null;
  readonly profileLoading: boolean;
  readonly profileError: string;
  readonly saveError?: string;
  readonly randomLoading: boolean;
  readonly message: string;
  readonly editing: boolean;
  readonly editDisabled?: boolean;
  readonly onToggleEdit: () => void;
  readonly onRandomAvatar: () => void;
  readonly onRetryProfile: () => void;
}

/** 社区账号弹窗顶部的身份卡：展示头像与昵称，点击编辑后才显示换随机头像与昵称编辑入口。 */
const CommunityIdentityCard: React.FC<CommunityIdentityCardProps> = ({
  nickname, avatarUrl, profileLoading, profileError, saveError = '',
  randomLoading, message, editing, editDisabled = false,
  onToggleEdit, onRandomAvatar, onRetryProfile,
}) => (
  <section
    aria-label={avatarCopy.cardAriaLabel}
    aria-busy={profileLoading || randomLoading}
    className="relative overflow-hidden rounded-2xl border border-divider bg-gradient-to-br from-link-soft via-score-paper to-accent-soft/70 p-4"
  >
    <span
      aria-hidden="true"
      className="pointer-events-none absolute -right-10 -top-12 h-32 w-32 rounded-full bg-link/10 blur-2xl"
    />
    <div className="relative flex items-start gap-3">
      <span className={`shrink-0 rounded-full bg-paper/70 p-1 ring-1 ring-divider transition-opacity ${profileLoading ? 'opacity-60' : ''}`}>
        <CommunityAvatar avatarUrl={avatarUrl} size="lg" />
      </span>
      <div className="min-w-0 flex-1">
        <p className="break-words text-lg font-semibold leading-6 text-ink">{nickname}</p>
        <span className="mt-1.5 inline-flex items-center gap-1 rounded-full bg-paper/80 px-2 py-0.5 text-[11px] leading-4 text-secondary ring-1 ring-divider">
          <svg className="h-3 w-3" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
            <path strokeLinecap="round" strokeLinejoin="round" d="M9 18V5l10-2v13" />
            <circle cx="6" cy="18" r="3" />
            <circle cx="16" cy="16" r="3" />
          </svg>
          {avatarCopy.cardBadge}
        </span>
      </div>
      <ButtonTip
        type="button"
        variant="secondary"
        size="sm"
        tipContent={editing ? avatarCopy.finishEditTip : avatarCopy.editProfileTip}
        disabled={editDisabled}
        aria-expanded={editing}
        onClick={onToggleEdit}
      >
        <span className="inline-flex items-center gap-1">
          <svg className="h-3.5 w-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
            <path strokeLinecap="round" strokeLinejoin="round" d="M4 20h4l10-10a2.8 2.8 0 0 0-4-4L4 16v4Z" />
            <path strokeLinecap="round" strokeLinejoin="round" d="m13.5 7.5 3 3" />
          </svg>
          {editing ? avatarCopy.finishEdit : avatarCopy.editProfile}
        </span>
      </ButtonTip>
    </div>
    {editing && (
      <div className="relative mt-3">
        <Button variant="outline" size={null}
          type="button"
          disabled={randomLoading}
          onClick={onRandomAvatar}
          className="secondary-control font-medium rounded-md px-2 py-1 text-xs"
        >
          {randomLoading ? avatarCopy.fetchingRandomAvatar : avatarCopy.randomAvatar}
        </Button>
      </div>
    )}
    {profileLoading && <span role="status" className="sr-only">{avatarCopy.loadingProfile}</span>}
    {randomLoading && <span role="status" className="sr-only">{avatarCopy.fetchingRandomAvatar}</span>}
    {profileError && (
      <div className="relative mt-2 flex flex-wrap items-center gap-2">
        <p role="alert" className="text-xs text-error">{profileError}</p>
        <ButtonTip type="button" size="sm" tipContent={copy.retry} disabled={profileLoading} onClick={onRetryProfile}>
          {copy.retry}
        </ButtonTip>
      </div>
    )}
    {saveError && <p role="alert" className="relative mt-2 text-xs text-error">{saveError}</p>}
    {message && <p role="status" className="relative mt-2 text-xs text-secondary">{message}</p>}
  </section>
);

export default CommunityIdentityCard;
