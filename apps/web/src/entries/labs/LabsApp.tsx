import React, { Suspense, lazy } from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import LoadingState from '../../components/ui/LoadingState';
import { AppOverlays, AppRouteRuntime } from '../../components/AppRuntime';
import { useAppRuntimeEffects } from '../../components/useAppRuntimeEffects';
import { SOLFEGE_LAB_PATH } from '../../features/solfege-lab/config';
import { SINGING_LAB_PATH } from '../../features/singing-lab/config';
import { CONFLICT_LAB_PATH } from '../../features/conflict-lab/config';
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
const RecordingEnhancementLabPage = lazy(() => import('../../pages/RecordingEnhancementLabPage'));
const VideoLabPage = lazy(() => import('../../pages/VideoLabPage'));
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
        <Route path="/labs" element={<Suspense fallback={<LoadingState overlay />}><LabsPage /></Suspense>} />
        <Route path={ACCOMPANIMENT_PATH} element={<Suspense fallback={<LoadingState overlay />}><AccompanimentLabPage /></Suspense>} />
        <Route path="/labs/recording-enhancement" element={<Suspense fallback={<LoadingState overlay />}><RecordingEnhancementLabPage /></Suspense>} />
        <Route path="/labs/video" element={<Suspense fallback={<LoadingState overlay />}><VideoLabPage /></Suspense>} />
        <Route path="/labs/reading" element={<Suspense fallback={<LoadingState overlay />}><ReadingPage /></Suspense>} />
        <Route path="/labs/staff" element={<Suspense fallback={<LoadingState overlay />}><StaffLabPage /></Suspense>} />
        <Route path={SOLFEGE_LAB_PATH} element={<Suspense fallback={<LoadingState overlay />}><SolfegeLabPage /></Suspense>} />
        <Route path={SINGING_LAB_PATH} element={<Suspense fallback={<LoadingState overlay />}><SingingLabPage /></Suspense>} />
        <Route path={CONFLICT_LAB_PATH} element={<Suspense fallback={<LoadingState overlay />}><ConflictLabPage /></Suspense>} />
        <Route path="/labs/folk" element={<Suspense fallback={<LoadingState overlay />}><FolkLabPage /></Suspense>} />
        <Route path="/labs/timbres" element={<Suspense fallback={<LoadingState overlay />}><TimbreLabPage /></Suspense>} />
        <Route path="/labs/recognition" element={<Suspense fallback={<LoadingState overlay />}><RecognitionLabPage /></Suspense>} />
        <Route path="/labs/harmonica" element={<Navigate to="/labs/instruments" replace />} />
        <Route path="/labs/instruments" element={<Suspense fallback={<LoadingState overlay />}><InstrumentFollowPage /></Suspense>} />
        <Route path="/labs/transpose" element={<Suspense fallback={<LoadingState overlay />}><TransposeLabPage /></Suspense>} />
        <Route path="/labs/recording-result" element={<Suspense fallback={<LoadingState overlay />}><RecordingResultLabPage /></Suspense>} />
        <Route path="/labs/artwork-studio" element={<Suspense fallback={<LoadingState overlay />}><ArtworkStudioLabPage /></Suspense>} />
        <Route path="/labs/layout" element={<Suspense fallback={<LoadingState overlay />}><LayoutLabPage /></Suspense>} />
        <Route path="/lab/beat-visualizer" element={<Navigate to="/labs/beat-visualizer" replace />} />
        <Route path="/labs/beat-visualizer" element={<Suspense fallback={<LoadingState overlay />}><BeatVisualizerLabPage /></Suspense>} />
        <Route path="/labs/music-symbol" element={<Suspense fallback={<LoadingState overlay />}><MusicSymbolLabPage /></Suspense>} />
        <Route path="/labs/components" element={<Suspense fallback={<LoadingState overlay />}><ComponentsLabPage /></Suspense>} />

        {/* 实验室模块内的未知地址回到实验室画廊，不加载主应用 */}
        <Route path="*" element={<Navigate to="/labs" replace />} />
      </Routes>
      <AppOverlays />
    </BrowserRouter>
  );
};

export default LabsApp;
