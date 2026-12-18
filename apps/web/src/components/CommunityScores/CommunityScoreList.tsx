import React, { useEffect, useMemo, useState } from 'react';
import type { ScoreDifficulty } from '@hh-jianpu/core';
import DifficultyStars from '../DifficultyStars/DifficultyStars';
import { usePracticeInstrument } from '../../hooks/usePracticeInstrument';
import { evaluateDifficultySource } from '../../features/difficulty-lab/model';
import { communityText as copy } from '../../communityScoresConfig';
import {
  communityConfigured, getCommunityNickname, listCommunityScores,
  type CommunityScoreSummary,
} from '../../services/communityScores';
import ButtonTip from '../ui/ButtonTip';
import CommunityAccountDialog from './CommunityAccountDialog';
import { COMMUNITY_SKELETON_COUNT, CommunityScoreSkeletonItem } from './CommunityScoreSkeleton';

interface CommunityScoreListProps {
  readonly onOpen: (id: string) => void;
}

const CommunityScoreList: React.FC<CommunityScoreListProps> = ({ onOpen }) => {
  const [practiceInstrument] = usePracticeInstrument();
  const [entries, setEntries] = useState<readonly CommunityScoreSummary[]>([]);
  const [nextPage, setNextPage] = useState<CommunityScoreSummary>();
  const [request, setRequest] = useState<{ cursor?: CommunityScoreSummary }>({});
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [showAccount, setShowAccount] = useState(false);
  const [accountNickname, setAccountNickname] = useState('');
  const [totalCount, setTotalCount] = useState<number>();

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

  const handleRequest = (cursor?: CommunityScoreSummary) => {
    setLoading(true);
    setFailed(false);
    setRequest({ cursor });
  };

  const difficulties = useMemo(() => {
    const map = new Map<string, ScoreDifficulty>();
    for (const entry of entries) {
      if (!entry.source) continue;
      const evaluation = evaluateDifficultySource(entry.source);
      if (evaluation.status === 'ok') {
        map.set(entry.id, evaluation.results[practiceInstrument]);
      }
    }
    return map;
  }, [entries, practiceInstrument]);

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
        {entries.map(entry => {
          const difficulty = difficulties.get(entry.id);
          return (
            <li key={entry.id}>
              <ButtonTip tipContent={entry.title}
                onClick={() => onOpen(entry.short_id)}
                className="flex w-full flex-col items-start rounded-lg border border-divider bg-score-paper px-4 py-3 text-left">
                <span className="flex w-full min-w-0 items-center gap-2">
                  <span className="min-w-0 flex-1 truncate text-ink">{entry.title}</span>
                  {difficulty && <DifficultyStars result={difficulty} size="sm" includeInstrument />}
                </span>
                <span className="w-full truncate text-xs text-secondary">
                  {entry.nickname && `${entry.nickname} · `}{new Date(entry.updated_at).toLocaleString()}
                </span>
              </ButtonTip>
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
      {loading && <span className="sr-only" role="status">{copy.loading}</span>}
      {!loading && !failed && entries.length === 0 && <p className="text-sm text-secondary">{copy.empty}</p>}
      {failed && (
        <div className="flex flex-wrap items-center gap-2">
          <p role="alert" className="text-sm">{copy.loadError}</p>
          <ButtonTip tipContent={copy.retry} onClick={() => handleRequest(request.cursor)}>{copy.retry}</ButtonTip>
        </div>
      )}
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
