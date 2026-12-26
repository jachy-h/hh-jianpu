import React, { Suspense, lazy, useEffect } from 'react';
import { BrowserRouter, Routes, Route, Navigate, useLocation } from 'react-router-dom';
import MyScoresPage from './pages/MyScoresPage';
import WebUpdatePrompt from './components/WebUpdate/WebUpdatePrompt';
import PracticeMergePrompt from './components/CommunityScores/PracticeMergePrompt';
import LoadingState from './components/ui/LoadingState';
import { useStore } from './store/useStore';
import { sweepTimbreCache } from './services/timbreCache';
import { reconcileStorageOnStartup } from './services/myScores';
import { legacyEditPathToScore } from './services/scoreRoutes';
import { RouteMetadata } from './components/RouteMetadata';
import { scheduleIdleAfterPaint } from './utils/scheduleAfterPaint';
import { recordSiteUsageVisit, retryPendingSiteUsage } from './services/communityUsageStats';
import { listenForProductAnalytics, setProductAnalyticsRoute } from './services/productAnalytics';
import { listenForSiteAnalytics, recordSitePageView, retryPendingSiteAnalytics } from './services/siteAnalytics';
import { SOLFEGE_LAB_COPY, SOLFEGE_LAB_PATH } from './features/solfege-lab/config';
import { SINGING_COPY, SINGING_LAB_PATH } from './features/singing-lab/config';
import { CONFLICT_LAB_COPY, CONFLICT_LAB_PATH } from './features/conflict-lab/config';
import { ACCOMPANIMENT_PATH } from './features/accompaniment/config';

const EditorPage = lazy(() => import('./pages/EditorPage'));
const HelpPage = lazy(() => import('./pages/HelpPage'));
const ChangelogPage = lazy(() => import('./pages/ChangelogPage'));
const AccompanimentLabPage = lazy(() => import('./pages/AccompanimentLabPage'));
const LabsPage = lazy(() => import('./pages/LabsPage'));
const ComponentsLabPage = lazy(() => import('./pages/ComponentsLabPage'));
const RecognitionLabPage = lazy(() => import('./pages/RecognitionLabPage'));
const InstrumentFollowPage = lazy(() => import('./pages/InstrumentFollowPage'));
const TransposeLabPage = lazy(() => import('./pages/TransposeLabPage'));
const RecordingResultLabPage = lazy(() => import('./pages/RecordingResultLabPage'));
const ArtworkStudioLabPage = lazy(() => import('./pages/ArtworkStudioLabPage'));
const LayoutLabPage = lazy(() => import('./pages/LayoutLabPage'));
const BeatVisualizerLabPage = lazy(() => import('./pages/BeatVisualizerLabPage'));
const FolkLabPage = lazy(() => import('./pages/FolkLabPage'));
const TimbreLabPage = lazy(() => import('./pages/TimbreLabPage'));
const MusicSymbolLabPage = lazy(() => import('./pages/MusicSymbolLabPage'));
const ReadingPage = lazy(() => import('./pages/ReadingPage'));
const StaffLabPage = lazy(() => import('./pages/StaffLabPage'));
const SolfegeLabPage = lazy(() => import('./pages/SolfegeLabPage'));
const SingingLabPage = lazy(() => import('./pages/SingingLabPage'));
const ConflictLabPage = lazy(() => import('./pages/ConflictLabPage'));
const editorRoute = (
  <Suspense fallback={<LoadingState label="正在打开曲谱…" overlay />}>
    <EditorPage />
  </Suspense>
);

/** 旧 /edit 链接统一重定向到 /score，保留打开状态与查询参数。 */
const LegacyEditRedirect: React.FC = () => {
  const location = useLocation();
  const target = legacyEditPathToScore(location.pathname) ?? '/';
  return <Navigate to={{ pathname: target, search: location.search }} replace state={location.state} />;
};

const SiteAnalyticsObserver: React.FC = () => {
  const { pathname } = useLocation();
  useEffect(listenForSiteAnalytics, []);
  useEffect(() => { recordSitePageView(pathname); }, [pathname]);
  return null;
};

const ProductAnalyticsObserver: React.FC = () => {
  const { pathname } = useLocation();
  useEffect(listenForProductAnalytics, []);
  useEffect(() => setProductAnalyticsRoute(pathname), [pathname]);
  return null;
};

