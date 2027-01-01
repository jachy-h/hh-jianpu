import React from 'react';
import { communityAvatarText as avatarCopy } from '../../communityAvatars';
import { communityText as copy } from '../../communityScoresConfig';
import { Button, Input } from '../ui/shadcn';

interface CommunityProfileEditorProps {
  readonly compact?: boolean;
  readonly nickname: string;
  readonly accountNickname: string;
  readonly busy: boolean;
  readonly nicknameError: string;
  readonly randomLoading: boolean;
  readonly randomError: string;
  readonly randomMessage: string;
  readonly onNicknameChange: (value: string) => void;
  readonly onRandomAvatar: () => void;
  readonly onCancel: () => void;
  readonly onSubmit: (event: React.FormEvent<HTMLFormElement>) => void;
}

const RefreshIcon: React.FC<{ readonly spinning: boolean }> = ({ spinning }) => (
  <svg
    className={`h-4 w-4 motion-safe:animate-spin ${spinning ? '' : 'hidden'}`.trim()}
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.8"
    aria-hidden="true"
  >
    <path strokeLinecap="round" strokeLinejoin="round" d="M20 11a8 8 0 1 0-2.3 5.7M20 4v7h-7" />
  </svg>
);

/** 社区账号资料编辑面板：随机头像即时保存，昵称与校验状态在表单内统一提交。 */
const CommunityProfileEditor: React.FC<CommunityProfileEditorProps> = ({
  compact = false, nickname, accountNickname, busy, nicknameError, randomLoading, randomError, randomMessage,
  onNicknameChange, onRandomAvatar, onCancel, onSubmit,
}) => {
  const unchangedNickname = nickname.trim() === accountNickname;
  const avatarSection = (
    <div className="space-y-2">
      <p className="text-sm font-medium text-ink">{avatarCopy.avatarSectionLabel}</p>
      <p className="text-xs leading-5 text-secondary">{avatarCopy.avatarHint}</p>
      <Button
        type="button"
        variant="outline"
        size="sm"
        disabled={randomLoading}
        aria-busy={randomLoading}
        onClick={onRandomAvatar}
      >
        <RefreshIcon spinning={randomLoading} />
        {randomLoading ? avatarCopy.fetchingRandomAvatar : avatarCopy.randomAvatar}
      </Button>
      {randomError && <p role="alert" className="text-xs leading-5 text-error">{randomError}</p>}
      {randomMessage && <p role="status" className="text-xs leading-5 text-success">{randomMessage}</p>}
    </div>
  );
  const nicknameSection = (
    <div className="space-y-3">
      <label className="block space-y-1 text-sm">
        <span className="font-medium text-ink">{copy.editNickname}</span>
        <Input
          autoFocus
          autoComplete="nickname"
          disabled={busy}
          value={nickname}
          aria-invalid={nicknameError ? true : undefined}
          aria-describedby={nicknameError ? 'community-nickname-error' : 'community-nickname-rule'}
          className="w-full"
          onChange={event => onNicknameChange(event.target.value)}
        />
        {nicknameError ? (
          <span id="community-nickname-error" role="alert" className="block text-xs leading-5 text-error">
            {nicknameError}
          </span>
        ) : (
          <span id="community-nickname-rule" className="block text-xs leading-5 text-secondary">
            {copy.nicknameRule}
          </span>
        )}
      </label>
      <div className="flex flex-wrap justify-end gap-2">
        <Button type="button" variant="outline" disabled={busy} onClick={onCancel}>
          {copy.cancel}
        </Button>
        <Button type="submit" disabled={busy || unchangedNickname} aria-busy={busy}>
          {copy.saveNickname}
        </Button>
      </div>
    </div>
  );
  return (
    <form
      className={`${compact
        ? 'mt-3 space-y-3 rounded-md border border-divider bg-canvas px-3 py-3'
        : 'mt-4 rounded-lg border border-divider bg-canvas/60 p-4'}`}
      noValidate
      aria-busy={busy || randomLoading}
      onSubmit={onSubmit}
    >
      {compact ? (
        <>
          {avatarSection}
          {nicknameSection}
        </>
      ) : (
        <div className="grid gap-4 md:grid-cols-[180px_minmax(0,1fr)]">
          {avatarSection}
          {nicknameSection}
        </div>
      )}
    </form>
  );
};

export default CommunityProfileEditor;
