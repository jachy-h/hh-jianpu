import React, { useEffect, useRef, useState } from 'react';
import { communityText as copy } from '../../communityScoresConfig';
import { subscribeCommunityScoresChanged } from '../../services/communityEvents';
import {
  communityConfigured,
  listCommunityScores,
  type CommunityScoreSummary,
} from '../../services/communityScores';
import { toCommunityScoreEntry } from '../catalog';
import { M_COMMUNITY_TEXT } from '../config';
import { useMStore } from '../store';
import type { MCommunityScoreEntry } from '../types';
import { Button, Icon, Spinner } from '../ui';
import { SectionHeader } from './Chrome';
import { ScoreRow } from './ScoreRow';

/** M 站首页「社区曲谱」区块：读取全部社区曲谱并按更新时间分页。 */
export const MCommunityScores: React.FC = () => {
  const notify = useMStore(state => state.notify);
  const [entries, setEntries] = useState<readonly MCommunityScoreEntry[]>([]);
  const [nextPage, setNextPage] = useState<CommunityScoreSummary>();
  const [total, setTotal] = useState<number>();
  const [loading, setLoading] = useState(communityConfigured);
  const [loadingMore, setLoadingMore] = useState(false);
  const [failed, setFailed] = useState(false);
  const [revision, setRevision] = useState(0);
  const loadMoreControllerRef = useRef<AbortController | null>(null);

  useEffect(() => {
    if (!communityConfigured) {
      setLoading(false);
      return undefined;
    }
    const controller = new AbortController();
    setLoading(true);
    setFailed(false);
    void listCommunityScores(undefined, controller.signal)
      .then(page => {
        if (controller.signal.aborted) return;
        setEntries(page.items.map(toCommunityScoreEntry));
        setNextPage(page.hasMore ? page.items[page.items.length - 1] : undefined);
        setTotal(page.total ?? (page.hasMore ? undefined : page.items.length));
      })
      .catch(() => {
        if (!controller.signal.aborted) setFailed(true);
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [revision]);

  useEffect(() => subscribeCommunityScoresChanged(() => {
    setRevision(value => value + 1);
  }), []);

  useEffect(() => () => loadMoreControllerRef.current?.abort(), []);

  const handleLoadMore = async () => {
    if (!nextPage || loadingMore) return;
    const controller = new AbortController();
    loadMoreControllerRef.current?.abort();
    loadMoreControllerRef.current = controller;
    setLoadingMore(true);
    try {
      const page = await listCommunityScores(nextPage, controller.signal);
      if (controller.signal.aborted) return;
      setNextPage(page.hasMore ? page.items[page.items.length - 1] : undefined);
      setEntries(previous => {
        const ids = new Set(previous.map(entry => entry.id));
        return [...previous, ...page.items.map(toCommunityScoreEntry).filter(entry => !ids.has(entry.id))];
      });
    } catch {
      if (!controller.signal.aborted) notify(copy.loadError);
    } finally {
      if (!controller.signal.aborted) setLoadingMore(false);
    }
  };

  return (
    <section className="m-section m-list-section m-community-section" aria-label={M_COMMUNITY_TEXT.sectionTitle}>
      <SectionHeader
        title={M_COMMUNITY_TEXT.sectionTitle}
        subtitle={total !== undefined ? `共 ${total} 首` : undefined}
        icon="groups"
      />
      {!communityConfigured ? (
        <p className="m-community-state">{copy.unavailable}</p>
      ) : loading && entries.length === 0 ? (
        <div className="m-community-state"><Spinner label={copy.loading} /></div>
      ) : failed && entries.length === 0 ? (
        <div className="m-community-state">
          <p role="alert">{copy.loadError}</p>
          <Button variant="secondary" size="sm" onClick={() => setRevision(value => value + 1)}>
            <Icon name="refresh" />{copy.retry}
          </Button>
        </div>
      ) : entries.length === 0 ? (
        <p className="m-community-state">{copy.empty}</p>
      ) : (
        <>
          <div className="m-score-list">
            {entries.map(entry => (
              <ScoreRow
                key={entry.id}
                score={entry}
                to={`/score/community/${encodeURIComponent(entry.communityShortId)}`}
              />
            ))}
          </div>
          {nextPage && (
            <div className="m-community-more">
              <Button variant="secondary" block disabled={loadingMore} onClick={() => { void handleLoadMore(); }}>
                {loadingMore ? M_COMMUNITY_TEXT.loadingMore : copy.loadMore}
              </Button>
            </div>
          )}
        </>
      )}
    </section>
  );
};
