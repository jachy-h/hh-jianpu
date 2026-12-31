import type { ChangeDesc } from '@codemirror/state';
import { isMelodyLabEditorEntry, MELODY_LAB_PATH } from '../features/melody-lab/editorEntry';
import { readDraftReview, reconcileDraftReview, saveDraftReview, updateDraftReview, type DraftReview, type DraftReviewItem } from '../features/melody-lab/draftReview';
import { myScorePath } from '../services/scoreRoutes';
import { Problems } from '../components/Editor/Problems';
import { Button } from '../components/ui/shadcn';
import { useShallow } from 'zustand/react/shallow';
import { useScoreSourceSync } from '../hooks/useScoreSourceSync';
import { getScoreVoices, parse } from '@hh-jianpu/core';
import React, { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useStore } from '../store/useStore';
import { TimeScoreView } from '../features/time-score/TimeScoreView';
import { DEFAULT_TIME_SCORE_FONT_SIZE } from '../features/time-score/config';
import type { PlaybackLayoutMode } from '../features/time-score/layoutOptions';
import PlayerBar from '../components/Player/PlayerBar';
import type { RecordingControlHandle } from '../components/Player/RecordingControl';
import { encodeScoreMidi } from '../services/scoreMidi';
import { getPitchOverlayStore } from '../services/pitchOverlay';
import { ResizablePanels } from '../components/ResizablePanels';
import { ImageImportButton } from '../components/ImageImport/ImageImportButton';
import { clipboardImageFile } from '../components/ImageImport/clipboardImage';
import { FloatingScoreImage } from '../components/FloatingScoreImage/FloatingScoreImage';
import { ShareCardButton } from '../components/ShareCard/ShareCardButton';
import TopBar from '../components/Layout/TopBar';
import TopBarActionButton from '../components/Layout/TopBarActionButton';
import { beginProductTask, finishProductTask } from '../services/productAnalytics';
import { Check, Download, FolderLock, FolderX } from 'lucide-react';
import Tooltip from '../components/ui/Tooltip';
import LoadingDialog from '../components/ui/LoadingDialog';
import LoadingState from '../components/ui/LoadingState';
import { useIsMobile } from '../hooks/useIsMobile';
import { useWakeLock } from '../hooks/useWakeLock';
import {
  loadFollowMode, loadSheetMode, loadTimeScoreAnnotations, saveFollowMode, saveSheetMode, saveTimeScoreAnnotations,
  type FollowMode, type SheetMode, type TimeScoreAnnotations,
} from '../services/playbackPreferences';
import { readStaffModel, type StaffModel } from '../features/staff-view/model';
import { STAFF_SHEET_COPY } from '../features/staff-view/formal';
import { useEditorScoreRoute } from '../hooks/useEditorScoreRoute';
import CommunityTagList from '../components/CommunityScores/CommunityTagList';
import { scoreRouteText } from '../scoreRouteConfig';
import { entryFocusTarget, focusPlaybackArea, shouldFocusPlaybackAfterCollapse } from '../services/playbackFocus';
import {
  getFilesystemSyncState, reauthorizeFilesystemSync,
  retryFilesystemSync, subscribeFilesystemSync, type FilesystemSyncState,
} from '../services/myScores';
import { scheduleIdleAfterPaint } from '../utils/scheduleAfterPaint';
import Modal from '../components/ui/Modal';
import { forkCommunityScore } from '../services/myScores';
import { hasLocalCommunityChanges, isCommunitySubscriberLocked } from '../services/communityScoreLink';
import { communityText as communityCopy } from '../communityScoresConfig';

const Editor = lazy(() => import('../components/Editor/Editor'));
const ImageImportModal = lazy(() => import('../components/ImageImport/ImageImportModal').then(module => ({ default: module.ImageImportModal })));
const ShareCardModal = lazy(() => import('../components/ShareCard/ShareCardModal').then(module => ({ default: module.ShareCardModal })));

const PlaybackNotes: React.FC<{
  readonly children: (notes: { currentNoteIndex: number; activeNoteIndices: number[] }) => React.ReactNode;
}> = ({ children }) => {
  const notes = useStore(useShallow(state => ({
    currentNoteIndex: state.currentNoteIndex,
    activeNoteIndices: state.activeNoteIndices,
  })));
  return <>{children(notes)}</>;
};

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

