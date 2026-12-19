import { Button } from '../components/ui/shadcn';
import { useScoreSourceSync } from '../hooks/useScoreSourceSync';
import { getScoreVoices } from '@hh-jianpu/core';
import React, { lazy, Suspense, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useStore } from '../store/useStore';
import ScoreView from '../components/ScoreView/ScoreView';
import PlayerBar from '../components/Player/PlayerBar';
import type { RecordingControlHandle } from '../components/Player/RecordingControl';
import Metronome from '../components/Player/Metronome';
import { getPitchOverlayStore } from '../services/pitchOverlay';
import { ResizablePanels } from '../components/ResizablePanels';
import { ImageImportButton } from '../components/ImageImport/ImageImportButton';
import { clipboardImageFile } from '../components/ImageImport/clipboardImage';
import { FloatingScoreImage } from '../components/FloatingScoreImage/FloatingScoreImage';
import { ShareCardButton } from '../components/ShareCard/ShareCardButton';
import TopBar from '../components/Layout/TopBar';
import TopBarActionButton from '../components/Layout/TopBarActionButton';
import DirectoryPermissionHint from '../components/ui/DirectoryPermissionHint';
import LoadingDialog from '../components/ui/LoadingDialog';
import LoadingState from '../components/ui/LoadingState';
import { useIsMobile } from '../hooks/useIsMobile';
import { useWakeLock } from '../hooks/useWakeLock';
import { loadFollowMode, loadSheetMode, saveFollowMode, saveSheetMode, type FollowMode, type SheetMode } from '../services/playbackPreferences';
import { readStaffModel, type StaffModel } from '../features/staff-view/model';
import { STAFF_SHEET_COPY } from '../features/staff-view/formal';
import { getLibraryScore } from '../services/scoreLibrary';
import {
  communityConfigured, findCommunityScoreBySourceHash, getCommunityScore,
} from '../services/communityScores';
import CommunityTagList from '../components/CommunityScores/CommunityTagList';
import { myScorePath, parseScoreRoute } from '../services/scoreRoutes';
import { scoreRouteText } from '../scoreRouteConfig';
import { entryFocusTarget, focusPlaybackArea } from '../services/playbackFocus';
import {
  findMyScore, findMyScoreBySourceHash, getFilesystemSyncState, reauthorizeFilesystemSync,
  retryFilesystemSync, subscribeFilesystemSync, type FilesystemSyncState,
} from '../services/myScores';
import { attachCommunityScoreToPracticeSessions } from '../services/practiceSessions';
import { scoreSourceHash } from '../services/scoreHash';
import { scheduleIdleAfterPaint } from '../utils/scheduleAfterPaint';

const Editor = lazy(() => import('../components/Editor/Editor'));
const ImageImportModal = lazy(() => import('../components/ImageImport/ImageImportModal').then(module => ({ default: module.ImageImportModal })));
const ShareCardModal = lazy(() => import('../components/ShareCard/ShareCardModal').then(module => ({ default: module.ShareCardModal })));

const readPlaybackPosition = () => useStore.getState().player.getPlaybackPosition();

const PREVIEW_CONTROL_SELECTOR = [
  'button', 'a[href]', 'input', 'select', 'textarea', 'summary', '[tabindex]',
  '[contenteditable]', '[role="button"]', '[role="link"]', '[role="dialog"]',
].join(', ');

const PencilIcon: React.FC = () => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M12 20h9" />
    <path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z" />
  </svg>
);

const CheckIcon: React.FC = () => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="m5 13 4 4L19 7" />
  </svg>
);

type RouteStatus =
  | { readonly phase: 'ready' }
  | { readonly phase: 'loading' }
  | { readonly phase: 'error'; readonly message: string; readonly retryable: boolean };

/** 五线谱组件或 VexFlow 分包加载失败时回退到简谱，不中断整页。 */
class StaffLoadBoundary extends React.Component<
  { readonly onError: () => void; readonly children: React.ReactNode },
  { readonly failed: boolean }
> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch() {
    this.props.onError();
  }

  render() {
    return this.state.failed ? null : this.props.children;
  }
}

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

function initialRouteStatus(pathname: string): RouteStatus {
  const route = parseScoreRoute(pathname);
  if (route.kind === 'new') return { phase: 'ready' };
  if (route.kind === 'local') {
    const target = findMyScore(route.id);
    return target && useStore.getState().currentScoreId === target.id
      ? { phase: 'ready' }
      : { phase: 'loading' };
  }
  return { phase: 'loading' };
}

