import CommunityEmptyState from './CommunityEmptyState';
import { AnimatePresence } from 'motion/react';
import { Button } from '../ui/shadcn';
import React, { useEffect, useState } from 'react';
import {
  communityText as copy, formatCommunityAccountLabel, formatCommunityDay, formatCommunitySharerName,
} from '../../communityScoresConfig';
import {
  communityConfigured, communityTitleKey, getCommunityAccountProfileIfSignedIn, listCommunityScores,
  searchCommunityTags, type CommunityScoreSummary,
} from '../../services/communityScores';
import {
  COMMUNITY_SCORE_PRACTICE_BATCH_LIMIT,
} from '../../communityScorePracticeConfig';
import {
  getCommunityScorePracticeSummaries,
  type CommunityScorePracticeSummary,
} from '../../services/communityScorePractice';
import ButtonTip from '../ui/ButtonTip';
import Tooltip from '../ui/Tooltip';
import CommunityAccountDialog from './CommunityAccountDialog';
import CommunityAccountButtonContent from './CommunityAccountButtonContent';
import { COMMUNITY_SKELETON_COUNT, CommunityScoreSkeletonItem } from './CommunityScoreSkeleton';
import CommunityTagList from './CommunityTagList';
import CommunityTagFilter from './CommunityTagFilter';
import CommunityScorePattern from './CommunityScorePattern';
import CommunityScorePracticeAvatars from './CommunityScorePracticeAvatars';

interface CommunityScoreListProps {
  readonly onOpen: (id: string) => void;
  readonly onPracticeSharingChanged?: () => void;
  readonly onTotalCountChange?: (total: number | undefined) => void;
}

