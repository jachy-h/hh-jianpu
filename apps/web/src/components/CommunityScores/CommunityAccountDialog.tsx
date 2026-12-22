import { Button, Input } from '../ui/shadcn';
import React, { useEffect, useRef, useState } from 'react';
import { communityText as copy, isCommunityNicknameErrorMessage } from '../../communityScoresConfig';
import {
  deleteCommunityScore,
  getCommunityAccount,
  getCommunityAccountProfile,
  listMyCommunityScores,
  updateCommunityAvatarUrl,
  updateCommunityNickname,
  updateCommunityScoreTags,
  type CommunityPracticeSharing,
  type MyCommunityScoreSummary,
} from '../../services/communityScores';
import { signOutCommunityAccount } from '../../services/communitySession';
import {
  clearPracticeSharingCache,
  loadCommunityPracticeSharing,
  summarizeLocalPracticeSharing,
  updateCommunityPracticeSharing,
  type LocalPracticeSharingSummary,
} from '../../services/practiceSharing';
import { fetchRandomCommunityAvatar } from '../../services/communityAvatarApi';
import ButtonTip from '../ui/ButtonTip';
import Modal from '../ui/Modal';
import Tooltip from '../ui/Tooltip';
import { communityAvatarText as avatarCopy } from '../../communityAvatars';
import CommunityAuthForm from './CommunityAuthForm';
import CommunityIdentityCard from './CommunityIdentityCard';
import CommunityMyScoresSection from './CommunityMyScoresSection';
import CommunityPersonalPracticeSection from './CommunityPersonalPracticeSection';
import CommunityPracticeSharingSection from './CommunityPracticeSharingSection';
import PracticeMergeDialog from './PracticeMergeDialog';
import { usePersonalPracticeState } from '../../hooks/usePersonalPracticeState';
import { syncPersonalPracticeNow } from '../../services/practicePersonal';

interface CommunityAccountDialogProps {
  readonly onClose: () => void;
  readonly onNicknameChanged: () => void;
  readonly onScoresChanged?: () => void;
  readonly onPracticeSharingChanged?: () => void;
}

