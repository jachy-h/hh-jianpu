import LoadingState from '../ui/LoadingState';
import { Button } from '../ui/shadcn';
import React, { useState } from 'react';
import type { MyCommunityScoreSummary } from '../../services/communityScores';
import {
  COMMUNITY_TAG_LENGTH_LIMIT, COMMUNITY_TAG_LIMIT, COMMUNITY_TAG_SUGGESTIONS,
  communityText as copy, formatAddTagLabel, formatDeleteScorePrompt,
  formatRemoveTagLabel, formatScoreTagsActionLabel,
} from '../../communityScoresConfig';
import { useCommunityTagSearch } from '../../hooks/useCommunityTagSearch';
import ButtonTip from '../ui/ButtonTip';
import TagInput from '../ui/TagInput';
import Tooltip from '../ui/Tooltip';
import CommunityTagList from './CommunityTagList';

interface MyScoreTagEditorProps {
  readonly initialTags: readonly string[];
  readonly saving: boolean;
  readonly cancelDisabled: boolean;
  readonly error: string;
  readonly onCancel: () => void;
  readonly onSave: (tags: readonly string[]) => void;
}

const MyScoreTagEditor: React.FC<MyScoreTagEditorProps> = ({
  initialTags, saving, cancelDisabled, error, onCancel, onSave,
}) => {
  const [tags, setTags] = useState<string[]>([...initialTags]);
  const [invalid, setInvalid] = useState(false);
  const tagSearch = useCommunityTagSearch(true);

  return (
    <form
      className="mt-2 space-y-2 rounded-md border border-divider bg-canvas px-2.5 py-2"
      onSubmit={event => {
        event.preventDefault();
        if (saving || invalid) return;
        onSave(tags);
      }}
    >
      <TagInput
        label={copy.tagLabel}
        value={tags}
        onChange={setTags}
        maxTags={COMMUNITY_TAG_LIMIT}
        maxTagLength={COMMUNITY_TAG_LENGTH_LIMIT}
        invalidMessage={copy.invalidTags}
        removeLabel={formatRemoveTagLabel}
        onInvalidChange={setInvalid}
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
        disabled={saving}
      />
      {error && <p role="alert" className="text-xs leading-5 text-error">{error}</p>}
      <div className="flex flex-wrap justify-end gap-2">
        <ButtonTip
          type="button"
          size="sm"
          tipContent={copy.cancel}
          disabled={saving || cancelDisabled}
          onClick={onCancel}
        >
          {copy.cancel}
        </ButtonTip>
        <ButtonTip
          type="submit"
          variant="primary"
          size="sm"
          tipContent={copy.saveScoreTags}
          disabled={saving || invalid}
        >
          {saving ? copy.savingScoreTags : copy.saveScoreTags}
        </ButtonTip>
      </div>
    </form>
  );
};

interface CommunityMyScoresSectionProps {
  readonly items: readonly MyCommunityScoreSummary[];
  readonly loading: boolean;
  readonly error: string;
  readonly actionError?: string;
  readonly statusMessage: string;
  readonly confirmingId: string | null;
  readonly deletingId: string | null;
  readonly editingId?: string | null;
  readonly savingTagsId?: string | null;
  readonly tagsError?: string;
  readonly onRequestDelete: (id: string) => void;
  readonly onCancelDelete: () => void;
  readonly onConfirmDelete: (id: string) => void;
  readonly onRetry: () => void;
  readonly onRequestEditTags?: (item: MyCommunityScoreSummary) => void;
  readonly onCancelEditTags?: () => void;
  readonly onSaveTags?: (item: MyCommunityScoreSummary, tags: readonly string[]) => void;
  readonly className?: string;
}

