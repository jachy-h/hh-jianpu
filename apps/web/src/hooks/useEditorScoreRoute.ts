import { useLayoutEffect, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { scoreRouteText } from '../scoreRouteConfig';
import { communityConfigured, findCommunityScoreBySourceHash, getCommunityScore } from '../services/communityScores';
import { findMyScore, findMyScoreBySourceHash } from '../services/myScores';
import { attachCommunityScoreToPracticeSessions } from '../services/practiceSessions';
import { scoreSourceHash } from '../services/scoreHash';
import { getLibraryScore } from '../services/scoreLibrary';
import { myScorePath, parseScoreRoute } from '../services/scoreRoutes';
import type { useStore } from '../store/useStore';

type RouteStatus =
  | { readonly phase: 'ready' }
  | { readonly phase: 'loading' }
  | { readonly phase: 'error'; readonly message: string; readonly retryable: boolean };

interface CommunityPracticeMatch {
  readonly id: string;
  readonly sourceHash: string;
}

/** 读取社区直达跳转本地曲谱时携带的源码哈希匹配信息。 */
function readCommunityPracticeMatch(state: unknown): CommunityPracticeMatch | null {
  if (typeof state !== 'object' || state === null) return null;
  const match = (state as { communityPracticeMatch?: unknown }).communityPracticeMatch;
  if (typeof match !== 'object' || match === null) return null;
  const record = match as Record<string, unknown>;
  if (typeof record.id !== 'string' || typeof record.sourceHash !== 'string') return null;
  return /^[0-9a-f]{64}$/.test(record.sourceHash)
    ? { id: record.id, sourceHash: record.sourceHash }
    : null;
}

function initialRouteStatus(pathname: string, getState: typeof useStore.getState): RouteStatus {
  const route = parseScoreRoute(pathname);
  if (route.kind === 'new') return { phase: 'ready' };
  if (route.kind === 'local') {
    const target = findMyScore(route.id);
    return target && getState().currentScoreId === target.id
      ? { phase: 'ready' }
      : { phase: 'loading' };
  }
  return { phase: 'loading' };
}

/** 加载编辑页路由对应的曲谱，处理社区匹配与切谱失败恢复。 */
export function useEditorScoreRoute(getState: typeof useStore.getState) {
  const location = useLocation();
  const navigate = useNavigate();
  const [routeStatus, setRouteStatus] = useState<RouteStatus>(() => initialRouteStatus(location.pathname, getState));
  const [communityTags, setCommunityTags] = useState<readonly string[]>([]);
  const [communityTitle, setCommunityTitle] = useState<string | null>(null);
  const [routeReloadToken, setRouteReloadToken] = useState(0);

  // 根据 /score 路由解析曲谱来源；直达 URL 刷新后也能恢复对应曲谱。
  useLayoutEffect(() => {
    const currentRoute = parseScoreRoute(location.pathname);
    let cancelled = false;
    const controller = new AbortController();
    setCommunityTags(current => current.length === 0 ? current : []);
    setCommunityTitle(current => current === null ? current : null);
    const store = getState();
    // 先清空社区练习来源；命中本地/社区等价曲谱后再按源码哈希重新绑定。
    store.setCommunityPracticeScoreId(null);
    if (currentRoute.kind === 'new') {
      setRouteStatus({ phase: 'ready' });
      return () => { cancelled = true; controller.abort(); };
    }
    store.stop();
    const redirectInvalidId = () => {
      navigate('/', { replace: true, state: { notice: scoreRouteText.invalidId } });
    };
    if (currentRoute.kind === 'unknown') {
      setRouteStatus({ phase: 'loading' });
      redirectInvalidId();
      return () => { cancelled = true; controller.abort(); };
    }
    if (currentRoute.kind === 'local') {
      const target = findMyScore(currentRoute.id);
      if (!target) {
        setRouteStatus({ phase: 'loading' });
        redirectInvalidId();
        return () => { cancelled = true; controller.abort(); };
      }
      const state = getState();
      if (state.currentScoreId !== target.id) {
        state.loadMyScore(currentRoute.id);
        if (getState().currentScoreId !== target.id) {
          setRouteStatus({ phase: 'error', message: scoreRouteText.saveError, retryable: true });
          return () => { cancelled = true; controller.abort(); };
        }
      }
      if (target.id !== currentRoute.id) {
        navigate(myScorePath(target.id), { replace: true, state: location.state });
        return () => { cancelled = true; controller.abort(); };
      }
      setRouteStatus({ phase: 'ready' });

      const applyCommunityMatch = (match: CommunityPracticeMatch) => {
        if (cancelled) return;
        const current = getState();
        if (current.currentScoreId !== target.id
            || scoreSourceHash(current.source) !== match.sourceHash) return;
        current.setCommunityPracticeScoreId(match.id, match.sourceHash);
        if (attachCommunityScoreToPracticeSessions(target.id, match.id)) {
          void import('../services/practiceSync')
            .then(({ syncPracticeCloud }) => syncPracticeCloud())
            .catch(() => undefined);
        }
      };
      const localHash = scoreSourceHash(target.source);
      const provided = readCommunityPracticeMatch(location.state);
      if (provided && provided.sourceHash === localHash) {
        applyCommunityMatch(provided);
      } else if (communityConfigured) {
        void findCommunityScoreBySourceHash(localHash, controller.signal)
          .then((entry) => {
            if (entry) applyCommunityMatch({ id: entry.id, sourceHash: localHash });
          })
          .catch(() => undefined);
      }
      return () => { cancelled = true; controller.abort(); };
    }
    if (currentRoute.kind === 'library') {
      const template = getLibraryScore(currentRoute.categoryId, currentRoute.scoreId);
      if (!template) {
        setRouteStatus({ phase: 'loading' });
        redirectInvalidId();
        return () => { cancelled = true; controller.abort(); };
      }
      if (!store.loadTemplate(template) || getState().source !== template.source) {
        setRouteStatus({ phase: 'error', message: scoreRouteText.saveError, retryable: true });
        return () => { cancelled = true; controller.abort(); };
      }
      setRouteStatus({ phase: 'ready' });
      return () => { cancelled = true; controller.abort(); };
    }
    setRouteStatus({ phase: 'loading' });
    void getCommunityScore(currentRoute.id, controller.signal)
      .then((entry) => {
        if (cancelled || controller.signal.aborted) return;
        if (!entry) {
          setRouteStatus({ phase: 'loading' });
          try {
            localStorage.setItem('hh-jianpu:active-library-tab', 'community');
          } catch {
            // 存储不可用时仅返回首页。
          }
          navigate('/', { replace: true, state: { notice: scoreRouteText.communityGone } });
          return;
        }
        const sourceHash = scoreSourceHash(entry.source);
        const local = findMyScoreBySourceHash(sourceHash);
        if (local) {
          navigate(myScorePath(local.id), {
            replace: true,
            state: { communityPracticeMatch: { id: entry.id, sourceHash } },
          });
          return;
        }
        if (!getState().loadSourceAsDraft(entry.source)) {
          setRouteStatus({ phase: 'error', message: scoreRouteText.saveError, retryable: true });
          return;
        }
        getState().setCommunityPracticeScoreId(entry.id, sourceHash);
        setCommunityTags(entry.tags ?? []);
        setCommunityTitle(entry.title);
        setRouteStatus({ phase: 'ready' });
      })
      .catch((error: unknown) => {
        if (cancelled || controller.signal.aborted) return;
        if (error instanceof Error && error.name === 'AbortError') return;
        setRouteStatus({ phase: 'error', message: scoreRouteText.communityLoadError, retryable: true });
      });
    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [location.pathname, location.state, routeReloadToken, navigate, getState]);

  const handleRouteRetry = () => {
    setRouteStatus({ phase: 'loading' });
    setRouteReloadToken(token => token + 1);
  };

  return { routeStatus, communityTags, communityTitle, handleRouteRetry };
}
