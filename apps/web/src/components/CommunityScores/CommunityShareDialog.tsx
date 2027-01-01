import LoadingState from '../ui/LoadingState';
import { Button } from '../ui/shadcn';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import ButtonTip from '../ui/ButtonTip';
import Modal from '../ui/Modal';
import TagInput from '../ui/TagInput';
import Tooltip from '../ui/Tooltip';
import CommunityAuthForm from './CommunityAuthForm';
import CommunityTagList from './CommunityTagList';
import {
  COMMUNITY_TAG_LENGTH_LIMIT, COMMUNITY_TAG_LIMIT, COMMUNITY_TAG_SUGGESTIONS,
  communityText as copy, formatAddTagLabel, formatRemoveTagLabel,
} from '../../communityScoresConfig';
import {
  communityConfigured, getCommunityNickname, getCommunityScore,
  prepareCommunityScore, publishCommunityScore, updateCommunityScore,
  type CommunityScore, type PublishRequest, type PublishResult, type UpdateCommunityScoreRequest,
} from '../../services/communityScores';
import { hasLocalCommunityChanges } from '../../services/communityScoreLink';
import { ownerLinkFromCommunityResult } from '../../services/communityScoreSync';
import { setScoreCommunityLink, updateMyScore } from '../../services/myScores';
import { useCommunityTagSearch } from '../../hooks/useCommunityTagSearch';
import { communityScorePath } from '../../services/scoreRoutes';
import type { MyScore } from '../../services/myScores';
import { beginProductTask, finishProductTask } from '../../services/productAnalytics';

interface CommunityShareDialogProps {
  readonly score: MyScore;
  readonly onClose: () => void;
  readonly onPracticeCard: () => void;
  readonly onViewCommunity: () => void;
  /** 兼容社区接力流程的发布后操作入口。 */
  readonly onReturnToEdit?: () => void;
  readonly onOpenPublished?: (shortId: string) => void;
}

type Duplicate = Extract<PublishResult, { status: 'duplicate' }>;
type ShareTab = 'community' | 'card';
type Step = 'community' | 'auth' | 'confirm' | 'duplicate' | 'conflict' | 'done';

const stepLabels: Readonly<Record<Step, string>> = {
  community: copy.shareStepCommunity,
  auth: copy.shareStepAuth,
  confirm: copy.shareStepConfirm,
  duplicate: copy.shareStepDuplicate,
  conflict: copy.shareStepConflict,
  done: copy.shareStepDone,
};

const CloseIcon: React.FC = () => (
  <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" aria-hidden="true">
    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
  </svg>
);

function sameTags(left: readonly string[], right: readonly string[]): boolean {
  return left.length === right.length && left.every((tag, index) => tag === right[index]);
}

