import React, { Suspense, lazy } from 'react';
import { BrowserRouter, Routes, Route, Navigate, useLocation } from 'react-router-dom';
import MyScoresPage from './pages/MyScoresPage';
import LoadingState from './components/ui/LoadingState';
import { legacyEditPathToScore } from './services/scoreRoutes';
import { AppOverlays, AppRouteRuntime } from './components/AppRuntime';
import { useAppRuntimeEffects } from './components/useAppRuntimeEffects';

const EditorPage = lazy(() => import('./pages/EditorPage'));
const HelpPage = lazy(() => import('./pages/HelpPage'));
const ChangelogPage = lazy(() => import('./pages/ChangelogPage'));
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

const App: React.FC = () => {
  useAppRuntimeEffects();

  return (
    <BrowserRouter>
      <AppRouteRuntime />
      <Routes>
        {/* 首页：我的谱子列表 */}
        <Route path="/" element={<MyScoresPage />} />

        {/* 编辑器：新建、我的谱子、曲谱库与社区直达链接 */}
        <Route path="/score" element={editorRoute} />
        <Route path="/score/*" element={editorRoute} />
        <Route path="/edit" element={<LegacyEditRedirect />} />
        <Route path="/edit/*" element={<LegacyEditRedirect />} />

        {/* 帮助页 */}
        <Route path="/help" element={<Suspense fallback={<div role="status">加载中…</div>}><HelpPage /></Suspense>} />

        {/* 更新日志 */}
        <Route path="/changelog" element={<Suspense fallback={<div role="status">加载中…</div>}><ChangelogPage /></Suspense>} />

        {/* 其他路由重定向到首页 */}
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
      <AppOverlays />
    </BrowserRouter>
  );
};

export default App;
