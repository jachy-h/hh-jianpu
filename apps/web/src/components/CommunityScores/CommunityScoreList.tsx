import React, { useEffect, useRef, useState } from 'react';
import { communityText as copy } from '../../communityScoresConfig';
import {
  communityConfigured, getCommunityNickname, getCommunityScore, listCommunityScores,
  type CommunityScore, type CommunityScoreSummary,
} from '../../services/communityScores';
import ButtonTip from '../ui/ButtonTip';
import LoadingState from '../ui/LoadingState';
import CommunityAccountDialog from './CommunityAccountDialog';
import { COMMUNITY_SKELETON_COUNT, CommunityScoreSkeletonItem } from './CommunityScoreSkeleton';

interface CommunityScoreListProps {
  readonly onOpen: (entry: CommunityScore) => boolean;
}

const CommunityScoreList: React.FC<CommunityScoreListProps> = ({ onOpen }) => {
  const [entries, setEntries] = useState<readonly CommunityScoreSummary[]>([]);
  const [nextPage, setNextPage] = useState<CommunityScoreSummary>();
  const [request, setRequest] = useState<{ cursor?: CommunityScoreSummary }>({});
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [opening, setOpening] = useState<string>();
  const [openFailed, setOpenFailed] = useState(false);
  const [showAccount, setShowAccount] = useState(false);
  const [accountNickname, setAccountNickname] = useState('');
  const [totalCount, setTotalCount] = useState<number>();
  const activeOpen = useRef<string>();

  useEffect(() => {
    if (!communityConfigured) return;
    let active = true;
    void getCommunityNickname()
      .then(value => { if (active) setAccountNickname(value ?? ''); })
      .catch(() => { if (active) setAccountNickname(''); });
    return () => { active = false; };
  }, [showAccount]);

  useEffect(() => {
    if (!communityConfigured) return;
    const controller = new AbortController();
    void listCommunityScores(request.cursor, controller.signal).then(page => {
      if (controller.signal.aborted) return;
      setNextPage(page.hasMore ? page.items[page.items.length - 1] : undefined);
      if (!request.cursor) setTotalCount(page.total ?? (page.hasMore ? undefined : page.items.length));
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
  }, [request]);

  useEffect(() => () => { activeOpen.current = undefined; }, []);

  const handleRequest = (cursor?: CommunityScoreSummary) => {
    setLoading(true);
    setFailed(false);
    setRequest({ cursor });
  };

  const handleOpen = async (id: string) => {
    if (activeOpen.current) return;
    activeOpen.current = id;
    setOpening(id);
    setOpenFailed(false);
    try {
      const entry = await getCommunityScore(id);
      if (activeOpen.current === id && !onOpen(entry)) setOpenFailed(true);
    } catch {
      if (activeOpen.current === id) setOpenFailed(true);
    } finally {
      if (activeOpen.current === id) activeOpen.current = undefined;
      setOpening(undefined);
    }
  };

  if (!communityConfigured) return <p className="text-sm text-secondary">{copy.unavailable}</p>;

  return (
    <div className="space-y-3">
      {/* 与「我的谱子」工具栏行同高（26px），切换分类时列表起始位置保持稳定。 */}
      <div className="flex min-h-[26px] items-center gap-3">
        {totalCount !== undefined && totalCount > 0 && (
          <span className="pl-4 text-xs text-secondary">共 {totalCount} 首</span>
        )}
        <ButtonTip tipContent={copy.communityAccount} onClick={() => setShowAccount(true)} size="sm" className="ml-auto flex h-[26px] max-w-64 items-center">
          <span className="block truncate">
            {accountNickname ? `${copy.communityAccount} · ${accountNickname}` : copy.communityAccount}
          </span>
        </ButtonTip>
      </div>
      <ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
        {entries.map(entry => (
          <li key={entry.id}>
            <ButtonTip tipContent={entry.title} aria-busy={opening === entry.id} disabled={Boolean(opening)}
              onClick={() => void handleOpen(entry.id)}
              className="flex w-full flex-col items-start rounded-lg border border-divider bg-score-paper px-4 py-3 text-left">
              <span className="w-full truncate text-ink">{entry.title}</span>
              <span className="w-full truncate text-xs text-secondary">
                {entry.nickname && `${entry.nickname} · `}{new Date(entry.updated_at).toLocaleString()}
              </span>
            </ButtonTip>
          </li>
        ))}
        {loading && Array.from(
          { length: entries.length === 0 ? COMMUNITY_SKELETON_COUNT : 3 },
          (_, index) => (
            <CommunityScoreSkeletonItem key={`skeleton-${index}`} index={entries.length + index} />
          ),
        )}
      </ul>
      {loading && <span className="sr-only" role="status">{copy.loading}</span>}
      {opening && <LoadingState label={copy.opening} overlay />}
      {!loading && !failed && entries.length === 0 && <p className="text-sm text-secondary">{copy.empty}</p>}
      {failed && (
        <div className="flex flex-wrap items-center gap-2">
          <p role="alert" className="text-sm">{copy.loadError}</p>
          <ButtonTip tipContent={copy.retry} onClick={() => handleRequest(request.cursor)}>{copy.retry}</ButtonTip>
        </div>
      )}
      {openFailed && <p role="alert" className="text-sm">{copy.loadError}</p>}
      {!loading && !failed && nextPage && (
        <ButtonTip tipContent={copy.loadMore} onClick={() => handleRequest(nextPage)}>
          {copy.loadMore}
        </ButtonTip>
      )}
      {showAccount && <CommunityAccountDialog onClose={() => setShowAccount(false)} onNicknameChanged={() => handleRequest()} />}
    </div>
  );
};

export default CommunityScoreList;
