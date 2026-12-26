import React, { Suspense, lazy } from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import LoadingState from '../../components/ui/LoadingState';
import { AppOverlays, AppRouteRuntime } from '../../components/AppRuntime';
import { useAppRuntimeEffects } from '../../components/useAppRuntimeEffects';
import { SOLFEGE_LAB_COPY, SOLFEGE_LAB_PATH } from '../../features/solfege-lab/config';
import { SINGING_COPY, SINGING_LAB_PATH } from '../../features/singing-lab/config';
import { CONFLICT_LAB_COPY, CONFLICT_LAB_PATH } from '../../features/conflict-lab/config';
import { ACCOMPANIMENT_PATH } from '../../features/accompaniment/config';

const AccompanimentLabPage = lazy(() => import('../../pages/AccompanimentLabPage'));
const LabsPage = lazy(() => import('../../pages/LabsPage'));
const ComponentsLabPage = lazy(() => import('../../pages/ComponentsLabPage'));
const RecognitionLabPage = lazy(() => import('../../pages/RecognitionLabPage'));
const InstrumentFollowPage = lazy(() => import('../../pages/InstrumentFollowPage'));
const TransposeLabPage = lazy(() => import('../../pages/TransposeLabPage'));
const RecordingResultLabPage = lazy(() => import('../../pages/RecordingResultLabPage'));
const ArtworkStudioLabPage = lazy(() => import('../../pages/ArtworkStudioLabPage'));
const LayoutLabPage = lazy(() => import('../../pages/LayoutLabPage'));
const BeatVisualizerLabPage = lazy(() => import('../../pages/BeatVisualizerLabPage'));
const FolkLabPage = lazy(() => import('../../pages/FolkLabPage'));
const TimbreLabPage = lazy(() => import('../../pages/TimbreLabPage'));
const MusicSymbolLabPage = lazy(() => import('../../pages/MusicSymbolLabPage'));
const ReadingPage = lazy(() => import('../../pages/ReadingPage'));
const StaffLabPage = lazy(() => import('../../pages/StaffLabPage'));
const SolfegeLabPage = lazy(() => import('../../pages/SolfegeLabPage'));
const SingingLabPage = lazy(() => import('../../pages/SingingLabPage'));
const ConflictLabPage = lazy(() => import('../../pages/ConflictLabPage'));

const LabsApp: React.FC = () => {
  useAppRuntimeEffects();

  return (
    <BrowserRouter>
      <AppRouteRuntime />
      <Routes>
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

        {/* 实验室模块内的未知地址回到实验室画廊，不加载主应用 */}
        <Route path="*" element={<Navigate to="/labs" replace />} />
      </Routes>
      <AppOverlays />
    </BrowserRouter>
  );
};

export default LabsApp;