const CommunityScoreList: React.FC<CommunityScoreListProps> = ({
  onOpen, onPracticeSharingChanged, onTotalCountChange,
}) => {
  const [entries, setEntries] = useState<readonly CommunityScoreSummary[]>([]);
  const [nextPage, setNextPage] = useState<CommunityScoreSummary>();
  const [activeTag, setActiveTag] = useState<string>();
  const [availableTags, setAvailableTags] = useState<readonly string[]>([]);
  const [tagsVersion, setTagsVersion] = useState(0);
  const [request, setRequest] = useState<{ cursor?: CommunityScoreSummary; tag?: string }>({});
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [showAccount, setShowAccount] = useState(false);
  const [accountNickname, setAccountNickname] = useState('');
  const [accountAvatarUrl, setAccountAvatarUrl] = useState<string | null>(null);
  const [totalCount, setTotalCount] = useState<number>();
  const [practiceSummaries, setPracticeSummaries] = useState<
    Readonly<Record<string, CommunityScorePracticeSummary>>
  >({});

  useEffect(() => {
    if (!communityConfigured) return;
    let active = true;
    void getCommunityAccountProfileIfSignedIn()
      .then(profile => {
        if (!active) return;
        setAccountNickname(profile?.nickname ?? '');
        setAccountAvatarUrl(profile?.avatar_url ?? null);
      })
      .catch(() => {
        if (!active) return;
        setAccountNickname('');
        setAccountAvatarUrl(null);
      });
    return () => { active = false; };
  }, [showAccount]);

  useEffect(() => {
    if (!communityConfigured) return;
    const controller = new AbortController();
    void searchCommunityTags('', copy.tagFilterLimit, controller.signal)
      .then(tags => {
        if (!controller.signal.aborted) setAvailableTags(tags);
      })
      .catch(() => {
        // 标签列表加载失败时隐藏筛选条，不影响曲谱列表。
      });
    return () => controller.abort();
  }, [tagsVersion]);

  useEffect(() => {
    if (!communityConfigured) return;
    const controller = new AbortController();
    void listCommunityScores(request.cursor, controller.signal, request.tag).then(page => {
      if (controller.signal.aborted) return;
      setNextPage(page.hasMore ? page.items[page.items.length - 1] : undefined);
      if (!request.cursor) {
        const total = page.total ?? (page.hasMore ? undefined : page.items.length);
        setTotalCount(total);
        if (!request.tag) onTotalCountChange?.(total);
      }
      setEntries(previous => {
        if (!request.cursor) return page.items;
        const ids = new Set(previous.map(entry => entry.id));
        return [...previous, ...page.items.filter(entry => !ids.has(entry.id))];
      });
    }).catch(() => {
      if (!controller.signal.aborted) setFailed(true);
    }).finally(() => {
      if (!controller.signal.aborted) setLoading(false);
    });
    return () => controller.abort();
  }, [request, onTotalCountChange]);

  useEffect(() => {
    if (!communityConfigured || entries.length === 0) {
      setPracticeSummaries({});
      return;
    }
    const controller = new AbortController();
    const scoreIds = entries.map(entry => entry.id);
    const chunks: string[][] = [];
    for (let index = 0; index < scoreIds.length; index += COMMUNITY_SCORE_PRACTICE_BATCH_LIMIT) {
      chunks.push(scoreIds.slice(index, index + COMMUNITY_SCORE_PRACTICE_BATCH_LIMIT));
    }
    void Promise.all(chunks.map(chunk => getCommunityScorePracticeSummaries(chunk, controller.signal)))
      .then(resultGroups => {
        if (controller.signal.aborted) return;
        const summaries = resultGroups.flat();
        setPracticeSummaries(Object.fromEntries(summaries.map(summary => [summary.scoreId, summary])));
      })
      .catch(() => {
        // 练习摘要加载失败不阻塞曲谱列表，卡片仅不显示头像栈。
      });
    return () => controller.abort();
  }, [entries]);

  const handleRequest = (cursor?: CommunityScoreSummary, tag: string | undefined = activeTag) => {
    setLoading(true);
    setFailed(false);
    setRequest({ cursor, tag });
  };

  const handleSelectTag = (tag?: string) => {
    const next = typeof tag === 'string' && tag.trim() ? tag.trim() : undefined;
    if (next === activeTag) return;
    setActiveTag(next);
    setEntries([]);
    setNextPage(undefined);
    setTotalCount(undefined);
    setPracticeSummaries({});
    setLoading(true);
    setFailed(false);
    setRequest({ tag: next });
  };

  const filterTags = activeTag && !availableTags.includes(activeTag)
    ? [activeTag, ...availableTags]
    : availableTags;

  if (!communityConfigured) return (
    <div role="status" className="rounded-xl border border-divider bg-score-paper py-3">
      <CommunityEmptyState message={copy.unavailable} />
    </div>
  );

  return (
    <div className="space-y-4">
      <section aria-labelledby="community-newest-title" className="space-y-2">
        <div className="flex min-h-[26px] items-center gap-3">
          <h2 id="community-newest-title" className="text-sm font-semibold text-ink">{copy.newestTitle}</h2>
          {totalCount !== undefined && totalCount > 0 && (
            <span className="pl-1 text-xs text-secondary">共 {totalCount} 首</span>
          )}
          <ButtonTip
            tipContent={formatCommunityAccountLabel(accountNickname)}
            tone="light"
            onClick={() => setShowAccount(true)}
            size="sm"
            className="ml-auto flex h-[26px] max-w-64 items-center"
          >
            <CommunityAccountButtonContent nickname={accountNickname} avatarUrl={accountAvatarUrl} />
          </ButtonTip>
        </div>
        {filterTags.length > 0 && (
          <CommunityTagFilter tags={filterTags} activeTag={activeTag} onSelect={handleSelectTag} />
        )}
        <ul aria-busy={loading} className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {entries.map((entry) => {
            const practiceSummary = practiceSummaries[entry.id];
            return (
              <li key={entry.id} className="community-score-card rounded-lg border border-divider bg-score-paper px-4 py-3 transition-colors hover:border-link/30">
                <CommunityScorePattern seed={communityTitleKey(entry.title) || entry.id} />
                {practiceSummary && (
                  <div className="community-score-card-practice">
                    <CommunityScorePracticeAvatars summary={practiceSummary} />
                  </div>
                )}
                <div className={`flex w-full min-w-0 items-center gap-2${practiceSummary ? ' pr-16' : ''}`}>
                  <Tooltip content={entry.title} placement="top">
                    <Button variant="unstyled" size={null}
                      type="button"
                      onClick={() => onOpen(entry.short_id)}
                      className="min-w-0 flex-1 truncate text-left text-ink transition-colors hover:text-link focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-0 focus-visible:outline-focus"
                    >
                      {entry.title}
                    </Button>
                  </Tooltip>
                </div>
                <p className="w-full truncate text-xs text-secondary">
                  {formatCommunitySharerName(entry.nickname)} · {formatCommunityDay(entry.updated_at)}
                </p>
                {(entry.parent_short_id || entry.parent_version) && (
                  <Button
                    variant="unstyled"
                    size={null}
                    type="button"
                    disabled={!entry.parent_short_id}
                    onClick={() => entry.parent_short_id && onOpen(entry.parent_short_id)}
                    className="mt-0.5 w-full truncate text-left text-[11px] text-link transition-colors enabled:hover:underline disabled:text-secondary"
                  >
                    {copy.communityLineageLabel(entry.parent_title, entry.parent_short_id, entry.parent_version)}
                  </Button>
                )}
                <div className="mt-1 flex items-center justify-between gap-2">
                  <CommunityTagList tags={entry.tags} />
                </div>
              </li>
            );
          })}
          {loading && Array.from(
            { length: entries.length === 0 ? COMMUNITY_SKELETON_COUNT : 3 },
            (_, index) => (
              <CommunityScoreSkeletonItem key={`skeleton-${index}`} index={entries.length + index} />
            ),
          )}
        </ul>
        {!loading && !failed && entries.length === 0 && (
          <CommunityEmptyState message={activeTag ? copy.tagFilterEmpty : copy.empty} />
        )}
        {failed && (
          <div className="flex flex-wrap items-center gap-2">
            <p role="alert" className="text-sm">{copy.loadError}</p>
            <ButtonTip tipContent={copy.retry} onClick={() => handleRequest(request.cursor, request.tag)}>{copy.retry}</ButtonTip>
          </div>
        )}
        {!loading && !failed && nextPage && (
          <ButtonTip tipContent={copy.loadMore} onClick={() => handleRequest(nextPage)}>
            {copy.loadMore}
          </ButtonTip>
        )}
      </section>

      <AnimatePresence>
        {showAccount && (
          <CommunityAccountDialog
            onClose={() => {
              setShowAccount(false);
              onPracticeSharingChanged?.();
            }}
            onNicknameChanged={() => {
              handleRequest();
              onPracticeSharingChanged?.();
            }}
            onScoresChanged={() => {
              handleRequest();
              setTagsVersion(previous => previous + 1);
            }}
            onPracticeSharingChanged={onPracticeSharingChanged}
          />
        )}
      </AnimatePresence>
    </div>
  );
};

export default CommunityScoreList;