const CommunityAccountDialog: React.FC<CommunityAccountDialogProps> = ({
  onClose, onNicknameChanged, onScoresChanged, onPracticeSharingChanged,
}) => {
  const [account, setAccount] = useState<string | null>();
  const [accountUserId, setAccountUserId] = useState('');
  const [nickname, setNickname] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [loadError, setLoadError] = useState('');
  const [attempt, setAttempt] = useState(0);
  const lock = useRef(false);

  const [avatarUrl, setAvatarUrl] = useState<string | null>(null);
  const [avatarLoading, setAvatarLoading] = useState(false);
  const [avatarLoadError, setAvatarLoadError] = useState('');
  const [avatarError, setAvatarError] = useState('');
  const [avatarMessage, setAvatarMessage] = useState('');
  const [avatarRandomLoading, setAvatarRandomLoading] = useState(false);
  const [avatarAttempt, setAvatarAttempt] = useState(0);
  const [editingIdentity, setEditingIdentity] = useState(false);

  const [myScores, setMyScores] = useState<readonly MyCommunityScoreSummary[]>([]);
  const [myScoresLoading, setMyScoresLoading] = useState(false);
  const [myScoresError, setMyScoresError] = useState('');
  const [myScoresActionError, setMyScoresActionError] = useState('');
  const [myScoresTagsError, setMyScoresTagsError] = useState('');
  const [myScoresStatus, setMyScoresStatus] = useState('');
  const [myScoresAttempt, setMyScoresAttempt] = useState(0);
  const [confirmingId, setConfirmingId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [editingTagsId, setEditingTagsId] = useState<string | null>(null);
  const [savingTagsId, setSavingTagsId] = useState<string | null>(null);

  const [localSummary, setLocalSummary] = useState<LocalPracticeSharingSummary>(
    () => summarizeLocalPracticeSharing(),
  );
  const [sharing, setSharing] = useState<CommunityPracticeSharing | null>(null);
  const [sharingLoading, setSharingLoading] = useState(false);
  const [sharingBusy, setSharingBusy] = useState(false);
  const [sharingError, setSharingError] = useState('');
  const [sharingMessage, setSharingMessage] = useState('');
  const [sharingAttempt, setSharingAttempt] = useState(0);
  const [mergeDialogOpen, setMergeDialogOpen] = useState(false);
  const personalPractice = usePersonalPracticeState();

  const loggedIn = typeof account === 'string' && account.length > 0;
  const nicknameError = editingIdentity && isCommunityNicknameErrorMessage(message) ? message : '';
  const interactionBusy = busy || deletingId !== null || savingTagsId !== null
    || sharingBusy || avatarRandomLoading;

  useEffect(() => {
    let active = true;
    void getCommunityAccount().then(info => {
      if (!active) return;
      setAccount(info?.nickname ?? null);
      setAccountUserId(info?.userId ?? '');
      setNickname(info?.nickname ?? '');
      setLoaded(true);
      setLoadError('');
      if (!info) clearPracticeSharingCache();
    }).catch(() => {
      if (active) setLoadError(copy.profileError);
    });
    return () => { active = false; };
  }, [attempt]);

  useEffect(() => {
    if (!loggedIn || !accountUserId) {
      setAvatarUrl(null);
      setAvatarLoading(false);
      setAvatarLoadError('');
      setAvatarError('');
      setAvatarMessage('');
      return;
    }
    let active = true;
    setAvatarLoading(true);
    setAvatarLoadError('');
    void getCommunityAccountProfile().then(profile => {
      if (!active) return;
      setAvatarUrl(profile.avatar_url);
    }).catch(() => {
      if (active) setAvatarLoadError(avatarCopy.avatarLoadError);
    }).finally(() => {
      if (active) setAvatarLoading(false);
    });
    return () => { active = false; };
  }, [loggedIn, accountUserId, avatarAttempt]);

  useEffect(() => {
    if (!loggedIn) {
      setMyScores([]);
      setMyScoresLoading(false);
      setMyScoresError('');
      setMyScoresActionError('');
      setMyScoresTagsError('');
      setMyScoresStatus('');
      setConfirmingId(null);
      setDeletingId(null);
      setEditingTagsId(null);
      setSavingTagsId(null);
      return;
    }
    let active = true;
    setMyScoresLoading(true);
    setMyScoresError('');
    setMyScoresActionError('');
    void listMyCommunityScores().then(items => {
      if (!active) return;
      setMyScores(items);
    }).catch(() => {
      if (active) setMyScoresError(copy.myScoresError);
    }).finally(() => {
      if (active) setMyScoresLoading(false);
    });
    return () => { active = false; };
  }, [loggedIn, myScoresAttempt]);

  useEffect(() => {
    if (!loggedIn || !accountUserId) return;
    void syncPersonalPracticeNow().catch(() => undefined);
  }, [loggedIn, accountUserId]);

  useEffect(() => {
    if (!loggedIn) {
      setSharing(null);
      setSharingLoading(false);
      setSharingBusy(false);
      setSharingError('');
      setSharingMessage('');
      return;
    }
    let active = true;
    setSharingLoading(true);
    setSharingError('');
    setSharingMessage('');
    setLocalSummary(summarizeLocalPracticeSharing());
    void loadCommunityPracticeSharing().then(value => {
      if (!active) return;
      setSharing(value);
      setLocalSummary(summarizeLocalPracticeSharing());
    }).catch(() => {
      if (active) setSharingError(copy.sharingLoadError);
    }).finally(() => {
      if (active) setSharingLoading(false);
    });
    return () => { active = false; };
  }, [loggedIn, sharingAttempt]);

  const handleAction = async (action: () => Promise<void>) => {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    setMessage('');
    try {
      await action();
    } catch (error) {
      const failure = error instanceof Error ? error.message : '';
      setMessage(isCommunityNicknameErrorMessage(failure) ? failure : copy.profileError);
    } finally {
      lock.current = false;
      setBusy(false);
    }
  };

  const handleSaveNickname = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    void handleAction(async () => {
      const value = await updateCommunityNickname(nickname);
      setAccount(value);
      setNickname(value);
      setEditingIdentity(false);
      setMessage(copy.nicknameSaved);
      onNicknameChanged();
    });
  };

  const handleToggleEditIdentity = () => {
    if (busy) return;
    if (editingIdentity) {
      setNickname(account ?? '');
      if (isCommunityNicknameErrorMessage(message)) setMessage('');
    }
    setEditingIdentity(previous => !previous);
  };

  const handleCancelEditIdentity = () => {
    if (busy) return;
    setNickname(account ?? '');
    if (isCommunityNicknameErrorMessage(message)) setMessage('');
    setEditingIdentity(false);
  };

  const handleNicknameChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    setNickname(event.target.value);
    if (isCommunityNicknameErrorMessage(message)) setMessage('');
  };

  const handleSignOut = () => void handleAction(async () => {
    await signOutCommunityAccount();
    setAccount(null);
    setAccountUserId('');
    setNickname('');
    setMessage('');
    setEditingIdentity(false);
    setAvatarUrl(null);
    setAvatarError('');
    setAvatarMessage('');
    clearPracticeSharingCache();
  });

  const handleRandomAvatar = () => {
    if (avatarRandomLoading || !loggedIn) return;
    const previousUrl = avatarUrl;
    setAvatarRandomLoading(true);
    setAvatarLoadError('');
    setAvatarError('');
    setAvatarMessage('');
    void fetchRandomCommunityAvatar().then(nextUrl =>
      updateCommunityAvatarUrl(nextUrl).then(saved => {
        setAvatarUrl(saved);
        setAvatarMessage(avatarCopy.avatarSaved);
      }),
    ).catch(() => {
      setAvatarUrl(previousUrl);
      setAvatarError(avatarCopy.randomAvatarError);
    }).finally(() => {
      setAvatarRandomLoading(false);
    });
  };

  const handleRequestDelete = (id: string) => {
    if (deletingId !== null || savingTagsId !== null || editingTagsId !== null) return;
    setConfirmingId(id);
    setMyScoresStatus('');
    setMyScoresActionError('');
    setMyScoresTagsError('');
  };

  const handleRequestEditTags = (item: MyCommunityScoreSummary) => {
    if (deletingId !== null || savingTagsId !== null || confirmingId !== null) return;
    setEditingTagsId(item.id);
    setMyScoresTagsError('');
    setMyScoresStatus('');
    setMyScoresActionError('');
  };

  const handleCancelEditTags = () => {
    if (savingTagsId !== null) return;
    setEditingTagsId(null);
    setMyScoresTagsError('');
  };

  const handleSaveTags = (item: MyCommunityScoreSummary, tags: readonly string[]) => {
    if (savingTagsId !== null) return;
    setSavingTagsId(item.id);
    setMyScoresTagsError('');
    setMyScoresStatus('');
    setMyScoresActionError('');
    void updateCommunityScoreTags(item.id, tags).then(saved => {
      if (saved === null) {
        setEditingTagsId(null);
        setMyScoresStatus(copy.scoreMissing);
        setMyScoresAttempt(previous => previous + 1);
        onScoresChanged?.();
        return;
      }
      setMyScores(previous => previous.map(row => row.id === item.id ? { ...row, tags: saved } : row));
      setEditingTagsId(null);
      setMyScoresStatus(copy.scoreTagsSaved);
      onScoresChanged?.();
    }).catch(() => {
      setMyScoresTagsError(copy.scoreTagsUpdateError);
    }).finally(() => {
      setSavingTagsId(null);
    });
  };

  const handleConfirmDelete = (id: string) => {
    if (deletingId !== null) return;
    setDeletingId(id);
    setMyScoresStatus('');
    setMyScoresActionError('');
    void deleteCommunityScore(id).then(deleted => {
      if (deleted) {
        setMyScores(previous => previous.filter(item => item.id !== id));
        setConfirmingId(null);
        setMyScoresStatus(copy.scoreDeleted);
      } else {
        setMyScoresStatus(copy.scoreMissing);
        setConfirmingId(null);
        setMyScoresAttempt(previous => previous + 1);
      }
      onScoresChanged?.();
    }).catch(() => {
      setMyScoresActionError(copy.deleteScoreError);
    }).finally(() => {
      setDeletingId(null);
    });
  };

  const handleToggleSharing = (enabled: boolean) => {
    if (sharingBusy || !sharing) return;
    const previous = sharing;
    setSharingBusy(true);
    setSharingError('');
    setSharingMessage('');
    setSharing({ ...sharing, enabled });
    setLocalSummary(summarizeLocalPracticeSharing());
    void updateCommunityPracticeSharing(enabled).then(result => {
      setSharing(result);
      setLocalSummary(summarizeLocalPracticeSharing());
      setSharingMessage(result.enabled ? copy.sharingEnabledMessage : copy.sharingDisabledMessage);
      onPracticeSharingChanged?.();
    }).catch(() => {
      setSharing(previous);
      setSharingError(copy.sharingError);
    }).finally(() => {
      setSharingBusy(false);
    });
  };

  return (
    <Modal open onClose={() => { if (!interactionBusy) onClose(); }} labelledBy="community-account-title" className="max-w-md md:max-w-3xl">
      <div className="space-y-4 overflow-y-auto p-5" aria-busy={interactionBusy}>
        <div className="flex items-start justify-between gap-3">
          <h2 id="community-account-title" className="text-lg font-semibold">{copy.communityAccount}</h2>
          <Tooltip content={copy.close} placement="bottom" disabled={interactionBusy}>
            <Button variant="unstyled" size={null} type="button" aria-label={copy.close} disabled={interactionBusy}
              className="-mr-1 -mt-1 shrink-0 rounded-md p-1.5 text-secondary transition-colors enabled:hover:bg-selection enabled:hover:text-ink disabled:opacity-50"
              onClick={onClose}>
              <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" aria-hidden="true">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
              </svg>
            </Button>
          </Tooltip>
        </div>
        {!loaded && !loadError && <p role="status" className="text-sm">{copy.loadingAccount}</p>}
        {!loaded && loadError && (
          <div className="flex flex-wrap items-center gap-2">
            <p role="alert" className="text-sm text-error">{loadError}</p>
            <ButtonTip tipContent={copy.retry} onClick={() => {
              setLoadError('');
              setAttempt(previous => previous + 1);
            }}>{copy.retry}</ButtonTip>
          </div>
        )}
        {loaded && (account ? (
          <div className="grid gap-4 md:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)] md:items-start">
            <div className="space-y-4 md:col-start-1 md:row-start-1">
              <CommunityIdentityCard
                nickname={account}
                avatarUrl={avatarUrl}
                profileLoading={avatarLoading}
                profileError={avatarLoadError}
                saveError={avatarError}
                randomLoading={avatarRandomLoading}
                message={avatarMessage}
                editing={editingIdentity}
                editDisabled={busy || avatarRandomLoading}
                onToggleEdit={handleToggleEditIdentity}
                onRandomAvatar={handleRandomAvatar}
                onRetryProfile={() => {
                  setAvatarLoadError('');
                  setAvatarError('');
                  setAvatarMessage('');
                  setAvatarAttempt(previous => previous + 1);
                }}
              />
              {editingIdentity && (
                <form className="space-y-3" noValidate onSubmit={handleSaveNickname}>
                  <label className="block space-y-1 text-sm">
                    <span>{copy.editNickname}</span>
                    <Input autoComplete="nickname" disabled={busy} value={nickname}
                      aria-invalid={nicknameError ? true : undefined}
                      aria-describedby={nicknameError ? 'community-nickname-error' : 'community-nickname-rule'}
                      className="w-full rounded-lg border border-control-border bg-score-paper px-3 py-2"
                      onChange={handleNicknameChange} />
                    {nicknameError ? (
                      <span id="community-nickname-error" role="alert" className="block text-xs text-error">
                        {nicknameError}
                      </span>
                    ) : (
                      <span id="community-nickname-rule" className="block text-xs text-secondary">
                        {copy.nicknameRule}
                      </span>
                    )}
                  </label>
                  <div className="flex flex-wrap gap-2">
                    <ButtonTip type="submit" variant="primary" tipContent={copy.saveNickname} disabled={busy || nickname.trim() === account}>
                      {copy.saveNickname}
                    </ButtonTip>
                    <ButtonTip type="button" tipContent={copy.cancel} disabled={busy} onClick={handleCancelEditIdentity}>
                      {copy.cancel}
                    </ButtonTip>
                  </div>
                </form>
              )}
              <div className="flex flex-wrap gap-2">
                <ButtonTip type="button" tipContent={copy.switchAccount} disabled={busy} onClick={handleSignOut}>
                  {copy.switchAccount}
                </ButtonTip>
              </div>
              {message && !nicknameError && <p role={message === copy.nicknameSaved ? 'status' : 'alert'} className="text-sm">{message}</p>}
            </div>
            <div className="space-y-4 md:col-start-2 md:row-start-1 md:row-span-2 md:border-l md:border-divider md:pl-4">
              <CommunityMyScoresSection
                className="md:border-t-0 md:pt-0"
                items={myScores}
                loading={myScoresLoading}
                error={myScoresError}
                actionError={myScoresActionError}
                statusMessage={myScoresStatus}
                confirmingId={confirmingId}
                deletingId={deletingId}
                editingId={editingTagsId}
                savingTagsId={savingTagsId}
                tagsError={myScoresTagsError}
                onRequestDelete={handleRequestDelete}
                onCancelDelete={() => { if (deletingId === null) setConfirmingId(null); }}
                onConfirmDelete={handleConfirmDelete}
                onRequestEditTags={handleRequestEditTags}
                onCancelEditTags={handleCancelEditTags}
                onSaveTags={handleSaveTags}
                onRetry={() => {
                  setMyScoresStatus('');
                  setMyScoresError('');
                  setMyScoresActionError('');
                  setMyScoresTagsError('');
                  setEditingTagsId(null);
                  setMyScoresAttempt(previous => previous + 1);
                }}
              />
            </div>
            <div className="space-y-4 md:col-start-1 md:row-start-2">
              <CommunityPersonalPracticeSection
                state={personalPractice}
                onRetry={() => { void syncPersonalPracticeNow().catch(() => undefined); }}
                onOpenMerge={() => setMergeDialogOpen(true)}
              />
              <CommunityPracticeSharingSection
                sharing={sharing}
                localSummary={localSummary}
                loading={sharingLoading}
                busy={sharingBusy}
                error={sharingError}
                message={sharingMessage}
                onToggle={handleToggleSharing}
                onRetry={() => {
                  setSharingError('');
                  setSharingMessage('');
                  setSharingAttempt(previous => previous + 1);
                }}
              />
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            <section aria-labelledby="community-login-title" className="space-y-2">
              <h3 id="community-login-title" className="text-sm font-semibold">{copy.communityAccount}</h3>
              <p className="text-xs leading-5 text-secondary">{copy.signIn}</p>
              <CommunityAuthForm onBusyChange={setBusy} onAuthenticated={value => {
                setAccount(value);
                setNickname(value);
                setMessage('');
                setAttempt(previous => previous + 1);
              }} />
            </section>
          </div>
        ))}
      </div>
      {mergeDialogOpen && loggedIn && personalPractice.mergePreview && personalPractice.accountId === accountUserId && (
        <PracticeMergeDialog
          accountId={accountUserId}
          preview={personalPractice.mergePreview}
          nickname={account}
          onSharingChanged={() => setSharingAttempt(previous => previous + 1)}
          onClose={() => setMergeDialogOpen(false)}
        />
      )}
    </Modal>
  );
};

export default CommunityAccountDialog;
