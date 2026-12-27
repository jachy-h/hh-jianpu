import { useLayoutEffect, useState, type Dispatch, type SetStateAction } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { scoreRouteText } from '../scoreRouteConfig';
import { communityConfigured, findCommunityScoreBySourceHash, getCommunityScore } from '../services/communityScores';
import { communityPracticeLinkForScore } from '../services/communityScoreLink';
import {
  practiceBindingForLocalScore,
  refreshCommunityLinkedScore,
  resolveCommunityScoreOpen,
} from '../services/communityScoreSync';
import { findMyScore, setScoreCommunityLink } from '../services/myScores';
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

export interface CommunityRouteNotice {
  readonly kind: 'updated' | 'removed';
  readonly message: string;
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

/** 加载编辑页路由对应的曲谱，处理社区匹配、自动保存与订阅自动更新。 */
export function useEditorScoreRoute(getState: typeof useStore.getState) {
  const location = useLocation();
  const navigate = useNavigate();
  const [routeStatus, setRouteStatus] = useState<RouteStatus>(() => initialRouteStatus(location.pathname, getState));
  const [communityTags, setCommunityTags] = useState<readonly string[]>([]);
  const [communityTitle, setCommunityTitle] = useState<string | null>(null);
  const [communityNotice, setCommunityNotice] = useState<CommunityRouteNotice | null>(null);
  const [routeReloadToken, setRouteReloadToken] = useState(0);

  // 根据 /score 路由解析曲谱来源；直达 URL 刷新后也能恢复对应曲谱。
  useScoreRouteEffect(location.pathname, location.state, routeReloadToken, navigate, getState,
    setRouteStatus, setCommunityTags, setCommunityTitle, setCommunityNotice);

  const handleRouteRetry = () => {
    setRouteStatus({ phase: 'loading' });
    setRouteReloadToken(token => token + 1);
  };

  const handleDetachCommunity = () => {
    const currentId = getState().currentScoreId;
    if (!currentId) return;
    setScoreCommunityLink(currentId, null);
    const current = getState();
    current.setCommunityPracticeScoreId(null);
    current.refreshMyScores();
    setCommunityNotice(null);
    setCommunityTags([]);
    setCommunityTitle(null);
  };

  return { routeStatus, communityTags, communityTitle, communityNotice, handleRouteRetry, handleDetachCommunity };
}

function useScoreRouteEffect(
  pathname: string,
  locationState: unknown,
  routeReloadToken: number,
  navigate: ReturnType<typeof useNavigate>,
  getState: typeof useStore.getState,
  setRouteStatus: Dispatch<SetStateAction<RouteStatus>>,
  setCommunityTags: Dispatch<SetStateAction<readonly string[]>>,
  setCommunityTitle: Dispatch<SetStateAction<string | null>>,
  setCommunityNotice: Dispatch<SetStateAction<CommunityRouteNotice | null>>,
) {
  useLayoutEffect(() => {
    const currentRoute = parseScoreRoute(pathname);
    let cancelled = false;
    const controller = new AbortController();
    setCommunityTags(current => current.length === 0 ? current : []);
    setCommunityTitle(current => current === null ? current : null);
    setCommunityNotice(null);
    const store = getState();
    // 先清空社区练习来源；命中本地/社区等价曲谱后再按源码哈希或持久关联重新绑定。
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
      if (state.currentScoreId !== target.id || state.source !== target.source) {
        state.loadMyScore(currentRoute.id);
        if (getState().currentScoreId !== target.id) {
          setRouteStatus({ phase: 'error', message: scoreRouteText.saveError, retryable: true });
          return () => { cancelled = true; controller.abort(); };
        }
      }
      if (target.id !== currentRoute.id) {
        navigate(myScorePath(target.id), { replace: true, state: locationState });
        return () => { cancelled = true; controller.abort(); };
      }
      setRouteStatus({ phase: 'ready' });

      const bindPractice = (match: CommunityPracticeMatch) => {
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

      if (target.community && target.community.role !== 'fork') {
        const binding = practiceBindingForLocalScore(target);
        if (binding) bindPractice(binding);
      } else if (!target.community) {
        const localHash = scoreSourceHash(target.source);
        const provided = readCommunityPracticeMatch(locationState);
        if (provided && provided.sourceHash === localHash) {
          bindPractice(provided);
        } else if (communityConfigured) {
          void findCommunityScoreBySourceHash(localHash, controller.signal)
            .then((entry) => {
              if (entry) bindPractice({ id: entry.id, sourceHash: localHash });
            })
            .catch(() => undefined);
        }
      }

      // 订阅副本加载时后台检查社区更新；先展示本地副本，不阻塞播放。
      if (target.community?.role === 'subscriber' && communityConfigured) {
        void refreshCommunityLinkedScore(target.id, { signal: controller.signal })
          .then((result) => {
            if (cancelled || controller.signal.aborted) return;
            if (result.status === 'updated') {
              const current = getState();
              setCommunityTags(result.entry.tags ?? []);
              setCommunityTitle(result.entry.title);
              setCommunityNotice({
                kind: 'updated',
                message: scoreRouteText.communityUpdated(result.entry.version),
              });
              if (current.currentScoreId === target.id && current.playbackStatus === 'idle') {
                current.loadMyScore(target.id);
              } else {
                current.refreshMyScores();
              }
            } else if (result.status === 'removed') {
              setCommunityNotice({ kind: 'removed', message: scoreRouteText.communityRemoved });
            } else if (result.status === 'forked') {
              getState().refreshMyScores();
            }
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
        const resolved = resolveCommunityScoreOpen(entry);
        const local = findMyScore(resolved.localId);
        if (!local) {
          setRouteStatus({ phase: 'error', message: scoreRouteText.saveError, retryable: true });
          return;
        }
        const binding = communityPracticeLinkForScore(local);
        navigate(myScorePath(local.id), {
          replace: true,
          state: {
            communityPracticeMatch: {
              id: binding?.scoreId ?? entry.id,
              sourceHash: binding?.sourceHash ?? scoreSourceHash(local.source),
            },
          },
        });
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
  }, [pathname, locationState, routeReloadToken, navigate, getState,
    setRouteStatus, setCommunityTags, setCommunityTitle, setCommunityNotice]);
}
