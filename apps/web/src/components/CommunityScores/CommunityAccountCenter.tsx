import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import LoadingState from '../ui/LoadingState';
import { Button } from '../ui/shadcn';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '../ui/Tabs';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  communityText as copy,
  formatCommunityScoreCount,
  isCommunityNicknameErrorMessage,
  isCommunitySyntheticEmail,
} from '../../communityScoresConfig';
import {
  communityConfigured,
  getCommunityAccount,
  getCommunityAccountProfile,
  listMyCommunityScores,
  updateCommunityAvatarUrl,
  updateCommunityNickname,
  type CommunityPracticeSharing,
  type MyCommunityScoreSummary,
} from '../../services/communityScores';
import { signOutCommunityAccount } from '../../services/communitySession';
import {
  clearPracticeSharingCache,
  loadCommunityPracticeSharing,
  summarizeLocalPracticeSharing,
  type LocalPracticeSharingSummary,
} from '../../services/practiceSharing';
import { fetchRandomCommunityAvatar } from '../../services/communityAvatarApi';
import { communityAvatarText as avatarCopy } from '../../communityAvatars';
import CommunityIdentityCard from './CommunityIdentityCard';
import CommunityProfileEditor from './CommunityProfileEditor';
import CommunityEmailDialog from './CommunityEmailDialog';
import CommunityMyScoresSummary from './CommunityMyScoresSummary';
import CommunityPracticeSyncStatus from './CommunityPracticeSyncStatus';
import CommunityPracticeSharingSection from './CommunityPracticeSharingSection';
import PracticeMergeDialog from './PracticeMergeDialog';
import CommunityLoginPanel from './CommunityLoginPanel';
import { usePersonalPracticeState } from '../../hooks/usePersonalPracticeState';
import { syncPersonalPracticeNow } from '../../services/practicePersonal';
import { buildPracticeHeatmap } from '../../services/practiceLog';
import { buildPersonalGrowthFeedback } from '../../services/practiceGrowth';
import { useStore } from '../../store/useStore';
import PracticeHeatmap from '../MyScores/PracticeHeatmap';
import LocalStorageLocationCard from '../MyScores/LocalStorageLocationCard';
import {
  notifyCommunityAccountChanged,
  notifyCommunityPracticeChanged,
  notifyCommunityScoresChanged,
  subscribeCommunityAccountChanged,
} from '../../services/communityEvents';

type AccountTab = 'scores' | 'practice';

const PROFILE_EDIT_TRANSITION = {
  duration: 0.18,
  ease: [0.2, 0.7, 0.2, 1] as [number, number, number, number],
};

const AccountLogoutIcon: React.FC = () => (
  <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
    <path strokeLinecap="round" strokeLinejoin="round" d="M10 5H6a2 2 0 0 0-2 2v10a2 2 0 0 0 2 2h4" />
    <path strokeLinecap="round" strokeLinejoin="round" d="m15 8 4 4-4 4M19 12H9" />
  </svg>
);

interface AccountCenterLayoutProps {
  readonly busy?: boolean;
  readonly main: React.ReactNode;
  readonly aside: React.ReactNode;
}

const AccountCenterLayout: React.FC<AccountCenterLayoutProps> = ({ busy, main, aside }) => (
  <div
    className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_18rem] lg:items-start"
    aria-busy={busy}
  >
    <div className="min-w-0 space-y-5">{main}</div>
    <aside className="space-y-5">{aside}</aside>
  </div>
);

