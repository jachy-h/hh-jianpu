import React, { Suspense, lazy, useLayoutEffect, useRef } from 'react';
import { BrowserRouter, Routes, Route, Navigate, Outlet, useLocation, useMatch, useNavigate } from 'react-router-dom';
import LoadingState from '../../components/ui/LoadingState';
import { AppOverlays, AppRouteRuntime } from '../../components/AppRuntime';
import { useAppRuntimeEffects } from '../../components/useAppRuntimeEffects';
import { SOLFEGE_LAB_PATH } from '../../features/solfege-lab/config';
import { SINGING_LAB_PATH } from '../../features/singing-lab/config';
import { CONFLICT_LAB_PATH } from '../../features/conflict-lab/config';
import { ACCOMPANIMENT_PATH } from '../../features/accompaniment/config';

import { isMelodyLabEditorEntry, MELODY_LAB_PATH } from '../../features/melody-lab/editorEntry';

const EditorPage = lazy(() => import('../../pages/EditorPage'));
const AccompanimentLabPage = lazy(() => import('../../pages/AccompanimentLabPage'));
const LabsPage = lazy(() => import('../../pages/LabsPage'));
const MelodyLabPage = lazy(() => import('../../pages/MelodyLabPage'));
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

/** 编辑草稿期间保留听音扒谱的组件及其本地文件、原音和识别结果。 */
const MelodyWorkspace: React.FC = () => {
  const editing = useMatch('/score/:id') !== null;
  const { state } = useLocation();
  const scrollBeforeEditing = useRef<number>();
  useLayoutEffect(() => {
    if (editing) {
      const scrollY = (state as { melodyLabScrollY?: number } | null)?.melodyLabScrollY;
      if (typeof scrollY === 'number') scrollBeforeEditing.current = scrollY;
    } else if (scrollBeforeEditing.current !== undefined) {
      window.scrollTo(0, scrollBeforeEditing.current);
      scrollBeforeEditing.current = undefined;
    }
  }, [editing, state]);

  return (
    <>
      <div hidden={editing}>
        <Suspense fallback={<LoadingState overlay />}><MelodyLabPage /></Suspense>
      </div>
      <Outlet />
    </>
  );
};

const MelodyDraftEditor: React.FC = () => {
  const location = useLocation();
  const navigate = useNavigate();
  if (!isMelodyLabEditorEntry(location.search)) return <Navigate to="/labs" replace />;
  return (
    <Suspense fallback={<LoadingState overlay />}>
      <EditorPage onReturnToMelodyLab={() => navigate(-1)} />
    </Suspense>
  );
};

const LabsApp: React.FC = () => {
  useAppRuntimeEffects();

  return (
    <BrowserRouter>
      <AppRouteRuntime />
      <Routes>
        <Route path="/labs" element={<Suspense fallback={<LoadingState overlay />}><LabsPage /></Suspense>} />
        <Route path={ACCOMPANIMENT_PATH} element={<Suspense fallback={<LoadingState overlay />}><AccompanimentLabPage /></Suspense>} />
        <Route path="/labs/reading" element={<Suspense fallback={<LoadingState overlay />}><ReadingPage /></Suspense>} />
        <Route path="/labs/staff" element={<Suspense fallback={<LoadingState overlay />}><StaffLabPage /></Suspense>} />
        <Route path={SOLFEGE_LAB_PATH} element={<Suspense fallback={<LoadingState overlay />}><SolfegeLabPage /></Suspense>} />
        <Route path={SINGING_LAB_PATH} element={<Suspense fallback={<LoadingState overlay />}><SingingLabPage /></Suspense>} />
        <Route path={CONFLICT_LAB_PATH} element={<Suspense fallback={<LoadingState overlay />}><ConflictLabPage /></Suspense>} />
        <Route path="/labs/folk" element={<Suspense fallback={<LoadingState overlay />}><FolkLabPage /></Suspense>} />
        <Route path="/labs/timbres" element={<Suspense fallback={<LoadingState overlay />}><TimbreLabPage /></Suspense>} />
        <Route element={<MelodyWorkspace />}>
          <Route path={MELODY_LAB_PATH} element={null} />
          <Route path="/score/:id" element={<MelodyDraftEditor />} />
        </Route>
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

        {/* 实验室模块内的未知地址回到实验室画廊，不加载主应用 */}
        <Route path="*" element={<Navigate to="/labs" replace />} />
      </Routes>
      <AppOverlays />
    </BrowserRouter>
  );
};

export default LabsApp;
