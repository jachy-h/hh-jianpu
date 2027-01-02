import React, { useEffect } from 'react';
import { BrowserRouter, Navigate, Outlet, Route, Routes } from 'react-router-dom';
import { useMStore } from './store';
import { Toast } from './ui';
import { TabBar } from './components/Chrome';
import { MStatusBanners } from './components/StatusBanners';
import { RouteAnalyticsObserver } from '../components/RouteAnalyticsObserver';
import { useSiteUsageStartup } from '../components/useSiteUsageStartup';
import { setProductPracticeSummarySource, syncProductPracticeSummary } from '../services/productAnalytics';
import { mPracticeSecondsForDay, toMAnalyticsPath } from './analytics';
import { initializeMPracticeCloudRuntime } from './practiceCloud';
import { initializeMCloudScoreRuntime } from './cloudScoreRuntime';
import { installMPullRefreshGuard } from './pullRefreshGuard';
import { subscribeLocalScoresChanged } from '../services/scoreEvents';
import { HomePage } from './pages/HomePage';
import { LibraryPage } from './pages/LibraryPage';
import { PracticePage } from './pages/PracticePage';
import { ProfilePage } from './pages/ProfilePage';
import { ScorePage } from './pages/ScorePage';
import { CommunityScorePage } from './pages/CommunityScorePage';
import { MetronomePage, OcrPage, ToolsPage, TunerPage } from './pages/ToolPages';
import { EditorPage } from './pages/EditorPage';

const TabLayout: React.FC = () => (
  <div className="m-tab-layout">
    <div className="m-tab-outlet"><Outlet /></div>
    <TabBar />
  </div>
);

export const MApp: React.FC = () => {
  const darkMode = useMStore(state => state.preferences.darkMode);
  const refreshMyScores = useMStore(state => state.refreshMyScores);
  const toast = useMStore(state => state.toast);
  const dismissToast = useMStore(state => state.dismissToast);

  useSiteUsageStartup();

  useEffect(() => {
    refreshMyScores();
    return subscribeLocalScoresChanged(() => {
      useMStore.getState().refreshMyScores();
    });
  }, [refreshMyScores]);

  useEffect(() => {
    setProductPracticeSummarySource(mPracticeSecondsForDay);
    syncProductPracticeSummary();
    return () => setProductPracticeSummarySource(undefined);
  }, []);

  useEffect(
    () => initializeMPracticeCloudRuntime(() => useMStore.getState().preferences.practiceHistory),
    [],
  );

  useEffect(() => {
    initializeMCloudScoreRuntime();
  }, []);

  useEffect(() => installMPullRefreshGuard(), []);

  useEffect(() => {
    document.documentElement.dataset.mTheme = darkMode ? 'dark' : 'light';
    document.documentElement.style.colorScheme = darkMode ? 'dark' : 'light';
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', darkMode ? '#1b2029' : '#ffffff');
  }, [darkMode]);

  return (
    <BrowserRouter basename="/m">
      <RouteAnalyticsObserver toAnalyticsPath={toMAnalyticsPath} />
      <div className="m-shell">
        <div className="m-app-frame">
          <Routes>
            <Route element={<TabLayout />}>
              <Route index element={<HomePage />} />
              <Route path="practice" element={<PracticePage />} />
              <Route path="tools" element={<ToolsPage />} />
              <Route path="library" element={<LibraryPage />} />
              <Route path="profile" element={<ProfilePage />} />
            </Route>
            <Route path="tools/ocr" element={<OcrPage />} />
            <Route path="tools/metronome" element={<MetronomePage />} />
            <Route path="tools/tuner" element={<TunerPage />} />
            <Route path="score/community/:communityId" element={<CommunityScorePage />} />
            <Route path="score/:id" element={<ScorePage />} />
            <Route path="editor" element={<EditorPage />} />
            <Route path="editor/:id" element={<EditorPage />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
          <MStatusBanners />
          <Toast toast={toast} onDismiss={dismissToast} />
        </div>
      </div>
    </BrowserRouter>
  );
};