const App: React.FC = () => {
  // 首次成功打开站点只记一次访客统计；离线时下次联网再试，不阻塞页面。
  useEffect(() => {
    void recordSiteUsageVisit();
    retryPendingSiteUsage();
    retryPendingSiteAnalytics();
    const handleOnline = () => {
      retryPendingSiteUsage();
      retryPendingSiteAnalytics();
    };
    window.addEventListener('online', handleOnline);
    return () => window.removeEventListener('online', handleOnline);
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    const practice = import('./services/practiceSharing');
    void practice.then(module => module.observeCommunityPracticeAccount(controller.signal)).catch(() => undefined);
    const handleOnline = () => {
      void import('./services/practiceSync')
        .then(module => module.syncPracticeCloud())
        .catch(() => undefined);
    };
    window.addEventListener('online', handleOnline);
    return () => {
      controller.abort();
      window.removeEventListener('online', handleOnline);
    };
  }, []);

  useEffect(() => scheduleIdleAfterPaint(() => {
    void sweepTimbreCache(useStore.getState().instrumentId);
    // 共享目录是真相：启动后静默应用另一环境的合并、删除与练习记录。
    void reconcileStorageOnStartup()
      .then(() => {
        useStore.getState().refreshMyScores();
        return import('./services/practicePersonal')
          .then(module => module.refreshPersonalPracticeView())
          .then(() => import('./services/practiceSync'))
          .then(module => module.syncPracticeCloud());
      })
      .catch(() => undefined);
  }), []);

  return (
    <BrowserRouter>
      <RouteMetadata />
      <SiteAnalyticsObserver />
      <ProductAnalyticsObserver />
      <Routes>
        {/* 首页：我的谱子列表 */}
        <Route path="/" element={<MyScoresPage />} />

        {/* 编辑器：新建、我的谱子、曲谱库与社区直达链接 */}
        <Route path="/score" element={editorRoute} />
        <Route path="/score/*" element={editorRoute} />
        <Route path="/edit" element={<LegacyEditRedirect />} />
        <Route path="/edit/*" element={<LegacyEditRedirect />} />

        <Route path="/labs" element={<Suspense fallback={<div role="status">加载中…</div>}><LabsPage /></Suspense>} />
        <Route path={ACCOMPANIMENT_PATH} element={<Suspense fallback={<LoadingState label="正在打开一键伴奏…" />}><AccompanimentLabPage /></Suspense>} />
        <Route path="/labs/reading" element={<Suspense fallback={<LoadingState label="正在打开视谱练习…" />}><ReadingPage /></Suspense>} />
        <Route path="/labs/staff" element={<Suspense fallback={<LoadingState label="正在打开五线谱…" />}><StaffLabPage /></Suspense>} />
        <Route path={SOLFEGE_LAB_PATH} element={<Suspense fallback={<LoadingState label={SOLFEGE_LAB_COPY.loading} />}><SolfegeLabPage /></Suspense>} />
        <Route path={SINGING_LAB_PATH} element={<Suspense fallback={<LoadingState label={SINGING_COPY.loading} />}><SingingLabPage /></Suspense>} />
        <Route path={CONFLICT_LAB_PATH} element={<Suspense fallback={<LoadingState label={CONFLICT_LAB_COPY.loading} />}><ConflictLabPage /></Suspense>} />
        <Route path="/labs/folk" element={<Suspense fallback={<LoadingState label="正在打开民乐符号…" />}><FolkLabPage /></Suspense>} />
        <Route path="/labs/timbres" element={<Suspense fallback={<div>加载中…</div>}><TimbreLabPage /></Suspense>} />
        <Route path="/labs/recognition" element={<Suspense fallback={<div>加载中…</div>}><RecognitionLabPage /></Suspense>} />
        <Route path="/labs/harmonica" element={<Navigate to="/labs/instruments" replace />} />
        <Route path="/labs/instruments" element={<Suspense fallback={<div>加载中…</div>}><InstrumentFollowPage /></Suspense>} />
        <Route path="/labs/transpose" element={<Suspense fallback={<div>加载中…</div>}><TransposeLabPage /></Suspense>} />
        <Route path="/labs/recording-result" element={<Suspense fallback={<div role="status">加载中…</div>}><RecordingResultLabPage /></Suspense>} />
        <Route path="/labs/artwork-studio" element={<Suspense fallback={<div role="status">加载中…</div>}><ArtworkStudioLabPage /></Suspense>} />
        <Route path="/labs/layout" element={<Suspense fallback={<div>加载中…</div>}><LayoutLabPage /></Suspense>} />
        <Route path="/lab/beat-visualizer" element={<Navigate to="/labs/beat-visualizer" replace />} />
        <Route path="/labs/beat-visualizer" element={<Suspense fallback={<div>加载中…</div>}><BeatVisualizerLabPage /></Suspense>} />

        <Route path="/labs/music-symbol" element={<Suspense fallback={<div>加载中…</div>}><MusicSymbolLabPage /></Suspense>} />
        <Route path="/labs/components" element={<Suspense fallback={<LoadingState label="正在打开全局组件…" />}><ComponentsLabPage /></Suspense>} />

        {/* 帮助页 */}
        <Route path="/help" element={<Suspense fallback={<div role="status">加载中…</div>}><HelpPage /></Suspense>} />

        {/* 更新日志 */}
        <Route path="/changelog" element={<Suspense fallback={<div role="status">加载中…</div>}><ChangelogPage /></Suspense>} />

        {/* 其他路由重定向到首页 */}
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
      <PracticeMergePrompt />
      <WebUpdatePrompt />
    </BrowserRouter>
  );
};

export default App;