/** 社区账号弹窗里的「我分享的曲谱」列表与内联删除确认。 */
const CommunityMyScoresSection: React.FC<CommunityMyScoresSectionProps> = ({
  items, loading, error, actionError = '', statusMessage, confirmingId, deletingId,
  editingId = null, savingTagsId = null, tagsError = '',
  onRequestDelete, onCancelDelete, onConfirmDelete, onRetry,
  onRequestEditTags, onCancelEditTags, onSaveTags, className = '',
}) => {
  return (
  <section aria-labelledby="community-my-scores-title" className={`space-y-2 border-t border-divider pt-4 ${className}`.trim()}>
    <h3 id="community-my-scores-title" className="text-sm font-semibold">{copy.myScoresTitle}</h3>
    {loading && <LoadingState compact label={copy.myScoresLoading} />}
    {!loading && error && (
      <div className="flex flex-wrap items-center gap-2">
        <p role="alert" className="text-sm text-error">{error}</p>
        <ButtonTip type="button" size="sm" tipContent={copy.retry} onClick={onRetry}>{copy.retry}</ButtonTip>
      </div>
    )}
    {actionError && <p role="alert" className="text-sm text-error">{actionError}</p>}
    {!loading && !error && items.length === 0 && (
      <p className="text-sm text-secondary">{copy.myScoresEmpty}</p>
    )}
    {!loading && !error && items.length > 0 && (
      <ul className="space-y-2">
        {items.map(item => {
          const confirming = confirmingId === item.id;
          const deleting = deletingId === item.id;
          const editing = editingId === item.id;
          const savingTags = savingTagsId === item.id;
          const hasTags = Boolean(item.tags && item.tags.length > 0);
          return (
            <li key={item.id} className="rounded-lg border border-divider bg-score-paper px-3 py-2">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0 flex-1">
                  <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
                    <p className="min-w-0 break-words text-sm font-medium text-ink">{item.title}</p>
                  </div>
                  <p className="mt-0.5 text-[11px] text-secondary">
                    第 {item.version} 版 · {new Date(item.updated_at).toLocaleString()}
                  </p>
                  {(item.parent_short_id || item.parent_version) && (
                    <p className="mt-0.5 text-[11px] text-secondary">
                      {copy.communityLineageLabel(null, item.parent_short_id, item.parent_version)}
                    </p>
                  )}
                  <div className="mt-1 flex flex-wrap items-center gap-1.5">
                    <CommunityTagList tags={item.tags} />
                    {!confirming && !editing && onRequestEditTags && (
                      <Tooltip content={hasTags ? copy.editScoreTags : copy.addScoreTags} placement="top">
                        <Button variant="unstyled" size={null}
                          type="button"
                          aria-label={formatScoreTagsActionLabel(item.title, hasTags)}
                          disabled={deletingId !== null || savingTagsId !== null || confirmingId !== null}
                          onClick={() => onRequestEditTags(item)}
                          className="shrink-0 rounded px-1.5 py-0.5 text-[11px] font-medium text-secondary transition-colors enabled:hover:bg-selection enabled:hover:text-link disabled:cursor-not-allowed disabled:opacity-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
                        >
                          {hasTags ? copy.editScoreTags : copy.addScoreTags}
                        </Button>
                      </Tooltip>
                    )}
                  </div>
                </div>
                {!confirming && !editing && (
                  <Tooltip content={copy.deleteScore} placement="top">
                    <Button variant="unstyled" size={null}
                      type="button"
                      aria-label={deleting ? copy.deletingScore : copy.deleteScore}
                      disabled={deletingId !== null || savingTagsId !== null || editingId !== null}
                      onClick={() => onRequestDelete(item.id)}
                      className="grid h-7 w-7 shrink-0 place-items-center rounded-md text-secondary transition-colors enabled:hover:bg-selection enabled:hover:text-ink disabled:cursor-not-allowed disabled:opacity-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
                    >
                      <svg aria-hidden="true" className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                        <path d="M4 7h16" />
                        <path d="M9 7V5.5A1.5 1.5 0 0 1 10.5 4h3A1.5 1.5 0 0 1 15 5.5V7" />
                        <path d="M6.5 7l.7 12a2 2 0 0 0 2 1.9h5.6a2 2 0 0 0 2-1.9l.7-12" />
                        <path d="M10 11v6M14 11v6" />
                      </svg>
                    </Button>
                  </Tooltip>
                )}
              </div>
              {editing && (
                <MyScoreTagEditor
                  initialTags={item.tags ?? []}
                  saving={savingTags}
                  cancelDisabled={savingTagsId !== null}
                  error={tagsError}
                  onCancel={() => onCancelEditTags?.()}
                  onSave={tags => onSaveTags?.(item, tags)}
                />
              )}
              {confirming && (
                <div className="mt-2 space-y-2 rounded-md border border-error/30 bg-error/5 px-2.5 py-2">
                  <p className="text-sm">{formatDeleteScorePrompt(item.title)}</p>
                  <p className="text-xs text-secondary">{copy.deleteScoreNotice}</p>
                  <div className="flex flex-wrap gap-2">
                    <ButtonTip
                      type="button"
                      variant="danger"
                      size="sm"
                      tipContent={copy.confirmDeleteScore}
                      disabled={deletingId !== null}
                      onClick={() => onConfirmDelete(item.id)}
                    >
                      {deleting ? copy.deletingScore : copy.confirmDeleteScore}
                    </ButtonTip>
                    <ButtonTip
                      type="button"
                      size="sm"
                      tipContent={copy.cancel}
                      disabled={deletingId !== null}
                      onClick={onCancelDelete}
                    >
                      {copy.cancel}
                    </ButtonTip>
                  </div>
                </div>
              )}
            </li>
          );
        })}
      </ul>
    )}
    {statusMessage && <p role="status" className="text-xs text-secondary">{statusMessage}</p>}
  </section>
  );
};

export default CommunityMyScoresSection;
