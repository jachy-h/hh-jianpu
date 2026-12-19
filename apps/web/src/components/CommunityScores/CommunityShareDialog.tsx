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
  communityConfigured, getCommunityNickname,
  prepareCommunityScore, publishCommunityScore,
  type PublishRequest, type PublishResult,
} from '../../services/communityScores';
import { useCommunityTagSearch } from '../../hooks/useCommunityTagSearch';
import { communityScorePath } from '../../services/scoreRoutes';
import type { MyScore } from '../../services/myScores';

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
type Step = 'community' | 'auth' | 'confirm' | 'duplicate' | 'done';

const stepLabels: Readonly<Record<Step, string>> = {
  community: copy.shareStepCommunity,
  auth: copy.shareStepAuth,
  confirm: copy.shareStepConfirm,
  duplicate: copy.shareStepDuplicate,
  done: copy.shareStepDone,
};

const CloseIcon: React.FC = () => (
  <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" aria-hidden="true">
    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
  </svg>
);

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
  const locked = useRef(false);
  const contentRef = useRef<HTMLDivElement>(null);
  const startedRef = useRef(false);
  const lastRequest = useRef<PublishRequest>();
  const original = useMemo(
    () => prepareCommunityScore(score.source, score.title),
    [score.source, score.title],
  );
  const communityBlocked = !communityConfigured
    ? copy.unavailable
    : 'error' in original ? original.error : '';
  const showTagInput = step === 'confirm';
  const tagSearch = useCommunityTagSearch(showTagInput);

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

  const handleChooseCommunity = useCallback(() => {
    if (communityBlocked) {
      setMessage(communityBlocked);
      return;
    }
    void handleAction(async () => {
      const account = await getCommunityNickname();
      setNickname(account ?? '');
      setStep(account ? 'confirm' : 'auth');
    }, copy.profileError);
  }, [communityBlocked, handleAction]);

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
    const previous = lastRequest.current;
    const sameRequest = previous !== undefined
      && previous.title === candidate.title && previous.source === candidate.source
      && previous.tags.length === parsedTags.length
      && previous.tags.every((tag, index) => tag === parsedTags[index]);
    const request: PublishRequest = previous !== undefined && sameRequest ? previous : {
      ...candidate, tags: parsedTags, submissionId: crypto.randomUUID(),
    };
    lastRequest.current = request;

    void handleAction(async () => {
      const result = await publishCommunityScore(request);
      lastRequest.current = undefined;
      if (result.status === 'published') {
        setStep('done');
      } else if (result.status === 'duplicate') {
        setDuplicate(result);
        setStep('duplicate');
      } else if (result.status === 'missing') {
        setStep('confirm');
        setMessage(copy.missing);
      }
    }, copy.publishError);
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
      disabled={busy}
    />
  );
  const primary = (label: string, onClick: () => void, disabled = false, autoFocus = false) => (
    <ButtonTip
      tipContent={label}
      variant="primary"
      disabled={busy || disabled}
      data-modal-autofocus={autoFocus ? '' : undefined}
      onClick={onClick}
    >
      {label}
    </ButtonTip>
  );
  const secondary = (label: string, onClick: () => void, disabled = false) => (
    <ButtonTip tipContent={label} variant="secondary" disabled={busy || disabled} onClick={onClick}>{label}</ButtonTip>
  );
  const tabClass = (tab: ShareTab) => [
    'relative -mb-px flex min-w-0 flex-1 items-center justify-center gap-1.5 border-b-2 px-2 pb-2.5 pt-1 text-sm font-medium transition-colors',
    'focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus',
    'disabled:cursor-not-allowed disabled:opacity-60',
    activeTab === tab
      ? 'border-link text-link'
      : 'border-transparent text-secondary enabled:hover:text-ink',
  ].join(' ');

  return (
    <Modal open onClose={handleRequestClose} labelledBy="community-share-title" className="max-w-md">
      <div className="flex max-h-[calc(100dvh-2rem)] flex-col" aria-busy={busy}>
        <header className="flex items-start justify-between gap-3 px-5 pb-3 pt-4">
          <div className="min-w-0 space-y-1">
            <h2 id="community-share-title" className="text-lg font-semibold">{copy.share}</h2>
            <Tooltip content={score.title} placement="bottom">
              <p className="truncate text-sm text-secondary">{score.title}</p>
            </Tooltip>
          </div>
          <Tooltip content={copy.close} placement="bottom" disabled={busy || authBusy}>
            <Button variant="unstyled" size={null}
              type="button"
              aria-label={copy.close}
              disabled={busy || authBusy}
              className="-mr-1 -mt-1 shrink-0 rounded-md p-1.5 text-secondary transition-colors enabled:hover:bg-selection enabled:hover:text-ink disabled:opacity-50"
              onClick={handleRequestClose}
            >
              <CloseIcon />
            </Button>
          </Tooltip>
        </header>

        <div role="tablist" aria-label={copy.share} className="flex gap-4 border-b border-divider px-5">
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
            disabled={busy || authBusy}
            className={tabClass('card')}
            onClick={() => handleTabChange('card')}
          >
            {copy.practiceCard}
          </Button>
        </div>

        <div ref={contentRef} className="space-y-4 overflow-y-auto px-5 py-4">
          {activeTab === 'community' && (
            <div
              role="tabpanel"
              id="community-share-panel-community"
              aria-labelledby="community-share-tab-community"
              className="space-y-4"
            >
              <p className="text-xs font-medium tracking-wide text-secondary">{stepLabels[step]}</p>

              {step === 'community' && (
                <div className="space-y-3">
                  <p className="text-sm text-secondary">{copy.shareToCommunityHint}</p>
                  {communityBlocked ? (
                    <p role="alert" className="rounded-lg border border-error/30 bg-error/5 px-3 py-2 text-sm leading-5 text-error">
                      {communityBlocked}
                    </p>
                  ) : busy ? (
                    <p role="status" className="text-sm text-secondary">{copy.loadingAccount}</p>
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
                    setStep('confirm');
                  }} />
                </>
              )}

              {step === 'confirm' && (
                <>
                  <section aria-label={copy.shareStepConfirm} className="space-y-3">
                    <div className="flex items-center justify-between gap-3 rounded-lg border border-divider bg-canvas px-3 py-2 text-sm">
                      <span className="text-secondary">{copy.sharedBy}</span>
                      <span className="min-w-0 truncate font-medium text-ink">{nickname}</span>
                    </div>
                    {showTagInput && tagInput}
                    <p className="text-xs leading-5 text-secondary">{copy.immutableNotice}</p>
                  </section>
                  <div className="flex flex-wrap justify-end gap-2">
                    {primary(copy.publish, () => handlePublish(), tagsInvalid, true)}
                  </div>
                </>
              )}

              {step === 'duplicate' && duplicate && (
                <>
                  <div className="space-y-2 rounded-lg border border-divider bg-canvas px-3 py-3">
                    <p role="status" className="text-sm font-medium">{copy.duplicate}</p>
                    <p className="text-xs leading-5 text-secondary">{copy.duplicateNotice}</p>
                    <div className="space-y-1 border-t border-divider pt-2">
                      <p className="break-words text-sm font-medium">{duplicate.title}</p>
                      <p className="text-xs text-secondary">
                        第 {duplicate.version} 版 · {new Date(duplicate.updated_at).toLocaleString()}
                      </p>
                      {duplicate.tags && duplicate.tags.length > 0 && <CommunityTagList tags={duplicate.tags} />}
                    </div>
                  </div>
                  <div className="flex flex-wrap justify-end gap-2">
                    {secondary(copy.close, onClose)}
                    <Link
                      to={communityScorePath(duplicate.short_id)}
                      onClick={onClose}
                      className="primary-action inline-flex items-center rounded-md px-3 py-1.5 text-sm font-medium"
                    >
                      {copy.viewExisting}
                    </Link>
                  </div>
                </>
              )}

              {step === 'done' && (
                <>
                  <div role="status" className="rounded-lg border border-success/25 bg-success-soft px-3 py-3">
                    <p className="text-sm font-medium text-success">{copy.published}</p>
                  </div>
                  <div className="flex flex-wrap justify-end gap-2">
                    {secondary(copy.close, onClose)}
                    {primary(copy.viewCommunity, onViewCommunity)}
                  </div>
                </>
              )}

              {busy && step !== 'community' && <p role="status" className="text-sm text-secondary">{copy.publishing}</p>}
              {message && step !== 'community' && (
                <p role="alert" className="rounded-lg border border-error/30 bg-error/5 px-3 py-2 text-sm leading-5 text-error">
                  {message}
                </p>
              )}
            </div>
          )}

          {activeTab === 'card' && (
            <div
              role="tabpanel"
              id="community-share-panel-card"
              aria-labelledby="community-share-tab-card"
              className="space-y-4"
            >
              <p className="text-xs font-medium tracking-wide text-secondary">{copy.shareStepCard}</p>
              <div className="space-y-2 rounded-lg border border-divider bg-canvas px-3 py-3">
                <p className="text-sm font-medium">{copy.practiceCard}</p>
                <p className="text-xs leading-5 text-secondary">{copy.practiceCardNotice}</p>
              </div>
              <div className="flex flex-wrap justify-end gap-2">
                {primary(copy.openPracticeCard, onPracticeCard, false, true)}
              </div>
            </div>
          )}
        </div>
      </div>
    </Modal>
  );
};

export default CommunityShareDialog;
