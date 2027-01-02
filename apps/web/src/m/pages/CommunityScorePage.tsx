import React, { useEffect, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { communityText as copy } from '../../communityScoresConfig';
import { resolveCommunityScoreOpen } from '../../services/communityScoreSync';
import { getCommunityScore } from '../../services/communityScores';
import { M_COMMUNITY_TEXT } from '../config';
import { useMStore } from '../store';
import { Button, EmptyState, IconButton, Spinner } from '../ui';
import { TopBar } from '../components/Chrome';

type CommunityLoadState = 'loading' | 'missing' | 'error';

/** 打开社区曲谱短码：复用主站能力创建/绑定本地订阅副本后，跳转到 M 站曲谱页。 */
export const CommunityScorePage: React.FC = () => {
  const { communityId } = useParams<{ communityId: string }>();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const refreshMyScores = useMStore(state => state.refreshMyScores);
  const [status, setStatus] = useState<CommunityLoadState>('loading');
  const [reloadToken, setReloadToken] = useState(0);
  const queryString = searchParams.toString();

  useEffect(() => {
    if (!communityId) {
      setStatus('missing');
      return undefined;
    }
    const controller = new AbortController();
    setStatus('loading');
    void getCommunityScore(communityId, controller.signal)
      .then(entry => {
        if (controller.signal.aborted) return;
        if (!entry) {
          setStatus('missing');
          return;
        }
        const resolved = resolveCommunityScoreOpen(entry);
        refreshMyScores();
        const suffix = queryString ? `?${queryString}` : '';
        navigate(`/score/${encodeURIComponent(resolved.localId)}${suffix}`, { replace: true });
      })
      .catch(error => {
        if (controller.signal.aborted) return;
        if (error instanceof Error && error.name === 'AbortError') return;
        setStatus('error');
      });
    return () => controller.abort();
  }, [communityId, navigate, queryString, refreshMyScores, reloadToken]);

  const handleBack = () => {
    const historyState = window.history.state as { idx?: number } | null;
    if ((historyState?.idx ?? 0) > 0) navigate(-1);
    else navigate('/');
  };

  return (
    <div className="m-page m-score-page">
      <TopBar>
        <div className="m-score-top-left">
          <IconButton icon="arrow_back" label="返回" tone="muted" onClick={handleBack} />
          <span className="m-score-top-title">社区曲谱</span>
        </div>
      </TopBar>
      <div className="m-center-state">
        {status === 'loading' && <Spinner label={M_COMMUNITY_TEXT.opening} />}
        {status === 'missing' && (
          <EmptyState
            icon="search_off"
            title={M_COMMUNITY_TEXT.missingTitle}
            description={M_COMMUNITY_TEXT.missingDescription}
            action={<Button variant="primary" onClick={() => navigate('/')}>{M_COMMUNITY_TEXT.backHome}</Button>}
          />
        )}
        {status === 'error' && (
          <EmptyState
            icon="error"
            title={M_COMMUNITY_TEXT.errorTitle}
            description={copy.loadError}
            action={(
              <div className="m-empty-actions">
                <Button variant="secondary" onClick={() => navigate('/')}>{M_COMMUNITY_TEXT.backHome}</Button>
                <Button variant="primary" onClick={() => setReloadToken(value => value + 1)}>{copy.retry}</Button>
              </div>
            )}
          />
        )}
      </div>
    </div>
  );
};