const EditorPage: React.FC<{ onReturnToMelodyLab?: () => void }> = ({ onReturnToMelodyLab }) => {
  const location = useLocation();
  const navigate = useNavigate();
  const fromMelodyLab = isMelodyLabEditorEntry(location.search);
  const openEditor = fromMelodyLab || (location.state as { openEditor?: boolean } | null)?.openEditor === true;
  const returnToMelodyLab = onReturnToMelodyLab ?? (() => {
    const previous = document.referrer ? new URL(document.referrer) : null;
    if (previous?.origin === window.location.origin && previous.pathname === MELODY_LAB_PATH) {
      window.history.back();
    } else {
      window.location.assign(MELODY_LAB_PATH);
    }
  });
  const isMobile = useIsMobile();
  const [{ view: mobileView, animate: animateMobileView }, setMobileView] = useState<{
    view: 'read' | 'edit';
    animate: boolean;
  }>({ view: openEditor ? 'edit' : 'read', animate: false });
  const {
    routeStatus, communityTags, communityTitle, communityNotice, handleRouteRetry, handleDetachCommunity,
  } = useEditorScoreRoute(useStore.getState);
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
    myScores,
    currentScoreId,
    refreshMyScores,
    noteFontSize,
    hasCustomNoteFontSize,
    setNoteFontSize,
    loopSelection,
    loopModeActive,
    toggleLoopMode,
    startLoopAt,
    selectLoopMeasure,
    clearLoopSelection,
  } = useStore(useShallow(state => ({
    source: state.source,
    setSource: state.setSource,
    score: state.score,
    parseErrors: state.parseErrors,
    playbackStatus: state.playbackStatus,
    playbackError: state.playbackError,
    instrumentId: state.instrumentId,
    instrumentProgress: state.instrumentProgress,
    isUsingFallbackInstrument: state.isUsingFallbackInstrument,
    preloadInstrument: state.preloadInstrument,
    setInstrument: state.setInstrument,
    mutedVoices: state.mutedVoices,
    setVoiceMuted: state.setVoiceMuted,
    tempo: state.tempo,
    practiceSpeed: state.practiceSpeed,
    setPracticeSpeed: state.setPracticeSpeed,
    metronomeEnabled: state.metronomeEnabled,
    setMetronomeEnabled: state.setMetronomeEnabled,
    isLoading: state.isLoading,
    isAutoSaving: state.isAutoSaving,
    saveStatus: state.saveStatus,
    saveError: state.saveError,
    duplicateScore: state.duplicateScore,
    forceSave: state.forceSave,
    retrySave: state.retrySave,
    setTempo: state.setTempo,
    play: state.play,
    pause: state.pause,
    stop: state.stop,
    playDelay: state.playDelay,
    countdownValue: state.countdownValue,
    isMetronomeActive: state.isMetronomeActive,
    setPlayDelay: state.setPlayDelay,
    lastSavedAt: state.lastSavedAt,
    saveAsNewScore: state.saveAsNewScore,
    myScores: state.myScores,
    currentScoreId: state.currentScoreId,
    refreshMyScores: state.refreshMyScores,
    noteFontSize: state.noteFontSize,
    hasCustomNoteFontSize: state.hasCustomNoteFontSize,
    setNoteFontSize: state.setNoteFontSize,
    loopSelection: state.loopSelection,
    loopModeActive: state.loopModeActive,
    toggleLoopMode: state.toggleLoopMode,
    startLoopAt: state.startLoopAt,
    selectLoopMeasure: state.selectLoopMeasure,
    clearLoopSelection: state.clearLoopSelection,
  })));

  const [isImageImportOpen, setIsImageImportOpen] = useState<boolean | null>(null);
  const [pastedImage, setPastedImage] = useState<File | null>(null);
  const [importedImage, setImportedImage] = useState<{ url: string; name: string } | null>(null);
  const [importedImageCollapsed, setImportedImageCollapsed] = useState(false);
  const [isShareCardOpen, setIsShareCardOpen] = useState<boolean | null>(null);
  const [midiDownloadError, setMidiDownloadError] = useState<{ source: string; message: string } | null>(null);
  const [isCommunityEditConfirmOpen, setIsCommunityEditConfirmOpen] = useState(false);
  const [isEditorFocused, setIsEditorFocused] = useState(false);
  const pageRef = useRef<HTMLDivElement>(null);
  const [zen, setZen] = useState(false);
  const enterZen = () => {
    setZen(true);
    // 仅在用户点击时申请全屏。浏览器拒绝时仍可在窗口内读谱。
    if (!document.fullscreenElement && document.fullscreenEnabled) {
      void pageRef.current?.requestFullscreen?.().catch(() => {});
    }
  };

  useEffect(() => {
    const syncFullscreen = () => {
      if (!document.fullscreenElement) setZen(false);
    };
    document.addEventListener('fullscreenchange', syncFullscreen);
    return () => document.removeEventListener('fullscreenchange', syncFullscreen);
  }, []);

  useEffect(() => {
    if (!zen) return;
    focusPlaybackArea();
    const handleEscape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.isComposing) return;
      event.preventDefault();
      event.stopPropagation();
      setZen(false);
    };
    window.addEventListener('keydown', handleEscape, true);
    const page = pageRef.current;
    return () => {
      window.removeEventListener('keydown', handleEscape, true);
      if (page && document.fullscreenElement === page) {
        void document.exitFullscreen().catch(() => {});
      }
    };
  }, [zen]);

  const [isPlaybackFocused, setIsPlaybackFocused] = useState(false);
  const [isWindowFocused, setIsWindowFocused] = useState(() => typeof document !== 'undefined' && document.hasFocus());
  const [isControlPinned] = useState(true);
  const [problemRequest, setProblemRequest] = useState<{ error: (typeof parseErrors)[number] } | { range: DraftReviewItem } | null>(null);
  const reviewScoreId = routeStatus.phase === 'ready' && currentScoreId && location.pathname === myScorePath(currentScoreId)
    ? currentScoreId : undefined;
  const storedReview = useMemo(() => reviewScoreId ? readDraftReview(reviewScoreId) : undefined, [reviewScoreId]);
  const [reviewEdit, setReviewEdit] = useState<{ id: string; review: DraftReview }>();
  const review = useMemo(() => {
    const previous = reviewEdit && reviewEdit.id === reviewScoreId ? reviewEdit.review : storedReview;
    return previous ? reconcileDraftReview(previous, source) : undefined;
  }, [reviewEdit, reviewScoreId, source, storedReview]);
  useEffect(() => {
    if (reviewScoreId && review) saveDraftReview(reviewScoreId, review);
  }, [reviewScoreId, review]);
  const handleEditorChange = (value: string, changes?: ChangeDesc) => {
    if (reviewScoreId && review) {
      const next = changes ? updateDraftReview(review, value, changes) : reconcileDraftReview(review, value);
      setReviewEdit({ id: reviewScoreId, review: next });
    }
    setSource(value);
  };
  const [isEditorPanelCollapsed, setIsEditorPanelCollapsed] = useState<boolean | null>(null);
  const previousEditorPanelCollapsedRef = useRef<boolean | null>(null);
  const [editorFocusRequest, setEditorFocusRequest] = useState(0);
  const pendingEntryFocusRef = useRef(true);
  const sync = useScoreSourceSync(score, source);
  const [respectSourceLineBreaks, setRespectSourceLineBreaks] = useState(true);
  const [gapRemaining, setGapRemaining] = useState(0);
  useEffect(() => {
    const player = useStore.getState().player;
    setGapRemaining(0);
    if (playbackStatus !== 'playing' || !loopSelection?.endMeasure || !player.getLoopGapBeats()) return;
    const timer = window.setInterval(() => setGapRemaining(player.getLoopCountdown()), 40);
    return () => window.clearInterval(timer);
  }, [playbackStatus, loopSelection]);
  const countInTotal = isMetronomeActive ? Math.max(playDelay, countdownValue)
    : gapRemaining ? useStore.getState().player.getLoopGapBeats() : 0;
  const [timeAnnotations, setTimeAnnotations] = useState(loadTimeScoreAnnotations);
  const [layoutMode, setLayoutMode] = useState<PlaybackLayoutMode>(() =>
    timeAnnotations.solfege || timeAnnotations.rhythm ? 'time' : 'natural');
  const [sheetMode, setSheetMode] = useState<SheetMode>(loadSheetMode);
  const timeJianpu = layoutMode === 'time' && sheetMode === 'jianpu';
  const jianpuNoteFontSize = timeJianpu && isMobile && !hasCustomNoteFontSize
    ? DEFAULT_TIME_SCORE_FONT_SIZE : noteFontSize;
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
  const currentLocalScore = currentScoreId ? myScores.find(item => item.id === currentScoreId) ?? null : null;
  const communityLink = currentLocalScore?.community ?? null;
  const communityReadOnly = isCommunitySubscriberLocked(currentLocalScore);
  const communityStatusText = communityLink
    ? communityLink.role === 'owner'
      ? communityCopy.communityOwnerStatus(
        communityLink.version,
        hasLocalCommunityChanges({ ...currentLocalScore!, source }),
      )
      : communityLink.role === 'subscriber'
        ? communityCopy.communityUpdatedStatus(communityLink.shortId, communityLink.version)
        : communityCopy.communityForkStatus(communityLink.shortId, communityLink.version)
    : null;
  const communityLineageText = communityLink?.parent
    ? communityCopy.communityLineageLabel(null, communityLink.parent.shortId, communityLink.parent.version)
    : null;
  const requestCommunityEditConfirm = () => {
    if (communityReadOnly) {
      stop();
      setIsCommunityEditConfirmOpen(true);
      return true;
    }
    return false;
  };
  const handleConfirmCommunityEdit = () => {
    if (!currentScoreId) return;
    stop();
    const forked = forkCommunityScore(currentScoreId);
    if (!forked) return;
    useStore.getState().setCommunityPracticeScoreId(null);
    refreshMyScores();
    setIsCommunityEditConfirmOpen(false);
    if (isMobile) setMobileView({ view: 'edit', animate: true });
    else setEditorFocusRequest(request => request + 1);
  };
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
      if (communityReadOnly) {
        setIsCommunityEditConfirmOpen(true);
        return;
      }
      setPastedImage(file);
      setIsImageImportOpen(true);
    };
    window.addEventListener('paste', handlePaste);
    return () => window.removeEventListener('paste', handlePaste);
  }, [communityReadOnly]);

  // 识别原图只在本次编辑会话里保留，替换或离开页面时释放。
  useEffect(() => () => {
    if (importedImage) URL.revokeObjectURL(importedImage.url);
  }, [importedImage]);

  useEffect(() => {
    if (!isMobile || mobileView === 'read') {
      return scheduleIdleAfterPaint(() => void preloadInstrument());
    }
  }, [instrumentId, isMobile, mobileView, preloadInstrument]);

  useEffect(() => {
    setBrowseMeasure(null);
    setSheetLocate(null);
    setIsImageImportOpen(null);
    setPastedImage(null);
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
    if (isMobile) setMobileView({ view: openEditor ? 'edit' : 'read', animate: false });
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

  // 点击折叠按钮收起编辑区后，把焦点交还播放区，方便直接按空格播放；首次挂载交给上面的进入逻辑。
  useEffect(() => {
    const wasCollapsed = previousEditorPanelCollapsedRef.current;
    previousEditorPanelCollapsedRef.current = isEditorPanelCollapsed;
    if (!shouldFocusPlaybackAfterCollapse(wasCollapsed, isEditorPanelCollapsed)) return;
    if (isMobile || zen) return;
    focusPlaybackArea();
  }, [isEditorPanelCollapsed, isMobile, zen]);

  useEffect(() => {
    if (playbackStatus === 'idle') setCurrentMeasure(0);
  }, [playbackStatus]);

  // 演奏时顶栏 3 秒后淡出，点按谱面可再次显示。
  useEffect(() => {
    if (zen || !isMobile || mobileView !== 'read' || playbackStatus !== 'playing') {
      setMobileChromeVisible(true);
      return;
    }
    if (!mobileChromeVisible) return;
    const timer = window.setTimeout(() => setMobileChromeVisible(false), 3000);
    return () => window.clearTimeout(timer);
  }, [isMobile, mobileView, playbackStatus, mobileChromeVisible, zen]);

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

  const handleTimeAnnotationsChange = (value: TimeScoreAnnotations) => {
    const measure = isMobile && followMode === 'manual' ? browseMeasure : currentAnchorMeasure();
    locateAt(measure ?? currentAnchorMeasure());
    if ((value.solfege || value.rhythm) && layoutMode !== 'time') setLayoutMode('time');
    setTimeAnnotations(value);
    saveTimeScoreAnnotations(value);
  };

  const handleLayoutModeChange = (next: typeof layoutMode) => {
    if (next === layoutMode) return;
    const anchor = isMobile && followMode === 'manual' ? browseMeasure : null;
    locateAt(anchor ?? currentAnchorMeasure());
    if (next !== 'time' && (timeAnnotations.solfege || timeAnnotations.rhythm)) {
      const cleared = { solfege: false, rhythm: false };
      setTimeAnnotations(cleared);
      saveTimeScoreAnnotations(cleared);
    }
    setLayoutMode(next);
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
    if (requestCommunityEditConfirm()) return;
    setPastedImage(null);
    setIsImageImportOpen(true);
  };

  const handleImageImportClose = () => {
    setIsImageImportOpen(false);
    setPastedImage(null);
  };

  const problems = (
    <Problems key={currentScoreId ?? location.pathname} errors={parseErrors}
      onLocate={error => setProblemRequest({ error })}
      reviewItems={review?.items}
      onLocateReview={item => setProblemRequest({ range: item })}
    />
  );
  const editorContent = (
    <Suspense fallback={<LoadingState />}>
      <Editor
        value={source}
        onChange={handleEditorChange}
        readOnly={communityReadOnly}
        showSyntaxReference={!zen && (isMobile ? mobileView === "edit" : isEditorPanelCollapsed === false)}
        parseErrors={parseErrors}
        reviewItems={review?.items}
        problemRequest={problemRequest}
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
          {!zen && isMobile && parseErrors.length > 0 && (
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
                  <PlaybackNotes>{notes => <TimeScoreView
                  score={score}
                  {...notes}
                  noteFontSize={jianpuNoteFontSize}
                  scrollToMeasure={sheetLocate?.measure ?? sync.scrollToMeasure}
                  selectedSourceRange={isMobile || zen ? undefined : sync.selectedSourceRange}
                  onSourceRangeSelect={isMobile || zen ? undefined : sync.handleSourceRangeSelect}
                  onClearSourceRange={isMobile || zen ? undefined : sync.clearSourceRange}
                  onScrollMeasure={handlePreviewScroll}
                  onVisibleMeasureChange={handleVisibleMeasureChange}
                  onPlaybackMeasureChange={isMobile ? setCurrentMeasure : undefined}
                  loopSelection={loopSelection}
                  onMeasureClick={loopModeActive ? handlePreviewMeasureClick : undefined}
                  onMeasureLongPress={isMobile ? handleMeasureLongPress : undefined}
                  isPlaying={playbackStatus === 'playing'}
                  countInTotal={countInTotal}
                  countInRemaining={isMetronomeActive ? countdownValue : gapRemaining}
                  playbackStatus={playbackStatus}
                  readPlaybackPosition={readPlaybackPosition}
                  followResumeDelayMs={2000}
                  followMode={isMobile ? followMode : 'smooth'}
                  edgeFade={isMobile && playbackStatus === 'playing'}
                  focusCurrentLine={isMobile}
                  respectSourceLineBreaks={respectSourceLineBreaks}
                  layoutMode={layoutMode}
                  showNoteProgress={layoutMode === 'natural' && sheetMode === 'jianpu'}
                  annotations={timeJianpu ? timeAnnotations : undefined}
                  layoutAnchor={sheetLocate}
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
                />}</PlaybackNotes>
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
                      <PlaybackNotes>{notes => <StaffPlaybackView
                        key={staffAttempt}
                        score={score}
                        staffModel={staffModel}
                        mode={sheetMode === 'both' ? 'both' : 'staff'}
                        compare={staffCompare}
                        {...notes}
                        noteFontSize={noteFontSize}
                        scrollToMeasure={sheetLocate?.measure ?? sync.scrollToMeasure}
                        selectedSourceRange={isMobile || zen ? undefined : sync.selectedSourceRange}
                        onSourceRangeSelect={isMobile || zen ? undefined : sync.handleSourceRangeSelect}
                        onClearSourceRange={isMobile || zen ? undefined : sync.clearSourceRange}
                        onScrollMeasure={handlePreviewScroll}
                        onVisibleMeasureChange={handleVisibleMeasureChange}
                        onPlaybackMeasureChange={isMobile ? setCurrentMeasure : undefined}
                        loopSelection={loopSelection}
                        onMeasureClick={loopModeActive ? handlePreviewMeasureClick : undefined}
                        onMeasureLongPress={isMobile ? handleMeasureLongPress : undefined}
                        isPlaying={playbackStatus === 'playing'}
                        countInTotal={countInTotal}
                        countInRemaining={isMetronomeActive ? countdownValue : gapRemaining}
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
                      />}</PlaybackNotes>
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
              {!zen && isStaffSheet && staffFailed && (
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
          {!zen && isMobile && parseErrors.length > 0 ? (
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

  const handleDownloadMidi = () => {
    const current = useStore.getState();
    setMidiDownloadError(null);
    const reportError = (message: string) => setMidiDownloadError({ source: current.source, message });
    // Export the text as it is now, even if the editor's parse debounce is still pending.
    const { score, errors } = parse(current.source);
    if (!score || errors.some(error => error.message.includes('反复')) || (score.secondaryVoice && errors.length)) {
      reportError('请先修正曲谱中的错误，再下载 MIDI。');
      return;
    }

    try {
      const tempo = score.metadata.tempo !== current.score?.metadata.tempo ? score.metadata.tempo : current.tempo;
      const midi = encodeScoreMidi(score, tempo);
      if (!midi) {
        reportError('当前曲谱没有可导出的音符。');
        return;
      }
      const filename = (score.metadata.title || communityTitle || '').replace(/[<>:"/\\|?*]/g, '-').trim();
      const url = URL.createObjectURL(new Blob([midi], { type: 'audio/midi' }));
      try {
        const link = document.createElement('a');
        link.href = url;
        link.download = `${filename || '未命名曲谱'}.mid`;
        link.click();
      } finally {
        window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      }
    } catch {
      reportError('MIDI 下载失败，请再试一次。');
    }
  };

  const handleDownloadDraft = () => {
    const attempt = beginProductTask('export', 'text');
    const url = URL.createObjectURL(new Blob([useStore.getState().source], { type: 'text/plain;charset=utf-8' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = '哈哈简谱-未保存谱文.txt';
    link.click();
    finishProductTask(attempt, 'success');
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
  const backupWarning = filesystemSync.status === 'error' && (
    <span role="status" className="inline-flex shrink-0 items-center rounded-full bg-warning-soft text-xs text-warning">
      <Tooltip placement="bottom" content={filesystemSync.permissionDenied
        ? '浏览器需要重新获得文件夹访问权限。也可以在「我的谱子」中更改存储位置。'
        : filesystemSync.error || '本地文件夹备份失败，请重试。'}>
        <Button variant="unstyled" size={null} type="button"
          className="inline-flex min-h-7 items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 hover:brightness-90 focus-visible:ring-2 focus-visible:ring-focus"
          onClick={() => void (filesystemSync.permissionDenied ? reauthorizeFilesystemSync() : retryFilesystemSync())}>
          {filesystemSync.permissionDenied ? <FolderLock size={14} aria-hidden /> : <FolderX size={14} aria-hidden />}
          <span>{filesystemSync.permissionDenied ? '文件夹待授权' : '文件夹备份失败'}</span>
          <span className="border-l border-current/25 pl-1.5 font-semibold underline-offset-2 hover:underline">
            {filesystemSync.permissionDenied ? '重新授权' : '重试'}
          </span>
        </Button>
      </Tooltip>
    </span>
  );
  const handleReturnToReading = () => setMobileView({ view: 'read', animate: true });
  const mobilePanelClassName = `min-h-0 flex-1 overflow-hidden${animateMobileView ? ' hh-score-view-enter' : ''}`;

  if (routeStatus.phase !== 'ready') {
    return (
      <div className="hh-panel-enter flex h-dvh flex-col bg-canvas">
        <TopBar warm backTo="/" onBack={fromMelodyLab ? returnToMelodyLab : undefined} backLabel={fromMelodyLab ? "返回听音扒谱" : "我的谱子"} />
        <main className="flex flex-1 items-center justify-center px-4">
          {routeStatus.phase === 'loading' ? (
            <LoadingState />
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
    <div ref={pageRef} data-zen={zen || undefined} className="editor-page hh-panel-enter flex h-dvh flex-col overflow-hidden bg-canvas">
      {/* 顶部栏 */}
      <TopBar
        warm
        backTo={fromMelodyLab || (isMobile && mobileView === 'edit') ? undefined : '/'}
        onBack={fromMelodyLab ? returnToMelodyLab : isMobile && mobileView === 'edit' ? handleReturnToReading : undefined}
        backLabel={fromMelodyLab ? '返回听音扒谱' : isMobile && mobileView === 'edit' ? '返回读谱' : '我的谱子'}
        hidden={isMobile && mobileView === 'read' && playbackStatus === 'playing' && !mobileChromeVisible}
        subtitle={isMobile && mobileView === 'edit' ? (
          <span className="flex flex-wrap items-center gap-2 text-sm text-played">
            编辑简谱
            {saveErrorStatus}
            {backupWarning}
          </span>
        ) : (
          <span className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
            {(communityTitle ?? score?.metadata.title) && (
              <span className="min-w-0 max-w-full truncate border-l border-divider pl-3 text-sm font-semibold text-ink">{communityTitle ?? score?.metadata.title}</span>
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
              <span className="inline-flex shrink-0 items-center gap-1 text-xs text-success">
                <Check size={13} aria-hidden />{filesystemSync.status === 'error' ? '浏览器已保存' : '已保存'}
              </span>
            )}
            {saveErrorStatus}
            {filesystemSync.status === 'saving' && (
              <span className="text-xs text-secondary">文件夹备份中…</span>
            )}
            {backupWarning}
            {filesystemSync.status === 'saved' && (
              <span className="text-xs text-success">文件夹已同步</span>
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
                  if (requestCommunityEditConfirm()) return;
                  setMobileView({ view: 'edit', animate: true });
                }}
              />
            )}
            {isMobile && mobileView === 'edit' && (
              <TopBarActionButton
                icon={<CheckIcon />}
                label="完成"
                shortLabel="完成"
                tip="完成编辑，返回读谱"
                onClick={handleReturnToReading}
              />
            )}
            {(!isMobile || mobileView === 'read') && (
              <ShareCardButton
                onClick={() => setIsShareCardOpen(true)}
                disabled={!score || parseErrors.length > 0}
                disabledReason={!score ? '先输入可解析的曲谱' : '先修正曲谱错误再分享'}
              />
            )}
            <TopBarActionButton
              icon={<Download size={16} />}
              label="下载 MIDI"
              tip="下载当前曲目的 MIDI 文件"
              onClick={handleDownloadMidi}
            />
            {(!isMobile || mobileView === 'read') && <ImageImportButton onClick={handleImageImportOpen} />}
          </>
        }
      />

      {midiDownloadError?.source === source && (
        <p role="status" className="border-b border-divider bg-score-paper px-3 py-1.5 text-xs text-error sm:px-4">
          {midiDownloadError.message}
        </p>
      )}

      {(communityLink || communityNotice) && (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-divider bg-score-paper px-3 py-1.5 text-xs text-secondary sm:px-4">
          {communityStatusText && (
            <span data-community-link-status="" className="min-w-0 break-words text-ink">
              {communityStatusText}
              {communityLineageText && <span className="text-secondary"> · {communityLineageText}</span>}
            </span>
          )}
          {communityNotice && (
            <span role="status" className={communityNotice.kind === 'updated' ? 'text-success' : 'text-warning'}>
              {communityNotice.message}
            </span>
          )}
          {communityNotice?.kind === 'removed' && (
            <Button variant="unstyled" size={null}
              type="button"
              onClick={handleDetachCommunity}
              className="rounded border border-divider px-2 py-0.5 text-xs font-medium text-link transition-colors hover:bg-selection"
            >
              {communityCopy.communityRemovedDetach}
            </Button>
          )}
          {communityReadOnly && (
            <Button variant="outline" size="sm"
              type="button"
              onClick={() => requestCommunityEditConfirm()}
              className="ml-auto"
            >
              {communityCopy.editConfirmContinue}
            </Button>
          )}
        </div>
      )}

      {/* 主内容区 */}
      <main className={`flex flex-1 flex-col overflow-hidden ${
        !zen && isMobile && mobileView === 'read'
          ? 'pb-[calc(5.25rem+env(safe-area-inset-bottom))] sm:pb-24'
          : ''
      }`}>
        {isMobile ? (
          mobileView === 'edit' ? (
            <div key="edit" className={`${mobilePanelClassName} flex flex-col`}>
              <div className="min-h-0 flex-1">{editorContent}</div>
              {review && problems}
            </div>
          ) : (
            <div
              key="read"
              className={zen ? mobilePanelClassName : `${mobilePanelClassName} px-2 py-1`}
              onClick={(event) => {
                const target = event.target;
                // 小节/音符在循环模式下是按钮，点它们只设置循环，不切换顶栏。
                if (target instanceof Element && target.closest('[role="button"]')) return;
                if (zen) setZen(false);
                else setMobileChromeVisible(visible => !visible);
              }}
            >
              {scoreContent}
            </div>
          )
        ) : (
          <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
            <div className="min-h-0 flex-1">
              <ResizablePanels
                expandRequest={problemRequest}
                defaultExpanded={openEditor}
                left={editorContent}
                right={scoreContent}
                focusedPanel={focusedPanel}
                onCollapsedChange={setIsEditorPanelCollapsed}
                animateSwitch
                collapseAt={150}
                warm
                minLeftWidth={300}
                minRightWidth={300}
                defaultLeftWidth={35}
              />
            </div>
            {problems}
          </div>
        )}

        {/* 播放控制栏 */}
        {(!isMobile || mobileView === 'read') && (
          <PlayerBar
            onEnterZen={enterZen}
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
            noteFontSize={jianpuNoteFontSize}
            respectSourceLineBreaks={respectSourceLineBreaks}
            layoutMode={layoutMode}
            onLayoutModeChange={handleLayoutModeChange}
            timeAnnotations={timeAnnotations}
            onTimeAnnotationsChange={handleTimeAnnotationsChange}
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

      </main>


      {/* 图片导入模态框 */}
      {isImageImportOpen !== null && (
        <Suspense fallback={isImageImportOpen && <LoadingDialog onClose={handleImageImportClose} />}>
          <ImageImportModal
            isOpen={isImageImportOpen}
            onClose={handleImageImportClose}
            initialFile={pastedImage}
            onApplied={handleImageApplied}
          />
        </Suspense>
      )}

      {/* 识别原图浮窗：可拖动、缩放、折叠，方便对照校谱 */}
      {!zen && importedImage && (
        <FloatingScoreImage
          url={importedImage.url}
          name={importedImage.name}
          collapsed={importedImageCollapsed}
          onToggle={() => setImportedImageCollapsed(value => !value)}
          onClose={() => setImportedImage(null)}
        />
      )}

      <Modal
        open={isCommunityEditConfirmOpen}
        onClose={() => setIsCommunityEditConfirmOpen(false)}
        labelledBy="community-edit-confirm-title"
        className="max-w-sm"
      >
        <div className="space-y-4 p-5">
          <h3 id="community-edit-confirm-title" className="text-base font-semibold text-ink">
            {communityCopy.editConfirmTitle}
          </h3>
          <p className="text-sm leading-6 text-secondary">{communityCopy.editConfirmBody}</p>
          <div className="flex flex-wrap justify-end gap-2">
            <Button variant="outline" size="sm"
              type="button"
              onClick={() => setIsCommunityEditConfirmOpen(false)}
            >
              {communityCopy.editConfirmCancel}
            </Button>
            <Button variant="default" size="sm"
              type="button"
              onClick={handleConfirmCommunityEdit}
            >
              {communityCopy.editConfirmContinue}
            </Button>
          </div>
        </div>
      </Modal>

      {/* 分享卡 */}
      {score && isShareCardOpen !== null && (
        <Suspense fallback={isShareCardOpen && <LoadingDialog onClose={() => setIsShareCardOpen(false)} />}>
          <ShareCardModal isOpen={isShareCardOpen} onClose={() => setIsShareCardOpen(false)} score={score}
            fallbackTitle={communityTitle ?? undefined} />
        </Suspense>
      )}

    </div>
  );
};

export default EditorPage;