const CommunityAccountCenter: React.FC = () => {
  const [activeTab, setActiveTab] = useState<AccountTab>('practice');
  const [confirmingSignOut, setConfirmingSignOut] = useState(false);
  const reduceMotion = useReducedMotion();
  const editButtonRef = useRef<HTMLButtonElement>(null);
  const wasEditingIdentity = useRef(false);
  const [account, setAccount] = useState<string | null>();
  const [accountUserId, setAccountUserId] = useState('');
  const [loginEmail, setLoginEmail] = useState('');
  const [emailDialogOpen, setEmailDialogOpen] = useState(false);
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
  const [myScoresAttempt, setMyScoresAttempt] = useState(0);

  const [localSummary, setLocalSummary] = useState<LocalPracticeSharingSummary>(
    () => summarizeLocalPracticeSharing(),
  );
  const [sharing, setSharing] = useState<CommunityPracticeSharing | null>(null);
  const [sharingLoading, setSharingLoading] = useState(false);
  const [sharingError, setSharingError] = useState('');
  const [sharingAttempt, setSharingAttempt] = useState(0);
  const [mergeDialogOpen, setMergeDialogOpen] = useState(false);
  const personalPractice = usePersonalPracticeState();
  const localScores = useStore(state => state.myScores);
  const practiceHeatmap = useMemo(
    () => buildPracticeHeatmap(personalPractice.log, new Date(), personalPractice.durationLog),
    [personalPractice.log, personalPractice.durationLog],
  );
  const personalGrowth = useMemo(
    () => buildPersonalGrowthFeedback(personalPractice.log),
    [personalPractice.log],
  );
  const practiceOfflineHint = personalPractice.status === 'loading'
    || Boolean(personalPractice.error)
    || (typeof navigator !== 'undefined' && navigator.onLine === false);
  const centerScoreCount = useMemo(() => {
    const linkedCommunityIds = new Set(
      localScores
        .map(score => score.community?.scoreId)
        .filter((id): id is string => Boolean(id)),
    );
    const remoteOnly = myScores.filter(item => !linkedCommunityIds.has(item.id)).length;
    return localScores.length + remoteOnly;
  }, [localScores, myScores]);

  const loggedIn = typeof account === 'string' && account.length > 0;
  const nicknameError = editingIdentity && isCommunityNicknameErrorMessage(message) ? message : '';
  const successMessage = message === copy.nicknameSaved || message === copy.emailUpdateSuccess;
  const emailUnbound = isCommunitySyntheticEmail(loginEmail);
  const interactionBusy = busy || avatarRandomLoading;

  useEffect(() => {
    if (!communityConfigured) {
      setLoaded(true);
      return;
    }
    let active = true;
    void getCommunityAccount().then(info => {
      if (!active) return;
      setAccount(info?.nickname ?? null);
      setAccountUserId(info?.userId ?? '');
      setLoginEmail(info?.email ?? '');
      setNickname(info?.nickname ?? '');
      setLoaded(true);
      setLoadError('');
      if (!info) clearPracticeSharingCache();
    }).catch(() => {
      if (active) setLoadError(copy.profileError);
    });
    return () => { active = false; };
  }, [attempt]);

  useEffect(
    () => subscribeCommunityAccountChanged(() => setAttempt(previous => previous + 1)),
    [],
  );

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
      return;
    }
    let active = true;
    setMyScoresLoading(true);
    setMyScoresError('');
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
      setSharingError('');
      return;
    }
    let active = true;
    setSharingLoading(true);
    setSharingError('');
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

  useEffect(() => {
    if (wasEditingIdentity.current && !editingIdentity) {
      window.requestAnimationFrame(() => editButtonRef.current?.focus({ preventScroll: true }));
    }
    wasEditingIdentity.current = editingIdentity;
  }, [editingIdentity]);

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
      notifyCommunityAccountChanged();
      notifyCommunityScoresChanged();
    });
  };

  const resetProfileEditState = () => {
    setNickname(account ?? '');
    if (isCommunityNicknameErrorMessage(message)) setMessage('');
    setAvatarError('');
    setAvatarMessage('');
  };

  const handleOpenEditIdentity = () => {
    if (busy) return;
    resetProfileEditState();
    setEditingIdentity(true);
  };

  const handleCancelEditIdentity = () => {
    if (busy) return;
    resetProfileEditState();
    setEditingIdentity(false);
  };

  const handleNicknameChange = (value: string) => {
    setNickname(value);
    if (isCommunityNicknameErrorMessage(message)) setMessage('');
  };

  const handleSignOut = () => void handleAction(async () => {
    await signOutCommunityAccount();
    setAccount(null);
    setAccountUserId('');
    setLoginEmail('');
    setEmailDialogOpen(false);
    setNickname('');
    setMessage('');
    setEditingIdentity(false);
    setConfirmingSignOut(false);
    setActiveTab('practice');
    setAvatarUrl(null);
    setAvatarError('');
    setAvatarMessage('');
    clearPracticeSharingCache();
    notifyCommunityAccountChanged();
    notifyCommunityPracticeChanged();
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
        notifyCommunityAccountChanged();
      }),
    ).catch(() => {
      setAvatarUrl(previousUrl);
      setAvatarError(avatarCopy.randomAvatarError);
    }).finally(() => {
      setAvatarRandomLoading(false);
    });
  };

  const mergeDialog = (
    <AnimatePresence>
      {mergeDialogOpen && loggedIn && personalPractice.mergePreview && personalPractice.accountId === accountUserId && (
        <PracticeMergeDialog
          accountId={accountUserId}
          preview={personalPractice.mergePreview}
          nickname={account}
          onSharingChanged={() => {
            setSharingAttempt(previous => previous + 1);
            notifyCommunityPracticeChanged();
          }}
          onClose={() => setMergeDialogOpen(false)}
        />
      )}
    </AnimatePresence>
  );

  if (!communityConfigured) {
    return (
      <AccountCenterLayout
        main={(
          <section className="rounded-lg border border-divider bg-paper p-4 shadow-[var(--ui-shadow-panel)]">
            <p role="status" className="text-sm text-secondary">{copy.unavailable}</p>
          </section>
        )}
        aside={<LocalStorageLocationCard />}
      />
    );
  }

  if (!loaded) {
    return (
      <AccountCenterLayout
        busy={!loadError}
        main={(
          <section className="rounded-lg border border-divider bg-paper p-4 shadow-[var(--ui-shadow-panel)]">
            {loadError ? (
              <div className="flex flex-wrap items-center justify-between gap-3">
                <p role="alert" className="text-sm text-error">{loadError}</p>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    setLoadError('');
                    setAttempt(previous => previous + 1);
                  }}
                >
                  {copy.retry}
                </Button>
              </div>
            ) : (
              <LoadingState compact label={copy.loadingAccount} />
            )}
          </section>
        )}
        aside={<LocalStorageLocationCard />}
      />
    );
  }

  if (!account) {
    return (
      <AccountCenterLayout
        main={(
          <CommunityLoginPanel
            onBusyChange={setBusy}
            onAuthenticated={value => {
              setAccount(value);
              setNickname(value);
              setMessage('');
              setActiveTab('practice');
              setConfirmingSignOut(false);
              setEditingIdentity(false);
              notifyCommunityPracticeChanged();
              setAttempt(previous => previous + 1);
            }}
          />
        )}
        aside={<LocalStorageLocationCard />}
      />
    );
  }

  return (
    <>
      <AccountCenterLayout
        busy={interactionBusy}
        main={(
          <>
            <Tabs
              value={activeTab}
              onValueChange={value => setActiveTab(value as AccountTab)}
              className="space-y-4"
            >
              <TabsList aria-label={copy.accountTabsLabel} className="grid w-full max-w-xs grid-cols-2">
                <TabsTrigger value="practice" className="w-full">
                  {copy.accountTabPractice}
                </TabsTrigger>
                <TabsTrigger
                  value="scores"
                  className="w-full"
                  aria-label={`${copy.accountTabScores}，${formatCommunityScoreCount(centerScoreCount)}`}
                >
                  {copy.accountTabScores}
                  <span
                    aria-hidden="true"
                    className="rounded-full bg-canvas px-1.5 py-0.5 text-xs font-normal tabular-nums text-secondary"
                  >
                    {centerScoreCount}
                  </span>
                </TabsTrigger>
              </TabsList>
              <TabsContent value="practice" className="hh-panel-enter space-y-5 focus-visible:outline-none">
                <PracticeHeatmap
                  data={practiceHeatmap}
                  growth={personalGrowth}
                  downloadLog={personalPractice.log}
                  syncStatus={personalPractice.status}
                  syncing={personalPractice.syncing}
                  error={personalPractice.error}
                  isAccountView
                  offlineHint={practiceOfflineHint}
                  onRetry={() => { void syncPersonalPracticeNow().catch(() => undefined); }}
                  headerAction={(
                    <CommunityPracticeSyncStatus
                      state={personalPractice}
                      onRetry={() => { void syncPersonalPracticeNow().catch(() => undefined); }}
                      onOpenMerge={() => setMergeDialogOpen(true)}
                    />
                  )}
                />
                <CommunityPracticeSharingSection
                  sharing={sharing}
                  localSummary={localSummary}
                  loading={sharingLoading}
                  error={sharingError}
                  onRetry={() => {
                    setSharingError('');
                    setSharingAttempt(previous => previous + 1);
                  }}
                />
              </TabsContent>
              <TabsContent value="scores" className="hh-panel-enter focus-visible:outline-none">
                <CommunityMyScoresSummary
                  items={myScores}
                  localScores={localScores}
                  loading={myScoresLoading}
                  error={myScoresError}
                  onRetry={() => {
                    setMyScoresError('');
                    setMyScoresAttempt(previous => previous + 1);
                  }}
                />
              </TabsContent>
            </Tabs>
          </>
        )}
        aside={(
          <>
            <section className="rounded-lg border border-divider bg-paper p-4 shadow-[var(--ui-shadow-panel)]">
              <CommunityIdentityCard
                nickname={account}
                avatarUrl={avatarUrl}
                profileLoading={avatarLoading}
                profileError={avatarLoadError}
                editing={editingIdentity}
                editDisabled={busy || avatarRandomLoading}
                editButtonRef={editButtonRef}
                onToggleEdit={handleOpenEditIdentity}
                onRetryProfile={() => {
                  setAvatarLoadError('');
                  setAvatarError('');
                  setAvatarMessage('');
                  setAvatarAttempt(previous => previous + 1);
                }}
              />
              {message && !nicknameError && (
                <p
                  role={successMessage ? 'status' : 'alert'}
                  className={`mt-3 rounded-md border px-3 py-2 text-sm ${
                    successMessage
                      ? 'border-divider bg-canvas text-secondary'
                      : 'border-error/30 bg-error-soft text-error'
                  }`}
                >
                  {message}
                </p>
              )}
              <AnimatePresence initial={false}>
                {editingIdentity && (
                  <motion.div
                    key="profile-editor"
                    initial={{ height: 0, opacity: 0 }}
                    animate={{ height: 'auto', opacity: 1 }}
                    exit={{ height: 0, opacity: 0 }}
                    transition={reduceMotion ? { duration: 0 } : PROFILE_EDIT_TRANSITION}
                    className="overflow-hidden"
                  >
                    <CommunityProfileEditor
                      compact
                      nickname={nickname}
                      accountNickname={account}
                      busy={busy}
                      nicknameError={nicknameError}
                      randomLoading={avatarRandomLoading}
                      randomError={avatarError}
                      randomMessage={avatarMessage}
                      onNicknameChange={handleNicknameChange}
                      onRandomAvatar={handleRandomAvatar}
                      onCancel={handleCancelEditIdentity}
                      onSubmit={handleSaveNickname}
                    />
                  </motion.div>
                )}
              </AnimatePresence>
            </section>
            <LocalStorageLocationCard />
            <section
              aria-label={copy.loginEmailSection}
              className="rounded-lg border border-divider bg-paper p-4 shadow-[var(--ui-shadow-panel)]"
            >
              <div className="flex items-center justify-between gap-3">
                <p className="text-sm font-medium text-ink">{copy.loginEmailSection}</p>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="-mr-1 shrink-0 text-secondary"
                  disabled={busy}
                  onClick={() => {
                    setMessage('');
                    setEmailDialogOpen(true);
                  }}
                >
                  {emailUnbound ? copy.bindEmail : copy.changeEmail}
                </Button>
              </div>
              <p className="mt-1 break-all text-sm text-ink">
                {emailUnbound ? copy.loginEmailUnbound : loginEmail}
              </p>
              <p className="mt-1 text-xs leading-5 text-secondary">
                {emailUnbound ? copy.loginEmailUnboundHint : copy.loginEmailBoundHint}
              </p>
            </section>
            <section
              aria-label={copy.switchAccount}
              className="rounded-lg border border-divider bg-paper p-4 shadow-[var(--ui-shadow-panel)]"
            >
              {confirmingSignOut ? (
                <div className="space-y-3">
                  <div className="min-w-0 space-y-0.5">
                    <p className="text-sm font-medium text-ink">{copy.accountSignOutConfirmTitle}</p>
                    <p className="text-xs leading-5 text-secondary">{copy.accountSignOutConfirmNotice}</p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={busy}
                      onClick={() => setConfirmingSignOut(false)}
                    >
                      {copy.cancel}
                    </Button>
                    <Button
                      type="button"
                      variant="destructive"
                      size="sm"
                      disabled={busy}
                      aria-busy={busy}
                      onClick={handleSignOut}
                    >
                      {busy ? copy.accountSigningOut : copy.accountSignOutConfirm}
                    </Button>
                  </div>
                </div>
              ) : (
                <>
                  <div className="flex items-center justify-between gap-3">
                    <p className="text-sm font-medium text-ink">{copy.accountSignOutSectionTitle}</p>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      className="-mr-1 shrink-0 text-secondary enabled:hover:bg-error-soft enabled:hover:text-error"
                      disabled={busy}
                      onClick={() => setConfirmingSignOut(true)}
                    >
                      <AccountLogoutIcon />
                      {copy.switchAccount}
                    </Button>
                  </div>
                  <p className="mt-1 text-xs leading-5 text-secondary">{copy.accountSignOutSectionNotice}</p>
                </>
              )}
            </section>
          </>
        )}
      />
      {mergeDialog}
      {emailDialogOpen && (
        <CommunityEmailDialog
          unbound={emailUnbound}
          onClose={() => setEmailDialogOpen(false)}
          onUpdated={email => {
            setLoginEmail(email);
            setEmailDialogOpen(false);
            setMessage(copy.emailUpdateSuccess);
            notifyCommunityAccountChanged();
          }}
        />
      )}
    </>
  );
};

export default CommunityAccountCenter;