const EditorPage: React.FC = () => {
  const location = useLocation();
  const navigate = useNavigate();
  const openEditor = (location.state as { openEditor?: boolean } | null)?.openEditor === true;
  const isMobile = useIsMobile();
  const [mobileView, setMobileView] = useState<'read' | 'edit'>(openEditor ? 'edit' : 'read');
  const [routeStatus, setRouteStatus] = useState<RouteStatus>(() => initialRouteStatus(location.pathname));
  const [communityTags, setCommunityTags] = useState<readonly string[]>([]);
  const [communityTitle, setCommunityTitle] = useState<string | null>(null);
  const [routeReloadToken, setRouteReloadToken] = useState(0);
  const [mobileChromeVisible, setMobileChromeVisible] = useState(true);
  const [currentMeasure, setCurrentMeasure] = useState(0);
  const [followMode, setFollowMode] = useState<FollowMode>(loadFollowMode);

  const {
    source,
    setSource,
    score,
    parseErrors,
    playbackStatus,
    playbackError,
    instrumentId,
    instrumentProgress,
    isUsingFallbackInstrument,
    preloadInstrument,
    setInstrument,
    currentNoteIndex,
    activeNoteIndices,
    mutedVoices,
    setVoiceMuted,
    tempo,
    practiceSpeed,
    setPracticeSpeed,
    metronomeEnabled,
    setMetronomeEnabled,
    isLoading,
    isAutoSaving,
    saveStatus,
    saveError,
    duplicateScore,
    forceSave,
    retrySave,
    setTempo,
    play,
    pause,
    stop,
    playDelay,
    countdownValue,
    isMetronomeActive,
    setPlayDelay,
    lastSavedAt,
    saveAsNewScore,
    noteFontSize,
    setNoteFontSize,
    loopSelection,
    loopModeActive,
    toggleLoopMode,
    startLoopAt,
    selectLoopMeasure,
    clearLoopSelection,
  } = useStore();

  const [isImageImportOpen, setIsImageImportOpen] = useState(false);
  const [pastedImage, setPastedImage] = useState<File | null>(null);
  const [importedImage, setImportedImage] = useState<{ url: string; name: string } | null>(null);
  const [importedImageCollapsed, setImportedImageCollapsed] = useState(false);
  const [isShareCardOpen, setIsShareCardOpen] = useState<boolean | null>(null);
  const [isEditorFocused, setIsEditorFocused] = useState(false);
  const [isPlaybackFocused, setIsPlaybackFocused] = useState(false);
  const [isWindowFocused, setIsWindowFocused] = useState(() => typeof document !== 'undefined' && document.hasFocus());
  const [isControlPinned] = useState(true);
  const [isEditorPanelCollapsed, setIsEditorPanelCollapsed] = useState<boolean | null>(null);
  const [editorFocusRequest, setEditorFocusRequest] = useState(0);
  const pendingEntryFocusRef = useRef(true);
  const sync = useScoreSourceSync(score, source);
  const [respectSourceLineBreaks, setRespectSourceLineBreaks] = useState(true);
  const [layoutMode, setLayoutMode] = useState<'natural' | 'aligned' | 'time'>('natural');
  const [sheetMode, setSheetMode] = useState<SheetMode>(loadSheetMode);
  const [staffCompare, setStaffCompare] = useState(false);
  const [staffReadyModel, setStaffReadyModel] = useState<StaffModel | null>(null);
  const [staffFailedModel, setStaffFailedModel] = useState<StaffModel | null>(null);
  const [staffAttempt, setStaffAttempt] = useState(0);
  const [browseMeasure, setBrowseMeasure] = useState<number | null>(null);
  const [sheetLocate, setSheetLocate] = useState<{ measure: number; token: number } | null>(null);
  const locateTokenRef = useRef(0);
  const previousEditorScroll = useRef<number | undefined>(undefined);
  const StaffPlaybackView = useMemo(() => {
    // 重试时创建新的 lazy 实例，避免复用已缓存的加载失败结果。
    void staffAttempt;
    return lazy(() => import('../features/staff-view/StaffPlaybackView'));
  }, [staffAttempt]);

  const [filesystemSync, setFilesystemSync] = useState<FilesystemSyncState>(getFilesystemSyncState());
  const playButtonRef = useRef<HTMLButtonElement>(null);
  const recordingControlRef = useRef<RecordingControlHandle>(null);
  const pitchOverlay = getPitchOverlayStore();
  // 供全局 paste 监听判断识图弹窗是否已打开，避免重复接管粘贴。
  const imageImportOpenRef = useRef(isImageImportOpen);
  imageImportOpenRef.current = isImageImportOpen;

  useEffect(() => subscribeFilesystemSync(setFilesystemSync), []);

  // 编辑页直接粘贴图片：打开识图弹窗并载入预览；其他弹窗打开时不接管。
  useEffect(() => {
    const handlePaste = (event: ClipboardEvent) => {
      if (imageImportOpenRef.current || document.querySelector('dialog[open], [role="dialog"][aria-modal="true"]')) return;
      const file = clipboardImageFile(event.clipboardData);
      if (!file) return;
      event.preventDefault();
      setPastedImage(file);
      setIsImageImportOpen(true);
    };
    window.addEventListener('paste', handlePaste);
    return () => window.removeEventListener('paste', handlePaste);
  }, []);

  // 识别原图只在本次编辑会话里保留，替换或离开页面时释放。
  useEffect(() => () => {
    if (importedImage) URL.revokeObjectURL(importedImage.url);
  }, [importedImage]);

  useEffect(() => {
    if (!isMobile || mobileView === 'read') {
      return scheduleIdleAfterPaint(() => void preloadInstrument());
    }
  }, [instrumentId, isMobile, mobileView, preloadInstrument]);

  // 根据 /score 路由解析曲谱来源；直达 URL 刷新后也能恢复对应曲谱。
  useLayoutEffect(() => {
    const currentRoute = parseScoreRoute(location.pathname);
    let cancelled = false;
    const controller = new AbortController();
    setCommunityTags(current => current.length === 0 ? current : []);
    setCommunityTitle(current => current === null ? current : null);
    const store = useStore.getState();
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
      const state = useStore.getState();
      if (state.currentScoreId !== target.id) {
        state.loadMyScore(currentRoute.id);
        if (useStore.getState().currentScoreId !== target.id) {
          setRouteStatus({ phase: 'error', message: scoreRouteText.saveError, retryable: true });
          return () => { cancelled = true; controller.abort(); };
        }
      }
      setRouteStatus({ phase: 'ready' });

      const applyCommunityMatch = (match: CommunityPracticeMatch) => {
        if (cancelled) return;
        const current = useStore.getState();
        if (current.currentScoreId !== target.id
            || scoreSourceHash(current.source) !== match.sourceHash) return;
        current.setCommunityPracticeScoreId(match.id, match.sourceHash);
        if (attachCommunityScoreToPracticeSessions(target.id, match.id)) {
          void import('../services/practiceSharing')
            .then(({ syncSharedPracticeIfEnabled }) => syncSharedPracticeIfEnabled())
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
      if (!getLibraryScore(currentRoute.categoryId, currentRoute.scoreId)) {
        setRouteStatus({ phase: 'loading' });
        redirectInvalidId();
        return () => { cancelled = true; controller.abort(); };
      }
      if (!useStore.getState().loadLibraryScore(currentRoute.categoryId, currentRoute.scoreId)) {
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
        if (!useStore.getState().loadSourceAsDraft(entry.source)) {
          setRouteStatus({ phase: 'error', message: scoreRouteText.saveError, retryable: true });
          return;
        }
        useStore.getState().setCommunityPracticeScoreId(entry.id, sourceHash);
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
  }, [location.pathname, location.state, routeReloadToken, navigate]);

  useEffect(() => {
    setBrowseMeasure(null);
    setSheetLocate(null);
  }, [location.pathname]);

  useEffect(() => () => { useStore.getState().stop(); }, []);

  useEffect(() => {
    const handleWindowFocus = () => setIsWindowFocused(true);
    const handleWindowBlur = () => setIsWindowFocused(false);
    window.addEventListener('focus', handleWindowFocus);
    window.addEventListener('blur', handleWindowBlur);
    return () => {
      window.removeEventListener('focus', handleWindowFocus);
      window.removeEventListener('blur', handleWindowBlur);
    };
  }, []);

  const handlePlaybackAreaClick = (event: React.MouseEvent<HTMLElement>) => {
    const { currentTarget, target } = event;
    if (!(target instanceof Element) || !currentTarget.contains(target) || event.defaultPrevented) return;
    if (target.closest(PREVIEW_CONTROL_SELECTOR) === currentTarget) {
      currentTarget.focus({ preventScroll: true });
    }
  };

  const handlePlaybackAreaRef = useCallback((area: HTMLElement | null) => {
    if (!area) setIsPlaybackFocused(false);
  }, []);

  const handlePlaybackAreaKeyDown = (event: React.KeyboardEvent<HTMLElement>) => {
    if (event.target !== event.currentTarget || event.defaultPrevented ||
        event.nativeEvent.isComposing || event.nativeEvent.keyCode === 229 ||
        event.altKey || event.ctrlKey || event.metaKey || event.shiftKey ||
        document.querySelector('dialog[open], [role="dialog"][aria-modal="true"]')) return;

    if (event.key === ' ') {
      event.preventDefault();
      if (!event.repeat) playButtonRef.current?.click();
    } else if (event.key === 'Enter' && !event.repeat) {
      event.preventDefault();
      recordingControlRef.current?.start();
    }
  };

  // 路由或断点变化时回到读谱态；用户手动切换编辑不会被打断。
  useEffect(() => {
    if (isMobile) setMobileView(openEditor ? 'edit' : 'read');
  }, [location.pathname, isMobile, openEditor]);

  // 每次进入 /score（含切换到另一首曲谱）重新决定默认焦点。
  useEffect(() => {
    pendingEntryFocusRef.current = true;
  }, [location.pathname]);

  // 进入 /score：编辑区折叠则聚焦播放区，否则聚焦编辑区；每次进入只执行一次。
  useEffect(() => {
    if (routeStatus.phase !== 'ready' || !score || !pendingEntryFocusRef.current) return;
    if (isMobile && mobileView !== (openEditor ? 'edit' : 'read')) return;
    if (!isMobile && isEditorPanelCollapsed === null) return;
    const editorCollapsed = isMobile ? mobileView !== 'edit' : isEditorPanelCollapsed === true;
    if (entryFocusTarget(editorCollapsed) === 'editor') {
      pendingEntryFocusRef.current = false;
      setEditorFocusRequest(request => request + 1);
      return;
    }
    if (focusPlaybackArea()) pendingEntryFocusRef.current = false;
  }, [routeStatus.phase, score, location.pathname, isMobile, mobileView, openEditor, isEditorPanelCollapsed]);

  useEffect(() => {
    if (playbackStatus === 'idle') setCurrentMeasure(0);
  }, [playbackStatus]);

  // 演奏时顶栏 3 秒后淡出，点按谱面可再次显示。
  useEffect(() => {
    if (!isMobile || mobileView !== 'read' || playbackStatus !== 'playing') {
      setMobileChromeVisible(true);
      return;
    }
    if (!mobileChromeVisible) return;
    const timer = window.setTimeout(() => setMobileChromeVisible(false), 3000);
    return () => window.clearTimeout(timer);
  }, [isMobile, mobileView, playbackStatus, mobileChromeVisible]);

  useWakeLock(isMobile && mobileView === 'read' && playbackStatus === 'playing');

  const handleFollowModeChange = (mode: FollowMode) => {
    setFollowMode(mode);
    saveFollowMode(mode);
  };

  const handleMeasureLongPress = (measureNumber: number) => {
    startLoopAt(measureNumber);
  };

  const staffConversion = useMemo(() => {
    if (!score) return null;
    if (parseErrors.length > 0) return { problem: STAFF_SHEET_COPY.parseErrorReason };
    return readStaffModel(score);
  }, [score, parseErrors]);
  const staffModel = staffConversion?.model ?? null;
  const staffCompatible = Boolean(staffModel);
  const staffReady = staffModel !== null && staffReadyModel === staffModel;
  const staffFailed = staffModel !== null && staffFailedModel === staffModel;
  const staffModelRef = useRef<StaffModel | null>(staffModel);
  staffModelRef.current = staffModel;
  const isStaffSheet = sheetMode === 'staff' || sheetMode === 'both';
  const showStaff = isStaffSheet && staffCompatible && !staffFailed;

  // 播放区内部从简谱切换到五线谱会重建焦点节点，原节点带焦点时交给新节点。
  useEffect(() => {
    if (!isPlaybackFocused) return;
    const active = document.activeElement;
    if (active && active !== document.body && active !== document.documentElement) return;
    focusPlaybackArea();
  }, [showStaff, staffReady, isPlaybackFocused]);

  useEffect(() => {
    if (sync.scrollToMeasure === previousEditorScroll.current) return;
    previousEditorScroll.current = sync.scrollToMeasure;
    if (sync.scrollToMeasure !== undefined) setSheetLocate(null);
  }, [sync.scrollToMeasure]);

  const currentAnchorMeasure = (): number => {
    if (playbackStatus !== 'idle') {
      const position = readPlaybackPosition();
      if (position) return position.measureNumber;
    }
    return browseMeasure ?? (currentMeasure > 0 ? currentMeasure : 1);
  };

  const locateAt = (measure: number) => {
    locateTokenRef.current += 1;
    setSheetLocate({ measure, token: locateTokenRef.current });
  };

  const handleSheetModeChange = (next: SheetMode) => {
    if (next === sheetMode) return;
    const anchor = currentAnchorMeasure();
    setSheetMode(next);
    saveSheetMode(next);
    setStaffReadyModel(null);
    setStaffFailedModel(null);
    locateAt(anchor);
  };

  const handleStaffCompareChange = (value: boolean) => {
    if (sheetMode === 'both' || value === staffCompare) return;
    locateAt(currentAnchorMeasure());
    setStaffCompare(value);
  };

  const handleStaffRetry = () => {
    locateAt(currentAnchorMeasure());
    setStaffReadyModel(null);
    setStaffFailedModel(null);
    setStaffAttempt(attempt => attempt + 1);
  };

  const handleStaffReady = useCallback((model: StaffModel, ready: boolean) => {
    if (staffModelRef.current !== model) return;
    if (ready) {
      setStaffReadyModel(model);
      setStaffFailedModel(current => current === model ? null : current);
    } else {
      setStaffReadyModel(current => current === model ? null : current);
    }
  }, []);
  const handleStaffError = useCallback((model: StaffModel) => {
    if (staffModelRef.current !== model) return;
    setStaffFailedModel(model);
    setStaffReadyModel(current => current === model ? null : current);
  }, []);
  const handleVisibleMeasureChange = useCallback((measureNumber: number) => {
    setBrowseMeasure(measureNumber);
  }, []);
  const handlePreviewScroll = useCallback((number: number, voiceId?: 'upper' | 'lower') => {
    setBrowseMeasure(number);
    setSheetLocate(null);
    sync.handlePreviewScroll(number, voiceId);
  }, [sync]);

  const totalMeasures = score
    ? Math.max(score.measures.length, score.secondaryVoice?.measures.length ?? 0)
    : 0;
  const scoreMeta = score
    ? `1=${score.metadata.key} · ${score.metadata.timeSignature.beats}/${score.metadata.timeSignature.beatValue} · ♩=${Math.round(tempo * practiceSpeed)}`
    : undefined;

  const handlePreviewMeasureClick = (measureNumber: number) => {
    selectLoopMeasure(measureNumber);
  };

  const handleImageApplied = (image: { url: string; name: string }) => {
    setImportedImage(image);
    setImportedImageCollapsed(false);
  };

  const handleImageImportOpen = () => {
    setPastedImage(null);
    setIsImageImportOpen(true);
  };

  const handleImageImportClose = () => {
    setIsImageImportOpen(false);
    setPastedImage(null);
  };

  const editorContent = (
    <Suspense fallback={<LoadingState label="正在加载编辑器…" />}>
      <Editor
        value={source}
        onChange={setSource}
        parseErrors={parseErrors}
        isAutoSaving={isAutoSaving}
        lastSavedAt={lastSavedAt}
        saveBlocked={saveStatus === 'duplicate'}
        duplicateTitle={duplicateScore?.title}
        onForceSave={forceSave}
        onTransposeApply={(value) => saveAsNewScore(value, '移调版')}
        onFocus={() => setIsEditorFocused(true)}
        onBlur={() => setIsEditorFocused(false)}
        onScroll={sync.handleEditorScroll}
        scrollToLine={sync.scrollToLine}
        clearSelectionToken={sync.clearSelectionToken}
        onSelectionChange={sync.handleSelectionChange}
        sourceRangeToLocate={sync.sourceRangeToLocate}
        focusRequest={editorFocusRequest}
      />
    </Suspense>
  );

  const scoreContent = (
    <div
      ref={handlePlaybackAreaRef}
      className="editor-score-paper relative flex h-full flex-col overflow-hidden"
    >
      {score ? (
        <>
          {/* 错误提示条 */}
          {parseErrors.length > 0 && (
            <div className="space-y-1 border-l-4 border-error bg-error/10 px-4 py-3">
              {parseErrors.map((err, i) => (
                <div key={i} className="text-sm text-error">
                  ⚠️ 行 {err.position.line}: {err.message}
                </div>
              ))}
            </div>
          )}
          {/* 曲谱预览：五线谱按需加载，准备或失败期间保留简谱。 */}
          <div className="min-h-0 flex-1 overflow-hidden">
            <div className="relative h-full min-h-0">
              {(!showStaff || !staffReady) && (
                <div className="absolute inset-0 min-h-0 overflow-hidden">
                  <ScoreView
                  score={score}
                  currentNoteIndex={currentNoteIndex}
                  activeNoteIndices={activeNoteIndices}
                  noteFontSize={noteFontSize}
                  scrollToMeasure={sheetLocate?.measure ?? sync.scrollToMeasure}
                  selectedSourceRange={isMobile ? undefined : sync.selectedSourceRange}
                  onSourceRangeSelect={isMobile ? undefined : sync.handleSourceRangeSelect}
                  onClearSourceRange={isMobile ? undefined : sync.clearSourceRange}
                  onScrollMeasure={handlePreviewScroll}
                  onVisibleMeasureChange={handleVisibleMeasureChange}
                  onPlaybackMeasureChange={isMobile ? setCurrentMeasure : undefined}
                  loopSelection={loopSelection}
                  onMeasureClick={loopModeActive ? handlePreviewMeasureClick : undefined}
                  onMeasureLongPress={isMobile ? handleMeasureLongPress : undefined}
                  isPlaying={playbackStatus === 'playing'}
                  countInTotal={isMetronomeActive ? Math.max(playDelay, countdownValue) : 0}
                  countInRemaining={isMetronomeActive ? countdownValue : 0}
                  playbackStatus={playbackStatus}
                  readPlaybackPosition={readPlaybackPosition}
                  followResumeDelayMs={2000}
                  followMode={isMobile ? followMode : 'smooth'}
                  edgeFade={isMobile && playbackStatus === 'playing'}
                  focusCurrentLine={isMobile}
                  respectSourceLineBreaks={respectSourceLineBreaks}
                  layoutMode={layoutMode}
                  compactHeader={isMobile}
                  pitchOverlay={pitchOverlay}
                  viewportProps={{
                    className: 'focus:outline-none',
                    role: 'region',
                    'aria-label': '播放区',
                    'aria-keyshortcuts': 'Space Enter',
                    'data-playback-area': 'true',
                    onClick: handlePlaybackAreaClick,
                    onFocus: event => setIsPlaybackFocused(event.target === event.currentTarget),
                    onBlur: () => setIsPlaybackFocused(false),
                    onKeyDown: handlePlaybackAreaKeyDown,
                  }}
                />
                </div>
              )}
              {showStaff && staffModel && (
                <div
                  className="absolute inset-0 min-h-0 overflow-hidden"
                  style={{ visibility: staffReady ? 'visible' : 'hidden' }}
                  aria-hidden={staffReady ? undefined : true}
                >
                  <StaffLoadBoundary key={staffAttempt} onError={() => handleStaffError(staffModel)}>
                    <Suspense fallback={null}>
                      <StaffPlaybackView
                        key={staffAttempt}
                        score={score}
                        staffModel={staffModel}
                        mode={sheetMode === 'both' ? 'both' : 'staff'}
                        compare={staffCompare}
                        currentNoteIndex={currentNoteIndex}
                        activeNoteIndices={activeNoteIndices}
                        noteFontSize={noteFontSize}
                        scrollToMeasure={sheetLocate?.measure ?? sync.scrollToMeasure}
                        selectedSourceRange={isMobile ? undefined : sync.selectedSourceRange}
                        onSourceRangeSelect={isMobile ? undefined : sync.handleSourceRangeSelect}
                        onClearSourceRange={isMobile ? undefined : sync.clearSourceRange}
                        onScrollMeasure={handlePreviewScroll}
                        onVisibleMeasureChange={handleVisibleMeasureChange}
                        onPlaybackMeasureChange={isMobile ? setCurrentMeasure : undefined}
                        loopSelection={loopSelection}
                        onMeasureClick={loopModeActive ? handlePreviewMeasureClick : undefined}
                        onMeasureLongPress={isMobile ? handleMeasureLongPress : undefined}
                        isPlaying={playbackStatus === 'playing'}
                        countInTotal={isMetronomeActive ? Math.max(playDelay, countdownValue) : 0}
                        countInRemaining={isMetronomeActive ? countdownValue : 0}
                        playbackStatus={playbackStatus}
                        readPlaybackPosition={readPlaybackPosition}
                        followResumeDelayMs={2000}
                        followMode={isMobile ? followMode : 'smooth'}
                        edgeFade={isMobile && playbackStatus === 'playing'}
                        focusCurrentLine={isMobile}
                        respectSourceLineBreaks={respectSourceLineBreaks}
                        compactHeader={isMobile}
                        pitchOverlay={pitchOverlay}
                        onStaffReady={ready => handleStaffReady(staffModel, ready)}
                        onStaffError={() => handleStaffError(staffModel)}
                        onSwitchToJianpu={() => handleSheetModeChange('jianpu')}
                        viewportProps={{
                          className: 'focus:outline-none',
                          role: 'region',
                          'aria-label': '播放区',
                          'aria-keyshortcuts': 'Space Enter',
                          'data-playback-area': 'true',
                          onClick: handlePlaybackAreaClick,
                          onFocus: event => setIsPlaybackFocused(event.target === event.currentTarget),
                          onBlur: () => setIsPlaybackFocused(false),
                          onKeyDown: handlePlaybackAreaKeyDown,
                        }}
                      />
                    </Suspense>
                  </StaffLoadBoundary>
                </div>
              )}
              {isStaffSheet && staffCompatible && !staffReady && !staffFailed && (
                <div
                  className="pointer-events-none absolute right-3 top-3 z-10 rounded-full border border-divider bg-paper/90 px-3 py-1 text-[11px] text-played shadow-sm"
                  role="status"
                >
                  {STAFF_SHEET_COPY.loadingNotice}
                </div>
              )}
              {isStaffSheet && staffFailed && (
                <div
                  className="absolute inset-x-3 top-3 z-10 flex items-center justify-between gap-3 rounded-lg border border-divider bg-warning-soft px-3 py-2 text-xs text-warning shadow-sm"
                  role="alert"
                >
                  <span>{STAFF_SHEET_COPY.fallbackNotice}</span>
                  <Button variant="unstyled" size={null}
                    type="button"
                    onClick={handleStaffRetry}
                    className="rounded border border-divider bg-paper px-2 py-1 font-semibold text-link"
                  >
                    {STAFF_SHEET_COPY.retry}
                  </Button>
                </div>
              )}
            </div>
          </div>
        </>
      ) : (
        <div className="flex h-full items-center justify-center text-played">
          {parseErrors.length > 0 ? (
            <div className="space-y-2">
              {parseErrors.map((err, i) => (
                <div key={i} className="text-sm text-error">
                  行 {err.position.line}: {err.message}
                </div>
              ))}
            </div>
          ) : (
            <p>输入简谱文本以预览</p>
          )}
        </div>
      )}
    </div>
  );

  const focusedPanel = isWindowFocused && !isImageImportOpen && !isShareCardOpen
    ? isEditorFocused ? 'editor' : isPlaybackFocused ? 'preview' : null
    : null;

  const handleRouteRetry = () => {
    setRouteStatus({ phase: 'loading' });
    setRouteReloadToken(token => token + 1);
  };

  const handleDownloadDraft = () => {
    const url = URL.createObjectURL(new Blob([useStore.getState().source], { type: 'text/plain;charset=utf-8' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = '哈哈简谱-未保存谱文.txt';
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const draftDownload = (
    <Button variant="unstyled" size={null} type="button" onClick={handleDownloadDraft} className="underline hover:no-underline">
      {scoreRouteText.downloadDraft}
    </Button>
  );
  const saveErrorStatus = saveStatus === 'error' && saveError && (
    <span className="flex flex-wrap items-center gap-2 text-xs text-error" role="status">
      {saveError}
      <Button variant="unstyled" size={null} type="button" onClick={retrySave} className="underline hover:no-underline">{scoreRouteText.retry}</Button>
      {draftDownload}
    </span>
  );

  if (routeStatus.phase !== 'ready') {
    return (
      <div className="flex h-dvh flex-col bg-canvas">
        <TopBar warm backTo="/" backLabel="我的谱子" />
        <main className="flex flex-1 items-center justify-center px-4">
          {routeStatus.phase === 'loading' ? (
            <LoadingState label={scoreRouteText.loading} />
          ) : (
            <section role="alert" className="w-full max-w-sm rounded-lg border border-divider bg-score-paper px-5 py-5 text-center">
              <p className="text-sm text-ink">{routeStatus.message}</p>
              <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
                {routeStatus.retryable && (
                  <Button variant="unstyled" size={null}
                    type="button"
                    onClick={handleRouteRetry}
                    className="rounded-lg border border-divider px-3 py-2 text-sm text-secondary transition-colors hover:bg-control hover:text-ink"
                  >
                    {scoreRouteText.retry}
                  </Button>
                )}
                {saveStatus === 'error' && draftDownload}
                <Button variant="default" size={null}
                  type="button"
                  onClick={() => navigate('/')}
                  className="primary-action rounded-md px-3 py-2 text-sm font-medium"
                >
                  {scoreRouteText.backHome}
                </Button>
              </div>
            </section>
          )}
        </main>
      </div>
    );
  }

  return (
    <div className="editor-page flex h-dvh flex-col overflow-hidden bg-canvas">
      {/* 顶部栏 */}
      <TopBar
        warm
        backTo={isMobile && mobileView === 'edit' ? undefined : '/'}
        onBack={isMobile && mobileView === 'edit' ? () => setMobileView('read') : undefined}
        backLabel={isMobile && mobileView === 'edit' ? '返回读谱' : '我的谱子'}
        hidden={isMobile && mobileView === 'read' && playbackStatus === 'playing' && !mobileChromeVisible}
        subtitle={isMobile && mobileView === 'edit' ? (
          <span className="flex flex-wrap items-center gap-2 text-sm text-played">
            编辑简谱
            {saveErrorStatus}
          </span>
        ) : (
          <span className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
            {(communityTitle ?? score?.metadata.title) && (
              <span className="min-w-0 max-w-full truncate text-sm text-played">— {communityTitle ?? score?.metadata.title}</span>
            )}
            {communityTags.length > 0 && <CommunityTagList tags={communityTags} />}
            {playbackError && (
              <span className="flex items-center gap-2 text-xs text-error" role="alert">
                {playbackError}
                <Button variant="unstyled" size={null} onClick={() => void play()} className="underline hover:no-underline">重试</Button>
              </span>
            )}
            {saveStatus === 'duplicate' && duplicateScore && (
              <span className="flex items-center gap-2 text-xs text-warning" role="status">
                检测到与「{duplicateScore.title}」完全相同的谱，本次修改没有保存
                <Button variant="unstyled" size={null} onClick={forceSave} className="underline hover:no-underline">保存</Button>
              </span>
            )}
            {isAutoSaving && (
              <span className="text-xs text-secondary animate-pulse">保存中…</span>
            )}
            {saveStatus === 'saved' && !isAutoSaving && (
              <span className="text-xs text-success">浏览器已保存</span>
            )}
            {saveErrorStatus}
            {filesystemSync.status === 'saving' && (
              <span className="text-xs text-secondary">本地文件夹备份中…</span>
            )}
            {filesystemSync.status === 'error' && filesystemSync.error && (
              <span className="text-xs text-error" role="status">
                {filesystemSync.permissionDenied ? (
                  <>
                    本地文件夹备份失败：<DirectoryPermissionHint
                      message={filesystemSync.error}
                      onReauthorize={() => void reauthorizeFilesystemSync()}
                    />
                  </>
                ) : (
                  <>
                    本地文件夹备份失败：{filesystemSync.error}{' '}
                    <Button variant="unstyled" size={null} onClick={() => void retryFilesystemSync()} className="underline hover:no-underline">重试</Button>
                  </>
                )}
              </span>
            )}
            {filesystemSync.status === 'saved' && (
              <span className="text-xs text-success">本地文件夹备份已同步</span>
            )}
          </span>
        )}
        actions={
          <>
            {isMobile && mobileView === 'read' && (
              <TopBarActionButton
                icon={<PencilIcon />}
                label="编辑谱文"
                tip="编辑简谱源码"
                onClick={() => {
                  stop();
                  setMobileView('edit');
                }}
              />
            )}
            {isMobile && mobileView === 'edit' && (
              <TopBarActionButton
                icon={<CheckIcon />}
                label="完成"
                shortLabel="完成"
                tip="完成编辑，返回读谱"
                onClick={() => setMobileView('read')}
              />
            )}
            {(!isMobile || mobileView === 'read') && (
              <>
                <ShareCardButton
                  onClick={() => setIsShareCardOpen(true)}
                  disabled={!score || parseErrors.length > 0}
                  disabledReason={!score ? '先输入可解析的曲谱' : '先修正曲谱错误再分享'}
                />
                {/* 图片识别 */}
                <ImageImportButton onClick={handleImageImportOpen} />
              </>
            )}
          </>
        }
      />

      {/* 主内容区 */}
      <main className={`flex flex-1 flex-col overflow-hidden ${
        isMobile && mobileView === 'edit'
          ? ''
          : 'pb-[calc(5.25rem+env(safe-area-inset-bottom))] sm:pb-24'
      }`}>
        {isMobile ? (
          mobileView === 'edit' ? (
            <div className="min-h-0 flex-1 overflow-hidden">{editorContent}</div>
          ) : (
            <div
              className="min-h-0 flex-1 overflow-hidden px-2 py-1"
              onClick={(event) => {
                const target = event.target;
                // 小节/音符在循环模式下是按钮，点它们只设置循环，不切换顶栏。
                if (target instanceof Element && target.closest('[role="button"]')) return;
                setMobileChromeVisible(visible => !visible);
              }}
            >
              {scoreContent}
            </div>
          )
        ) : (
          <div className="flex-1 overflow-hidden">
            <ResizablePanels
              defaultExpanded={openEditor}
              left={editorContent}
              right={scoreContent}
              focusedPanel={focusedPanel}
              onCollapsedChange={setIsEditorPanelCollapsed}
              warm
              minLeftWidth={300}
              minRightWidth={300}
              defaultLeftWidth={35}
            />
          </div>
        )}

        {/* 播放控制栏 */}
        {(!isMobile || mobileView === 'read') && (
          <PlayerBar
            instrumentId={instrumentId}
            instrumentProgress={isUsingFallbackInstrument ? null : instrumentProgress}
            isUsingFallbackInstrument={isUsingFallbackInstrument}
            onInstrumentChange={setInstrument}
            playButtonRef={playButtonRef}
            recordingControlRef={recordingControlRef}
            status={playbackStatus}
            voices={score?.secondaryVoice ? getScoreVoices(score) : undefined}
            mutedVoices={mutedVoices}
            onVoiceMutedChange={setVoiceMuted}
            isLoading={isLoading}
            playDelay={playDelay}
            isMetronomeActive={isMetronomeActive}
            countdownValue={countdownValue}
            noteFontSize={noteFontSize}
            respectSourceLineBreaks={respectSourceLineBreaks}
            layoutMode={layoutMode}
            onLayoutModeChange={setLayoutMode}
            onRespectSourceLineBreaksChange={setRespectSourceLineBreaks}
            sheetMode={sheetMode}
            onSheetModeChange={handleSheetModeChange}
            staffCompatible={staffCompatible}
            staffProblem={staffConversion?.problem}
            staffCompare={staffCompare}
            onStaffCompareChange={handleStaffCompareChange}
            collapsed={isEditorFocused}
            pinned={isControlPinned}
            onNoteFontSizeChange={setNoteFontSize}
            onPlay={play}
            onPause={pause}
            onStop={stop}
            onPlayDelayChange={setPlayDelay}
            loopSelection={loopSelection}
            loopModeActive={loopModeActive}
            onToggleLoopMode={toggleLoopMode}
            onClearLoopSelection={clearLoopSelection}
            currentMeasure={currentMeasure}
            totalMeasures={totalMeasures}
            tempo={tempo}
            practiceSpeed={practiceSpeed}
            onTempoChange={setTempo}
            onPracticeSpeedChange={setPracticeSpeed}
            metronomeEnabled={metronomeEnabled}
            onMetronomeEnabledChange={setMetronomeEnabled}
            followMode={followMode}
            onFollowModeChange={handleFollowModeChange}
            scoreTitle={communityTitle ?? score?.metadata.title}
            scoreMeta={scoreMeta}
          />
        )}

        {/* 桌面端悬浮节拍器；移动端收进演奏控制面板。 */}
        {!isMobile && (
          <Metronome tempo={Math.round(tempo * practiceSpeed)} status={playbackStatus} onTempoChange={(bpm) => setTempo(bpm / practiceSpeed)} practiceSpeed={practiceSpeed} onPracticeSpeedChange={setPracticeSpeed} />
        )}
      </main>


      {/* 图片导入模态框 */}
      {isImageImportOpen && (
        <Suspense fallback={<LoadingDialog onClose={handleImageImportClose} />}>
          <ImageImportModal
            isOpen
            onClose={handleImageImportClose}
            initialFile={pastedImage}
            onApplied={handleImageApplied}
          />
        </Suspense>
      )}

      {/* 识别原图浮窗：可拖动、缩放、折叠，方便对照校谱 */}
      {importedImage && (
        <FloatingScoreImage
          url={importedImage.url}
          name={importedImage.name}
          collapsed={importedImageCollapsed}
          onToggle={() => setImportedImageCollapsed(value => !value)}
          onClose={() => setImportedImage(null)}
        />
      )}

      {/* 分享卡 */}
      {score && isShareCardOpen !== null && (
        <Suspense fallback={isShareCardOpen && <LoadingDialog onClose={() => setIsShareCardOpen(false)} />}>
          <ShareCardModal isOpen={isShareCardOpen} onClose={() => setIsShareCardOpen(false)} score={score} />
        </Suspense>
      )}

    </div>
  );
};

export default EditorPage;