const CommunityShareDialog: React.FC<CommunityShareDialogProps> = ({ score, onClose, onPracticeCard, onViewCommunity }) => {
  const [activeTab, setActiveTab] = useState<ShareTab>('community');
  const [step, setStep] = useState<Step>('community');
  const [nickname, setNickname] = useState('');
  const [authBusy, setAuthBusy] = useState(false);
  const [tags, setTags] = useState<string[]>([]);
  const [tagsInvalid, setTagsInvalid] = useState(false);
  const [duplicate, setDuplicate] = useState<Duplicate>();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [ownerRemote, setOwnerRemote] = useState<CommunityScore | null>(null);
  const [updateConflict, setUpdateConflict] = useState<{ readonly version: number; readonly shortId?: string } | null>(null);
  const [conflictRemote, setConflictRemote] = useState<CommunityScore | null>(null);
  const [doneMessage, setDoneMessage] = useState<string>(copy.published);
  const [doneShortId, setDoneShortId] = useState<string>();
  /** 社区账号检查期间仍可直接切到练习卡；只有发布等处理中才阻止离开。 */
  const practiceCardBlocked = busy && step !== 'community' && step !== 'auth';
  const locked = useRef(false);
  const contentRef = useRef<HTMLDivElement>(null);
  const startedRef = useRef(false);
  const lastRequest = useRef<PublishRequest>();
  const lastUpdateRequest = useRef<UpdateCommunityScoreRequest>();
  const original = useMemo(
    () => prepareCommunityScore(score.source, score.title),
    [score.source, score.title],
  );
  const ownerLink = score.community?.role === 'owner' ? score.community : null;
  const forkLink = score.community?.role === 'fork' ? score.community : null;
  const localChanged = hasLocalCommunityChanges(score);
  const communityBlocked = !communityConfigured
    ? copy.unavailable
    : 'error' in original ? original.error : '';
  const showTagInput = step === 'confirm';
  const tagSearch = useCommunityTagSearch(showTagInput);
  const isOwnerUpdate = Boolean(ownerLink && ownerRemote && ownerRemote.version === ownerLink.version && localChanged);

  const handleAction = useCallback(async (action: () => Promise<void>, failure: string) => {
    if (locked.current) return;
    locked.current = true;
    setBusy(true);
    setMessage('');
    try {
      await action();
    } catch {
      setMessage(failure);
    } finally {
      locked.current = false;
      setBusy(false);
    }
  }, []);

  const handleRequestClose = useCallback(() => {
    if (!busy && !authBusy) onClose();
  }, [authBusy, busy, onClose]);

  const bindOwnerLink = useCallback((
    result: Parameters<typeof ownerLinkFromCommunityResult>[0],
    source: string = score.source,
  ): boolean => {
    const link = ownerLinkFromCommunityResult(result, source);
    if (!link) return false;
    try {
      return Boolean(setScoreCommunityLink(score.id, link));
    } catch {
      return false;
    }
  }, [score.id, score.source]);

  const prepareOwnerStep = useCallback(async () => {
    if (!ownerLink) {
      setTags(forkLink?.syncedTags ? [...forkLink.syncedTags] : []);
      setStep('confirm');
      return;
    }
    const remote = await getCommunityScore(ownerLink.scoreId);
    setOwnerRemote(remote);
    if (!remote) {
      // 原社区曲谱已撤下：允许重新发布为一首新的社区曲谱。
      setTags([]);
      setStep('confirm');
      return;
    }
    if (!localChanged && remote.version === ownerLink.version
        && remote.source_hash === ownerLink.sourceHash) {
      setDoneMessage(copy.shareAlreadyPublished(remote.version));
      setDoneShortId(remote.short_id);
      setStep('done');
      return;
    }
    if (remote.version > ownerLink.version
        || (!localChanged && remote.source_hash !== ownerLink.sourceHash)) {
      setUpdateConflict({ version: remote.version, shortId: remote.short_id });
      setConflictRemote(remote);
      setStep('conflict');
      return;
    }
    setTags([...(remote.tags ?? ownerLink.syncedTags ?? [])]);
    setStep('confirm');
  }, [forkLink?.syncedTags, localChanged, ownerLink]);

  const handleChooseCommunity = useCallback(() => {
    if (communityBlocked) {
      setMessage(communityBlocked);
      return;
    }
    void handleAction(async () => {
      const account = await getCommunityNickname();
      setNickname(account ?? '');
      if (!account) {
        setStep('auth');
        return;
      }
      await prepareOwnerStep();
    }, copy.profileError);
  }, [communityBlocked, handleAction, prepareOwnerStep]);

  // 打开弹窗后默认进入「分享到社区」页签并检查社区账号，无需再点一次入口按钮。
  useEffect(() => {
    if (activeTab !== 'community' || startedRef.current) return;
    startedRef.current = true;
    if (!communityBlocked) handleChooseCommunity();
  }, [activeTab, communityBlocked, handleChooseCommunity]);

  useEffect(() => {
    const container = contentRef.current;
    if (!container) return;
    const preferred = container.querySelector<HTMLElement>('[data-modal-autofocus]');
    const fallback = container.querySelector<HTMLElement>('button:not([disabled]), a[href], input:not([disabled])');
    (preferred ?? fallback)?.focus({ preventScroll: true });
  }, [activeTab, step]);

  const handleTabChange = (next: ShareTab) => {
    if (busy || authBusy || next === activeTab) return;
    setMessage('');
    setActiveTab(next);
  };

  // 点击「分享/打印-练习卡」直接进入生成，不再展示中间的二次确认面板。
  const handlePracticeCard = useCallback(() => {
    if (practiceCardBlocked) return;
    setMessage('');
    onPracticeCard();
  }, [onPracticeCard, practiceCardBlocked]);

  const handlePublish = () => {
    if (tagsInvalid) {
      setMessage(copy.invalidTags);
      return;
    }
    const candidate = prepareCommunityScore(score.source, score.title);
    if ('error' in candidate) {
      setMessage(candidate.error);
      return;
    }
    const parsedTags = tags;
    const parent = forkLink ? { scoreId: forkLink.scoreId, version: forkLink.version } : undefined;
    const previous = lastRequest.current;
    const sameRequest = previous !== undefined
      && previous.title === candidate.title && previous.source === candidate.source
      && previous.parent?.scoreId === parent?.scoreId
      && previous.parent?.version === parent?.version
      && sameTags(previous.tags, parsedTags);
    const request: PublishRequest = previous !== undefined && sameRequest ? previous : {
      ...candidate, tags: parsedTags, submissionId: crypto.randomUUID(),
      ...(parent ? { parent } : {}),
    };
    lastRequest.current = request;

    const attempt = beginProductTask('share', 'link');
    void handleAction(async () => {
      try {
        const result = await publishCommunityScore(request);
        lastRequest.current = undefined;
        if (result.status === 'published') {
          finishProductTask(attempt, 'success');
          const bound = bindOwnerLink(result);
          setDoneMessage(bound ? copy.published : copy.shareBindError);
          setDoneShortId(result.short_id);
          setStep('done');
        } else {
          finishProductTask(attempt, 'cancel');
          if (result.status === 'duplicate') {
            setDuplicate(result);
            setStep('duplicate');
          } else if (result.status === 'missing') {
            setStep('confirm');
            setMessage(copy.missing);
          }
        }
      } catch (error) {
        finishProductTask(attempt, 'failure', { reason: 'generation' });
        throw error;
      }
    }, copy.publishError);
  };

  const handleAdoptOwned = () => {
    if (!duplicate || !duplicate.owned) return;
    const bound = bindOwnerLink(duplicate);
    if (!bound) {
      setMessage(copy.shareBindError);
      return;
    }
    setDoneMessage(copy.shareAdoptOwnedNotice);
    setDoneShortId(duplicate.short_id);
    setStep('done');
  };

  const handleUpdate = (expectedVersion: number) => {
    if (!ownerLink) return;
    if (tagsInvalid) {
      setMessage(copy.invalidTags);
      return;
    }
    const candidate = prepareCommunityScore(score.source, score.title);
    if ('error' in candidate) {
      setMessage(candidate.error);
      return;
    }
    const parsedTags = tags;
    const previous = lastUpdateRequest.current;
    const sameRequest = previous !== undefined
      && previous.scoreId === ownerLink.scoreId
      && previous.expectedVersion === expectedVersion
      && previous.title === candidate.title && previous.source === candidate.source
      && sameTags(previous.tags, parsedTags);
    const request: UpdateCommunityScoreRequest = previous !== undefined && sameRequest ? previous : {
      scoreId: ownerLink.scoreId,
      expectedVersion,
      ...candidate,
      tags: parsedTags,
      submissionId: crypto.randomUUID(),
    };
    lastUpdateRequest.current = request;

    void handleAction(async () => {
      const result = await updateCommunityScore(request);
      lastUpdateRequest.current = undefined;
      if (result.status === 'published') {
        const bound = bindOwnerLink(result);
        setUpdateConflict(null);
        setDoneMessage(bound ? copy.shareUpdateDone : copy.shareBindError);
        setDoneShortId(result.short_id);
        setStep('done');
      } else if (result.status === 'conflict') {
        let remote: CommunityScore | null = null;
        try {
          remote = await getCommunityScore(ownerLink.scoreId);
        } catch {
          remote = null;
        }
        setConflictRemote(remote);
        setUpdateConflict({ version: result.current_version, shortId: result.short_id });
        setStep('conflict');
      } else if (result.status === 'missing') {
        setStep('confirm');
        setMessage(copy.missing);
      }
    }, copy.publishError);
  };

  const handlePullRemote = () => {
    if (!conflictRemote || !ownerLink) return;
    void handleAction(async () => {
      const saved = updateMyScore(score.id, { source: conflictRemote.source, title: conflictRemote.title });
      if (!saved) throw new Error(copy.sharePullError);
      const bound = bindOwnerLink(conflictRemote, conflictRemote.source);
      if (!bound) throw new Error(copy.shareBindError);
      setUpdateConflict(null);
      setDoneMessage(copy.sharePulledRemote(conflictRemote.version));
      setDoneShortId(conflictRemote.short_id);
      setStep('done');
    }, copy.sharePullError);
  };

  const tagInput = (
    <TagInput
      label={copy.tagLabel}
      value={tags}
      onChange={setTags}
      maxTags={COMMUNITY_TAG_LIMIT}
      maxTagLength={COMMUNITY_TAG_LENGTH_LIMIT}
      invalidMessage={copy.invalidTags}
      removeLabel={formatRemoveTagLabel}
      onInvalidChange={setTagsInvalid}
      suggestions={COMMUNITY_TAG_SUGGESTIONS}
      suggestionsLabel={copy.tagSuggestionsLabel}
      matches={tagSearch.matches}
      matchesLabel={tagSearch.enabled ? copy.tagMatchesLabel : undefined}
      matchesLoading={tagSearch.searching}
      matchesSearchingMessage={copy.tagSearching}
      matchesEmptyMessage={copy.tagNoMatches}
      onDraftChange={tagSearch.handleDraftChange}
      addLabel={formatAddTagLabel}
      placeholder={copy.tagPlaceholder}
      hint={copy.tagHint}
      autoFocus
      disabled={busy}
    />
  );
  const primary = (label: string, onClick: () => void, disabled = false) => (
    <ButtonTip
      tipContent={label}
      variant="primary"
      disabled={busy || disabled}
      onClick={onClick}
    >
      {label}
    </ButtonTip>
  );
  const secondary = (label: string, onClick: () => void, disabled = false) => (
    <ButtonTip tipContent={label} variant="secondary" disabled={busy || disabled} onClick={onClick}>{label}</ButtonTip>
  );
  const tabClass = (tab: ShareTab) => [
    'hh-underline-tab relative -mb-px flex min-w-0 flex-1 items-center justify-center gap-1.5 px-2 pb-3 pt-1.5 text-sm font-medium transition-colors',
    'focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus',
    'disabled:cursor-not-allowed disabled:opacity-60',
    activeTab === tab
      ? 'text-link'
      : 'text-secondary enabled:hover:text-ink',
  ].join(' ');

  const confirmNotice = isOwnerUpdate && ownerLink
    ? copy.shareUpdateNotice(ownerLink.version)
    : forkLink
      ? copy.sharePublishDerivedNotice(null, forkLink.shortId, forkLink.version)
      : copy.immutableNotice;

  const doneCommunityId = doneShortId ?? duplicate?.short_id;

  return (
    <Modal open onClose={handleRequestClose} labelledBy="community-share-title" className="max-w-[560px]">
      <div className="flex max-h-[calc(100dvh-2rem)] flex-col" aria-busy={busy}>
        <header className="flex items-start justify-between gap-4 px-6 pb-4 pt-5">
          <div className="min-w-0 space-y-1">
            <h2 id="community-share-title" className="text-xl font-semibold leading-tight">{copy.share}</h2>
            <Tooltip content={score.title} placement="bottom">
              <p className="truncate text-sm text-secondary">{score.title}</p>
            </Tooltip>
          </div>
          <Tooltip content={copy.close} placement="bottom" disabled={busy || authBusy}>
            <Button variant="unstyled" size={null}
              type="button"
              aria-label={copy.close}
              disabled={busy || authBusy}
              className="-mr-1 shrink-0 rounded-md p-1.5 text-secondary transition-colors enabled:hover:bg-selection enabled:hover:text-ink disabled:opacity-50"
              onClick={handleRequestClose}
            >
              <CloseIcon />
            </Button>
          </Tooltip>
        </header>

        <div role="tablist" aria-label={copy.share} className="flex gap-2 border-b border-divider px-6">
          <Button variant="unstyled" size={null}
            type="button"
            role="tab"
            id="community-share-tab-community"
            aria-selected={activeTab === 'community'}
            aria-controls="community-share-panel-community"
            tabIndex={activeTab === 'community' ? 0 : -1}
            disabled={busy || authBusy}
            className={tabClass('community')}
            onClick={() => handleTabChange('community')}
          >
            {copy.shareToCommunity}
          </Button>
          <Button variant="unstyled" size={null}
            type="button"
            role="tab"
            id="community-share-tab-card"
            aria-selected={activeTab === 'card'}
            aria-controls="community-share-panel-card"
            tabIndex={activeTab === 'card' ? 0 : -1}
            disabled={practiceCardBlocked}
            className={tabClass('card')}
            onClick={handlePracticeCard}
          >
            {copy.practiceCard}
          </Button>
        </div>

        <div ref={contentRef} className="min-h-0 flex-1 overflow-y-auto px-6 py-5">
          {activeTab === 'community' && (
            <div
              role="tabpanel"
              id="community-share-panel-community"
              aria-labelledby="community-share-tab-community"
              className="space-y-5"
            >
              <p className="flex items-center gap-2 text-xs font-medium tracking-wide text-secondary">
                <span aria-hidden="true" className="size-1.5 shrink-0 rounded-full bg-link" />
                {stepLabels[step]}
              </p>

              {step === 'community' && (
                <div className="space-y-3">
                  <p className="text-sm text-secondary">{copy.shareToCommunityHint}</p>
                  {communityBlocked ? (
                    <p role="alert" className="rounded-lg border border-error/30 bg-error/5 px-4 py-3 text-sm leading-5 text-error">
                      {communityBlocked}
                    </p>
                  ) : busy ? (
                    <LoadingState compact label={copy.loadingAccount} />
                  ) : (
                    message && <div className="flex flex-wrap items-center gap-2">
                      <p role="alert" className="text-sm text-error">{message}</p>
                      {primary(copy.retry, handleChooseCommunity)}
                    </div>
                  )}
                </div>
              )}

              {step === 'auth' && (
                <>
                  <p className="text-sm text-secondary">{copy.signIn}</p>
                  <CommunityAuthForm onBusyChange={setAuthBusy} onAuthenticated={account => {
                    setNickname(account);
                    void handleAction(async () => {
                      await prepareOwnerStep();
                    }, copy.profileError);
                  }} />
                </>
              )}

              {step === 'confirm' && (
                <>
                  <section aria-label={copy.shareStepConfirm} className="space-y-5">
                    <div className="flex items-center justify-between gap-4 rounded-lg border border-divider bg-canvas px-4 py-3 text-sm">
                      <span className="text-secondary">{copy.sharedBy}</span>
                      <span className="min-w-0 truncate font-medium text-ink">{nickname}</span>
                    </div>
                    {isOwnerUpdate && ownerLink && (
                      <p role="status" className="rounded-lg border border-divider bg-canvas px-4 py-3 text-sm leading-5 text-ink">
                        {copy.shareUpdateNotice(ownerLink.version)}
                      </p>
                    )}
                    {showTagInput && <div className="border-t border-divider pt-5">{tagInput}</div>}
                    <p className="text-xs leading-5 text-secondary">{confirmNotice}</p>
                  </section>
                  <div className="flex flex-wrap justify-end gap-2 border-t border-divider pt-4">
                    {isOwnerUpdate && ownerLink
                      ? primary(copy.updateScore, () => handleUpdate(ownerLink.version), tagsInvalid)
                      : primary(copy.publish, handlePublish, tagsInvalid)}
                  </div>
                </>
              )}

              {step === 'duplicate' && duplicate && (
                <>
                  <div className="space-y-2 rounded-lg border border-divider bg-canvas px-4 py-4">
                    <p role="status" className="text-sm font-medium">{copy.duplicate}</p>
                    <p className="text-xs leading-5 text-secondary">
                      {duplicate.owned ? copy.shareAdoptOwnedNotice : copy.duplicateNotice}
                    </p>
                    <div className="space-y-1 border-t border-divider pt-3">
                      <p className="break-words text-sm font-medium">{duplicate.title}</p>
                      <p className="text-xs text-secondary">
                        第 {duplicate.version} 版 · {new Date(duplicate.updated_at).toLocaleString()}
                      </p>
                      {duplicate.tags && duplicate.tags.length > 0 && <CommunityTagList tags={duplicate.tags} />}
                    </div>
                  </div>
                  <div className="flex flex-wrap justify-end gap-2 border-t border-divider pt-4">
                    {secondary(copy.close, onClose)}
                    {duplicate.owned && primary(copy.shareAdoptOwned, handleAdoptOwned)}
                    <Link
                      to={communityScorePath(duplicate.short_id)}
                      onClick={onClose}
                      className="primary-action inline-flex min-h-[var(--ui-height-control)] items-center rounded-md px-3 py-1.5 text-sm font-medium"
                    >
                      {copy.viewExisting}
                    </Link>
                  </div>
                </>
              )}

              {step === 'conflict' && updateConflict && (
                <>
                  <div className="space-y-2 rounded-lg border border-warning/30 bg-warning-soft px-4 py-4">
                    <p role="status" className="text-sm font-medium text-warning">{copy.shareUpdateConflict}</p>
                    <p className="text-xs leading-5 text-secondary">
                      {copy.shareUpdateConflictNotice(updateConflict.version)}
                    </p>
                  </div>
                  <div className="flex flex-wrap justify-end gap-2 border-t border-divider pt-4">
                    {secondary(copy.cancel, onClose)}
                    {localChanged ? (
                      <ButtonTip
                        variant="primary"
                        tipContent={copy.shareUpdateOverwrite}
                        disabled={busy}
                        onClick={() => handleUpdate(updateConflict.version)}
                      >
                        {copy.shareUpdateOverwrite}
                      </ButtonTip>
                    ) : conflictRemote && (
                      <ButtonTip
                        variant="primary"
                        tipContent={copy.sharePullRemote}
                        disabled={busy}
                        onClick={handlePullRemote}
                      >
                        {copy.sharePullRemote}
                      </ButtonTip>
                    )}
                  </div>
                </>
              )}

              {step === 'done' && (
                <>
                  <div role="status" className="rounded-lg border border-success/25 bg-success-soft px-4 py-4">
                    <p className="text-sm font-medium text-success">{doneMessage}</p>
                  </div>
                  <div className="flex flex-wrap justify-end gap-2 border-t border-divider pt-4">
                    {secondary(copy.close, onClose)}
                    {doneCommunityId ? (
                      <Link
                        to={communityScorePath(doneCommunityId)}
                        onClick={onClose}
                        className="primary-action inline-flex min-h-[var(--ui-height-control)] items-center rounded-md px-3 py-1.5 text-sm font-medium"
                      >
                        {copy.viewCommunity}
                      </Link>
                    ) : primary(copy.viewCommunity, onViewCommunity)}
                  </div>
                </>
              )}

              {busy && step !== 'community' && <p role="status" className="text-sm text-secondary">{copy.publishing}</p>}
              {message && step !== 'community' && (
                <p role="alert" className="rounded-lg border border-error/30 bg-error/5 px-4 py-3 text-sm leading-5 text-error">
                  {message}
                </p>
              )}
            </div>
          )}

        </div>
      </div>
    </Modal>
  );
};

export default CommunityShareDialog;
