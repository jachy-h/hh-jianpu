import { AnimatePresence } from 'motion/react';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '../components/ui/Tabs';
import { Button, Input } from '../components/ui/shadcn';
import React, { lazy, Suspense, useState, useCallback, useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useShallow } from 'zustand/react/shallow';
import { parse, type KeyName, type Score } from '@hh-jianpu/core';
import { useStore } from '../store/useStore';
import { SCORE_CATEGORIES } from '../services/scoreLibrary';
import { DEFAULT_INSTRUMENT_ID } from '../services/timbres';
import { ScoreLibrarySaveModal } from '../components/ScoreLibrarySave';
import TopBar from '../components/Layout/TopBar';
import ButtonTip from '../components/ui/ButtonTip';
import Tooltip from '../components/ui/Tooltip';
import DeleteConfirmPopover from '../components/ui/DeleteConfirmPopover';
import { FolderOpen, HardDrive, TriangleAlert, X } from 'lucide-react';
import LoadingDialog from '../components/ui/LoadingDialog';
import Modal from '../components/ui/Modal';
import PracticeTrend from '../components/MyScores/PracticeTrend';
import MyScoresPracticePanel from '../components/MyScores/MyScoresPracticePanel';
import CloudScoreSyncPanel from '../components/MyScores/CloudScoreSyncPanel';
import CloudScoreSyncEntry from '../components/MyScores/CloudScoreSyncEntry';
import CloudScoreSyncConfirmDialog from '../components/MyScores/CloudScoreSyncConfirmDialog';
import CloudScoreManageDialog from '../components/MyScores/CloudScoreManageDialog';
import CloudScoreStatusBadge from '../components/MyScores/CloudScoreStatusBadge';
import { getCloudSyncVisibility } from '../services/cloudScoreSyncPresentation';
import { COMMUNITY_SKELETON_COUNT, CommunityScoreSkeletonItem } from '../components/CommunityScores/CommunityScoreSkeleton';
import { useMediaQuery } from '../hooks/useMediaQuery';
import { scheduleIdleAfterPaint } from '../utils/scheduleAfterPaint';
import { clearPracticeLog, scanPracticeLogFromFileSystem } from '../services/practiceLog';
import { formatScoreMilestone } from '../services/practiceGrowth';
import { loadPracticeSessions } from '../services/practiceSessions';
import {
  clearPersonalPracticeLocalState, queuePersonalPracticeSync, refreshPersonalPracticeView,
} from '../services/practicePersonal';
import { clearPracticeOwnership } from '../services/practiceAccount';
import { MIDI_FEEDBACK_TEXT } from '../services/scoreFileText';
import { usePersonalPracticeState } from '../hooks/usePersonalPracticeState';
import { useCloudScoreSync } from '../hooks/useCloudScoreSync';
import { TREND_SLOT_PX, buildPracticeTrend } from '../services/practiceTrend';
import { searchScoreCatalog } from '../services/scoreCatalogSearch';
import {
  ACTIVE_LIBRARY_TAB_KEY,
  DEFAULT_LIBRARY_TAB_ID,
  MY_SCORES_TAB_ID,
  resolveInitialLibraryTab,
} from '../services/libraryTabPreference';
import type { MyScore } from '../services/myScores';
import { COMMUNITY_TAB_ID, communityText, shouldShowCommunityPracticeCalendar } from '../communityScoresConfig';
import { cloudScoresText } from '../cloudScoresConfig';
import { hasLocalCommunityChanges } from '../services/communityScoreLink';
import { communityConfigured, countCommunityScores } from '../services/communityScores';
import {
  subscribeCommunityAccountChanged, subscribeCommunityPracticeChanged,
} from '../services/communityEvents';
import { communityScorePath, libraryScorePath, myScorePath, scoreNewPath } from '../services/scoreRoutes';
import { probeScoreLibraryEditor, type LibraryCategorySummary, type SaveScoreToLibraryResult } from '../services/scoreLibraryEditor';
import { scanScoresFromFileSystem, clearAllScores, createMyScore, importScoreFile, getFilesystemSyncError, getFilesystemSyncState, reauthorizeFilesystemSync } from '../services/myScores';
import { clearCloudScoreLocalState } from '../services/cloudScoreSync';
import { convertMidiToScore, isMidiScoreFile } from '../services/midiImport';
import { clearAllRecordings, countRecordingClips } from '../services/recordings';
import {
  getStorageLocation,
  abandonStorage,
  type StorageLocation,
} from '../services/storageLocation';
import { changeStorageLocation } from '../services/changeStorageLocation';
import { formatStorageChangeError, storageLocationText as storageCopy } from '../storageLocationConfig';

const QUICK_START_DISMISSED_KEY = 'hh-jianpu:quick-start-dismissed';
const LIBRARY_SAVE_MESSAGE_KEY = 'hh-jianpu:library-save-message';
const LIBRARY_TABS = [
  { id: MY_SCORES_TAB_ID, name: '我的谱子' },
  ...SCORE_CATEGORIES.flatMap(category => [
    ...(category.id === 'examples' ? [{ id: COMMUNITY_TAB_ID, name: communityText.tab }] : []),
    { id: category.id, name: category.name },
  ]),
] as const;
const CommunityScoreList = lazy(() => import('../components/CommunityScores/CommunityScoreList'));
const CommunityLoginDialog = lazy(() => import('../components/CommunityScores/CommunityLoginDialog'));
const CommunityShareDialog = lazy(() => import('../components/CommunityScores/CommunityShareDialog'));
const PagePetLayer = lazy(() => import('../components/PagePet/PagePetLayer'));
const ScoreImportModal = lazy(() => import('../components/ScoreImport/ScoreImportModal').then(module => ({ default: module.ScoreImportModal })));
const MidiKeyModal = lazy(() => import('../components/ScoreImport/MidiKeyModal').then(module => ({ default: module.MidiKeyModal })));
type MidiKeyReview = { filename: string; result: Extract<ReturnType<typeof convertMidiToScore>, { keySelectionRequired: true }> };
const ShareCardModal = lazy(() => import('../components/ShareCard/ShareCardModal').then(module => ({ default: module.ShareCardModal })));
/** 格式化时间戳 */
function formatTime(ts: number): string {
  const d = new Date(ts);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

const MyScoresPage: React.FC = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const [routeNotice, setRouteNotice] = useState<string | null>(() => {
    const notice = (location.state as { notice?: unknown } | null)?.notice;
    return typeof notice === 'string' && notice ? notice : null;
  });
  const {
    myScores, saveError, retrySave, duplicateScore, forceSave, currentScoreId,
    loadMyScore, deleteScore, newScore, refreshMyScores,
  } = useStore(useShallow(state => ({
    myScores: state.myScores,
    saveError: state.saveError,
    retrySave: state.retrySave,
    duplicateScore: state.duplicateScore,
    forceSave: state.forceSave,
    currentScoreId: state.currentScoreId,
    loadMyScore: state.loadMyScore,
    deleteScore: state.deleteScore,
    newScore: state.newScore,
    refreshMyScores: state.refreshMyScores,
  })));

  const [deleteConfirmId, setDeleteConfirmId] = useState<string | null>(null);
  const [includeRecordings, setIncludeRecordings] = useState(false);
  const [deleteRecordingCount, setDeleteRecordingCount] = useState<number | null>(null);
  const [isCountingRecordings, setIsCountingRecordings] = useState(false);
  const deleteCountRequestRef = useRef(0);
  const [searchQuery, setSearchQuery] = useState('');
  const [libraryTab, setLibraryTab] = useState<string>(() => {
    try {
      return resolveInitialLibraryTab(
        localStorage.getItem(ACTIVE_LIBRARY_TAB_KEY),
        LIBRARY_TABS.map((tab) => tab.id),
      );
    } catch {
      // localStorage 不可用时退回默认标签。
      return DEFAULT_LIBRARY_TAB_ID;
    }
  });
  const [backupMessage, setBackupMessage] = useState<string | null>(null);
  const [midiKeyReview, setMidiKeyReview] = useState<MidiKeyReview | null>(null);
  const [isImportOpen, setIsImportOpen] = useState(false);
  const [isLoginOpen, setIsLoginOpen] = useState(false);
  const canShowPagePet = useMediaQuery('(min-width: 640px)');
  const [pagePetReady, setPagePetReady] = useState(false);
  const [shareTarget, setShareTarget] = useState<MyScore | null>(null);
  const [shareCard, setShareCard] = useState<{ readonly score: Score; readonly title: string } | null>(null);
  const [libraryCategories, setLibraryCategories] = useState<readonly LibraryCategorySummary[] | null>(null);
  const [librarySaveTarget, setLibrarySaveTarget] = useState<{ readonly title: string; readonly source: string } | null>(null);
  const [isQuickStartVisible, setIsQuickStartVisible] = useState(() => {
    try {
      return localStorage.getItem(QUICK_START_DISMISSED_KEY) !== '1';
    } catch {
      return true;
    }
  });
  const searchRef = useRef<HTMLInputElement>(null);
  const tabRefs = useRef<Record<string, HTMLButtonElement | null>>({});
  const { isSearching, visibleScores, libraryMatches, activityMarkers } =
    useMemo(() => searchScoreCatalog(myScores, searchQuery), [myScores, searchQuery]);
  // 当前视图（游客或当前账号）的练习记录：仅用于本机未上传记录提示，热力图在个人中心展示。
  const personalPractice = usePersonalPracticeState();
  const cloudSync = useCloudScoreSync();
  const cloudVisibility = communityConfigured
    ? getCloudSyncVisibility(cloudSync)
    : { settled: false, showCard: false, showEntry: false };
  const [cloudConfirmOpen, setCloudConfirmOpen] = useState(false);
  const [cloudManageOpen, setCloudManageOpen] = useState(false);
  const cloudEntryRef = useRef<HTMLButtonElement>(null);
  const cloudCardWasVisibleRef = useRef(false);
  const cloudFocusInCardRef = useRef(false);
  useEffect(() => {
    if (!cloudVisibility.showCard && cloudCardWasVisibleRef.current) {
      if (cloudFocusInCardRef.current) {
        cloudFocusInCardRef.current = false;
        cloudEntryRef.current?.focus({ preventScroll: true });
      }
    }
    cloudCardWasVisibleRef.current = cloudVisibility.showCard;
  }, [cloudVisibility.showCard]);
  const refreshPracticeData = useCallback(() => {
    refreshPersonalPracticeView();
    queuePersonalPracticeSync(0);
  }, []);
  const [communityPracticeRefreshKey, setCommunityPracticeRefreshKey] = useState(0);
  useEffect(() => {
    const handleRefresh = () => setCommunityPracticeRefreshKey(previous => previous + 1);
    const unsubscribeAccount = subscribeCommunityAccountChanged(handleRefresh);
    const unsubscribePractice = subscribeCommunityPracticeChanged(handleRefresh);
    return () => {
      unsubscribeAccount();
      unsubscribePractice();
    };
  }, []);
  // 每条曲谱的练习评分趋势：同步读取会话缓存，不读录音、不解析曲谱。
  // 录音发生在本页之外，返回列表会重新挂载；以 myScores 刷新作为失效信号。
  const practiceTrend = useMemo(
    () => buildPracticeTrend(loadPracticeSessions().sessions),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [myScores],
  );
  // 背景趋势图按固定像素一格排列，整个列表共用一个观察者换算格子数。
  const listRef = useRef<HTMLUListElement>(null);
  const [trendSlotCount, setTrendSlotCount] = useState(0);
  const [communityScoreCount, setCommunityScoreCount] = useState<number>();
  const communityCountRequestRef = useRef(0);
  const refreshCommunityScoreCount = useCallback(() => {
    if (!communityConfigured) return;
    const request = ++communityCountRequestRef.current;
    void countCommunityScores()
      .then((count) => {
        if (request === communityCountRequestRef.current) setCommunityScoreCount(count);
      })
      .catch(() => {
        // 总数获取失败时不显示标签角标，不影响曲谱库其他分类。
      });
  }, []);
  const handleCommunityTotalCountChange = useCallback((total: number | undefined) => {
    if (total === undefined) return;
    communityCountRequestRef.current += 1;
    setCommunityScoreCount(total);
  }, []);
  useEffect(() => {
    refreshCommunityScoreCount();
    return () => { communityCountRequestRef.current += 1; };
  }, [refreshCommunityScoreCount]);
  const libraryTabs = useMemo(
    () => LIBRARY_TABS.map((tab) => ({
      ...tab,
      count: tab.id === MY_SCORES_TAB_ID
        ? myScores.length
        : tab.id === COMMUNITY_TAB_ID
          ? communityScoreCount ?? 0
          : SCORE_CATEGORIES.find((category) => category.id === tab.id)?.scores.length ?? 0,
    })),
    [communityScoreCount, myScores.length],
  );

  // ---- 存储位置 ----
  const [storageLocation, setStorageLocation] = useState<StorageLocation>({ type: 'localStorage' });
  const [isChangingStorage, setIsChangingStorage] = useState(false);
  const [storageError, setStorageError] = useState<string | null>(null);
  const [directoryPermissionDenied, setDirectoryPermissionDenied] = useState(false);

  // ---- 放弃存储确认弹框 ----
  const [isAbandonDialogOpen, setIsAbandonDialogOpen] = useState(false);
  const [abandonInput, setAbandonInput] = useState('');
  const [abandonError, setAbandonError] = useState(false);
  const [isAbandoning, setIsAbandoning] = useState(false);

  // 路由提示只读取一次，并清除历史状态，刷新后不再重复出现。
  useEffect(() => {
    if (!routeNotice) return;
    navigate(location.pathname, { replace: true, state: null });
  }, [location.pathname, navigate, routeNotice]);

  useEffect(() => {
    if (canShowPagePet && !pagePetReady) {
      // 宽屏也等首屏进入空闲后才下载并挂载黑猫，避免和列表首屏抢资源。
      return scheduleIdleAfterPaint(() => setPagePetReady(true));
    }
  }, [canShowPagePet, pagePetReady]);

  useEffect(() => scheduleIdleAfterPaint(() => {
    const { instrumentId, preloadInstrument } = useStore.getState();
    if (instrumentId === DEFAULT_INSTRUMENT_ID) void preloadInstrument();
  }), []);

  // ---- 挂载时刷新曲谱列表 ----
  useEffect(() => {
    const init = async () => {
      const loc = await getStorageLocation();
      setStorageLocation(loc);
      if (loc.type === 'fileSystem') {
        // 有本地目录：扫描目录文件，合并到 localStorage 后刷新列表
        const scan = await scanScoresFromFileSystem();
        await scanPracticeLogFromFileSystem();
        setDirectoryPermissionDenied(getFilesystemSyncState().permissionDenied);
        setStorageError(getFilesystemSyncError());
        if (scan.conflictCopies > 0) {
          setBackupMessage(`发现 ${scan.conflictCopies} 首曲谱在浏览器与目录中的内容不同，已将较旧版本保留为“冲突副本”`);
        }
        refreshPracticeData();
      }
      // 无论何种模式，均从 localStorage 刷新 store
      refreshMyScores();
      void import('../services/practiceSync')
        .then(module => module.syncPracticeCloud())
        .catch(() => undefined);
    };
    void init();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ---- 本机开发环境：探测公共曲谱保存接口 ----
  useEffect(() => {
    if (!import.meta.env.DEV) return;
    let cancelled = false;
    void probeScoreLibraryEditor().then((categories) => {
      if (!cancelled && categories) setLibraryCategories(categories);
    });
    return () => { cancelled = true; };
  }, []);

  // ---- 保存到曲谱库并刷新后，恢复提示信息 ----
  useEffect(() => {
    try {
      const message = sessionStorage.getItem(LIBRARY_SAVE_MESSAGE_KEY);
      if (message) {
        sessionStorage.removeItem(LIBRARY_SAVE_MESSAGE_KEY);
        setBackupMessage(message);
      }
    } catch {
      // sessionStorage 不可用时忽略。
    }
  }, []);

  // ---- 记住离开时所在的标签页 ----
  useEffect(() => {
    try {
      localStorage.setItem(ACTIVE_LIBRARY_TAB_KEY, libraryTab);
    } catch {
      // 存储不可用时只在本次页面生效。
    }
  }, [libraryTab]);

  // ---- 背景趋势图：按列表宽度换算格子数（格子宽度固定为 6px） ----
  useLayoutEffect(() => {
    const list = listRef.current;
    if (!list) return;
    const measure = () => {
      const width = list.clientWidth;
      setTrendSlotCount(width > 0 ? Math.max(1, Math.floor(width / TREND_SLOT_PX)) : 0);
    };
    measure();
    if (typeof ResizeObserver === 'function') {
      const observer = new ResizeObserver(measure);
      observer.observe(list);
      return () => observer.disconnect();
    }
    window.addEventListener('resize', measure);
    return () => window.removeEventListener('resize', measure);
  }, [libraryTab, visibleScores.length]);

  // ---- Cmd/Ctrl + K 聚焦搜索 ----
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (!(event.metaKey || event.ctrlKey) || event.key.toLowerCase() !== 'k') return;
      const target = event.target as HTMLElement | null;
      if (target && target !== searchRef.current && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)) return;
      if (document.querySelector('dialog[open], [role="dialog"][aria-modal="true"]')) return;
      event.preventDefault();
      searchRef.current?.focus();
      searchRef.current?.select();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  // ---- 删除 ----
  const handleDeleteClick = useCallback((id: string) => {
    const request = ++deleteCountRequestRef.current;
    setIncludeRecordings(false);
    setDeleteConfirmId(id);
    setDeleteRecordingCount(null);
    setIsCountingRecordings(true);
    void countRecordingClips(id)
      .then((count) => {
        if (request !== deleteCountRequestRef.current) return;
        setDeleteRecordingCount(count);
      })
      .catch(() => {
        if (request !== deleteCountRequestRef.current) return;
        setDeleteRecordingCount(null);
      })
      .finally(() => {
        if (request === deleteCountRequestRef.current) setIsCountingRecordings(false);
      });
  }, []);

  const resetDeletePrompt = useCallback(() => {
    deleteCountRequestRef.current += 1;
    setDeleteConfirmId(null);
    setDeleteRecordingCount(null);
    setIsCountingRecordings(false);
  }, []);

  const handleDeleteConfirm = useCallback(
    (id: string, deleteRecordings: boolean) => {
      deleteScore(id, { deleteRecordings });
      resetDeletePrompt();
    },
    [deleteScore, resetDeletePrompt]
  );

  // ---- 打开 ----
  const handleOpen = useCallback(
    (id: string) => {
      loadMyScore(id);
      navigate(myScorePath(id));
    },
    [loadMyScore, navigate]
  );

  const handlePracticeCard = useCallback(() => {
    if (!shareTarget) return;
    setShareTarget(null);
    const parsed = parse(shareTarget.source);
    if (!parsed.score || parsed.errors.length > 0) {
      setBackupMessage('这首曲谱还有解析错误，修正后再分享');
      return;
    }
    setShareCard({ score: parsed.score, title: shareTarget.title });
  }, [shareTarget]);

  // ---- 新建 ----
  const handleNew = useCallback(() => {
    newScore();
    navigate(scoreNewPath(), { state: { openEditor: true } });
  }, [newScore, navigate]);

  const handleDismissQuickStart = useCallback(() => {
    setIsQuickStartVisible(false);
    try {
      localStorage.setItem(QUICK_START_DISMISSED_KEY, '1');
    } catch {
      // 存储不可用时只在本次页面隐藏。
    }
  }, []);

  // ---- 曲谱库标签页 ----
  const selectLibraryTab = useCallback((id: string) => {
    setLibraryTab(id);
    if (isSearching) setSearchQuery('');
  }, [isSearching]);

  const handleViewCommunity = useCallback(() => {
    setShareTarget(null);
    selectLibraryTab(COMMUNITY_TAB_ID);
    requestAnimationFrame(() => tabRefs.current[COMMUNITY_TAB_ID]?.focus());
  }, [selectLibraryTab]);

  const handleOpenCommunity = useCallback((id: string) => {
    navigate(communityScorePath(id));
  }, [navigate]);

  const handleReturnToEdit = useCallback(() => {
    if (!shareTarget) return;
    const target = shareTarget;
    setShareTarget(null);
    loadMyScore(target.id);
    navigate(myScorePath(target.id));
  }, [loadMyScore, navigate, shareTarget]);

  const handleOpenPublished = useCallback((shortId: string) => {
    setShareTarget(null);
    navigate(communityScorePath(shortId));
  }, [navigate]);


  // ---- 存入公共曲谱库（仅本机开发环境） ----
  const handleOpenLibrarySave = useCallback((score: MyScore) => {
    const current = useStore.getState();
    setLibrarySaveTarget({
      title: score.title,
      source: current.currentScoreId === score.id ? current.source : score.source,
    });
  }, []);

  const handleLibrarySaved = useCallback((result: SaveScoreToLibraryResult) => {
    setLibrarySaveTarget(null);
    const message = `已复制到「${result.category.name}」：${result.path}`;
    try {
      if (result.ready) {
        sessionStorage.setItem(LIBRARY_SAVE_MESSAGE_KEY, `${message}（页面已刷新）`);
        window.location.reload();
        return;
      }
    } catch {
      // 无法写入 sessionStorage 时，退化为页面内提示。
    }
    setBackupMessage(result.ready ? message : `${message}；开发服务器仍在重建，请稍后手动刷新查看`);
  }, []);

  const handleImportScore = async (file: File) => {
    if (isMidiScoreFile(file.name)) {
      const result = convertMidiToScore(await file.arrayBuffer(), file.name);
      if (result.keySelectionRequired) {
        setMidiKeyReview({ filename: file.name, result });
        return;
      }
      createMyScore(result.source, result.title);
      setBackupMessage([`已将「${result.title}」导入为简谱`, ...result.warnings].join('；'));
    } else {
      const result = importScoreFile(await file.text());
      refreshPracticeData();
      setBackupMessage(`导入 ${result.imported} 首，跳过 ${result.skipped} 首`);
    }
    refreshMyScores();
  };

  const handleConfirmMidiKey = (key: KeyName) => {
    if (!midiKeyReview) return;
    const result = convertMidiToScore(midiKeyReview.result.buffer, midiKeyReview.filename, { key });
    if (result.keySelectionRequired) throw new Error(result.warnings[0] ?? MIDI_FEEDBACK_TEXT.unmapped);
    createMyScore(result.source, result.title);
    refreshMyScores();
    setMidiKeyReview(null);
    setBackupMessage([`已将「${result.title}」导入为简谱`, ...result.warnings].join('；'));
  };

  const handleCloseMidiKey = useCallback(() => setMidiKeyReview(null), []);

  const handleReauthorizeDirectory = useCallback(async () => {
    const granted = await reauthorizeFilesystemSync();
    if (granted) {
      setDirectoryPermissionDenied(false);
      setStorageError(null);
      refreshMyScores();
      return;
    }
    setStorageError('仍未获得目录权限：请在浏览器提示中允许访问，或点“更改存储位置”重新选择目录');
  }, [refreshMyScores]);

  // ---- 更改存储位置 ----
  const handleChangeStorage = useCallback(async () => {
    setStorageError(null);
    setIsChangingStorage(true);
    try {
      const { location, backupError } = await changeStorageLocation();
      refreshPracticeData();
      setStorageLocation(location);
      setDirectoryPermissionDenied(false);
      setStorageError(backupError ? storageCopy.backupFailed(backupError) : null);
    } catch (e) {
      const message = formatStorageChangeError(e);
      if (message) setStorageError(message);
    } finally {
      setIsChangingStorage(false);
    }
  }, [refreshPracticeData]);

  // ---- 放弃存储 ----
  const handleAbandonStorage = useCallback(async () => {
    if (isAbandoning || abandonInput !== 'DELETE') return;
    setIsAbandoning(true);
    try {
      await abandonStorage();
      clearCloudScoreLocalState();
      await clearAllRecordings();
      clearAllScores();
      clearPersonalPracticeLocalState();
      clearPracticeOwnership();
      clearPracticeLog();
      refreshPersonalPracticeView();
      setStorageLocation({ type: 'localStorage' });
      setIsAbandonDialogOpen(false);
      setAbandonInput('');
      refreshMyScores();
    } catch {
      setAbandonError(true);
    } finally {
      setIsAbandoning(false);
    }
  }, [abandonInput, isAbandoning, refreshMyScores]);

  const handleLoadLibraryScore = useCallback((categoryId: string, scoreId: string) => {
    navigate(libraryScorePath(categoryId, scoreId));
  }, [navigate]);

  return (
    <div className="hh-panel-enter flex h-dvh flex-col bg-canvas">
      <TopBar warm />

      <main className="relative z-10 flex-1 overflow-y-auto overflow-x-hidden overscroll-contain">
        {/* 黑猫固定在右下角（≥640px）；练习记录贴近视口底部，长列表在它上方滚动。 */}
        {canShowPagePet && pagePetReady && <Suspense fallback={null}><PagePetLayer /></Suspense>}
        <div data-page-pet-content className="pointer-events-none relative z-10 mx-auto max-w-3xl space-y-6 px-[var(--ui-gutter)] pt-6 pb-[calc(1.5rem+env(safe-area-inset-bottom))] [&>*]:pointer-events-auto">
          {routeNotice && (
            <div role="alert" className="flex items-center justify-between gap-3 rounded-lg border border-divider bg-warning-soft px-4 py-3 text-sm text-error">
              <span>{routeNotice}</span>
              <Button variant="unstyled" size={null}
                type="button"
                onClick={() => setRouteNotice(null)}
                className="shrink-0 rounded px-2 py-1 text-xs text-secondary hover:bg-control hover:text-ink"
              >
                关闭
              </Button>
            </div>
          )}
          {/* 首次使用 / 快速开始 */}
          {isQuickStartVisible && (
            <section
              aria-labelledby="quick-start-heading"
              className="relative rounded-lg border border-divider bg-score-paper px-4 py-4 sm:px-5"
            >
              <Button variant="unstyled" size={null}
                type="button"
                onClick={handleDismissQuickStart}
                aria-label="关闭快速开始"
                className="absolute right-1 top-1 grid size-10 place-items-center rounded-md active:bg-selection-hover text-secondary transition-colors hover:bg-control hover:text-ink focus-visible:outline focus-visible:outline-2 focus-visible:outline-focus"
              >
                <svg aria-hidden="true" className="h-3.5 w-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <path d="M6 6l12 12M18 6L6 18" strokeLinecap="round" />
                </svg>
              </Button>
              <div className="flex flex-col gap-3 pr-6 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex min-w-0 items-start gap-3">
                  <span aria-hidden="true" className="grid h-9 w-9 shrink-0 place-items-center rounded-md bg-accent font-mono text-lg font-bold text-ink">5·</span>
                  <div className="min-w-0">
                  <h2 id="quick-start-heading" className="text-base font-medium text-ink">
                    第一次用？先听一首《小星星》
                  </h2>
                  <p className="mt-1 text-xs leading-5 text-secondary">
                    点播放，音符会逐个高亮；想自己写谱，可以先看一遍 30 秒上手。
                  </p>
                  </div>
                </div>
                <div className="flex flex-wrap gap-2">
                  <Button variant="default" size="responsive"
                    type="button"
                    onClick={() => handleLoadLibraryScore('examples', 'l_mxpsrp0s4c7f')}
                  >
                    试试小星星
                  </Button>
                  <Button variant="outline" size="responsive"
                    type="button"
                    onClick={() => navigate('/help')}
                  >
                    看帮助
                  </Button>
                </div>
              </div>
            </section>
          )}

          {/* 公共曲谱分类（由资源配置生成） */}
          <Tabs value={libraryTab} onValueChange={selectLibraryTab} asChild>
          <section aria-labelledby="score-library-heading">
            <h2 id="score-library-heading" className="sr-only">曲谱库</h2>
            <div className="sticky top-0 z-30 -mx-[var(--ui-gutter)] space-y-3 bg-canvas px-[var(--ui-gutter)] pb-3 pt-2">
            <div className="grid items-center gap-2 md:grid-cols-[minmax(0,1fr)_15rem] md:gap-3">
              <TabsList aria-label="曲谱库" className="w-full min-w-0">
                {libraryTabs.map((tab) => {
                  const selected = !isSearching && libraryTab === tab.id;
                  return (
                    <Tooltip key={tab.id} content="清除搜索并查看该分类" placement="bottom" disabled={!isSearching}>
                      <TabsTrigger
                        value={tab.id}
                        ref={node => { tabRefs.current[tab.id] = node; }}
                        id={"library-tab-" + tab.id}
                        aria-selected={selected}
                        aria-controls={isSearching ? undefined : "library-panel-" + tab.id}
                        onClick={() => { if (isSearching && libraryTab === tab.id) selectLibraryTab(tab.id); }}
                        className="min-w-0 flex-1 px-1"
                      >
                        <span className="truncate">{tab.name}</span>
                        {tab.count > 0 && (
                          <span className="shrink-0 text-xs font-medium tabular-nums max-[479px]:sr-only">
                            {tab.count}
                          </span>
                        )}
                      </TabsTrigger>
                    </Tooltip>
                  );
                })}
              </TabsList>
              <label className="relative w-full">
                <span className="sr-only">按标题搜索曲谱</span>
                <svg aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-secondary" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <circle cx="11" cy="11" r="7" />
                  <path d="m20 20-4-4" strokeLinecap="round" />
                </svg>
                <Input
                  ref={searchRef}
                  type="text"
                  value={searchQuery}
                  onChange={(event) => setSearchQuery(event.target.value)}
                  placeholder="按标题搜索曲谱"
                  aria-label="按标题搜索曲谱"
                  aria-keyshortcuts="Meta+K Control+K"
                  autoComplete="off"
                  className="h-9 w-full max-md:h-10 rounded-md border border-control-border bg-paper py-2 pl-8 pr-14 text-sm text-ink transition-colors duration-150 placeholder:text-secondary hover:border-link focus-visible:outline-2 focus-visible:outline-focus"
                />
                <Tooltip content="Command / Ctrl + K" placement="bottom">
                  <kbd className="absolute right-2 top-1/2 hidden -translate-y-1/2 rounded border border-divider bg-score-paper/80 px-1.5 py-0.5 text-xs text-secondary sm:inline-block">
                    ⌘K
                  </kbd>
                </Tooltip>
              </label>
            </div>
            {!isSearching && libraryTab === MY_SCORES_TAB_ID && (
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-2">
                  {myScores.length > 0 && (
                    <span className="text-xs text-secondary">
                      共 {myScores.length} 首
                    </span>
                  )}
                  <Button variant="default" size="md"
                    onClick={handleNew}
                  >
                    新建曲谱
                  </Button>
                  <ButtonTip
                    tipContent="导入 JSON / JSONC 曲谱、备份或 MIDI 文件"
                    onClick={() => setIsImportOpen(true)}
                    variant="secondary"
                    size="md"
                  >
                    导入曲谱
                  </ButtonTip>
                </div>
                <div className="flex min-w-0 max-w-full flex-wrap items-center justify-end gap-2">
                  {cloudVisibility.showEntry && (
                    <CloudScoreSyncEntry ref={cloudEntryRef} onOpenManage={() => setCloudManageOpen(true)} />
                  )}
                  <div className="flex min-w-0 items-center gap-2 rounded-lg border border-divider bg-paper py-1 pl-3 pr-2 text-xs">
                    <Tooltip placement="bottom" content={storageLocation.type === 'localStorage'
                      ? '曲谱保存在当前浏览器中'
                      : '存储位置：本地文件夹「' + storageLocation.directoryName + '」'}>
                      <span className="inline-flex min-w-0 items-center gap-1.5 text-secondary">
                        {storageLocation.type === 'localStorage'
                          ? <><HardDrive size={15} aria-hidden />浏览器存储</>
                          : <><FolderOpen size={15} className="shrink-0" aria-hidden />
                            <span className="max-w-[min(9rem,28vw)] truncate">{storageLocation.directoryName}</span></>}
                      </span>
                    </Tooltip>
                    <span aria-hidden className="h-4 w-px shrink-0 bg-divider" />
                    <Button variant="unstyled" size={null} type="button" onClick={handleChangeStorage} disabled={isChangingStorage}
                      className="min-h-6 shrink-0 rounded px-1 font-medium text-link hover:bg-selection disabled:opacity-50">
                      {isChangingStorage ? storageCopy.changing : storageCopy.change}
                    </Button>
                    {storageLocation.type !== 'localStorage' && (
                      <Button variant="unstyled" size={null} type="button" disabled={isChangingStorage}
                        onClick={() => { setIsAbandonDialogOpen(true); setAbandonInput(''); setAbandonError(false); }}
                        className="min-h-6 shrink-0 rounded px-1 text-secondary hover:bg-error-soft hover:text-error">
                        放弃存储
                      </Button>
                    )}
                  </div>
                </div>
              </div>
            )}
            </div>

            {isSearching ? (
              <div aria-live="polite">
                <div className="mb-2 flex items-center justify-between gap-3">
                  <p className="text-xs text-secondary">匹配「{searchQuery.trim()}」的曲谱</p>
                  <span className="shrink-0 text-xs text-secondary">
                    {visibleScores.length + libraryMatches.length} 首
                  </span>
                </div>
                {visibleScores.length === 0 && libraryMatches.length === 0 ? (
                  <p className="rounded-lg border border-dashed border-divider bg-score-paper px-4 py-5 text-sm text-secondary">
                    没有匹配的曲谱
                  </p>
                ) : (
                  <div className="space-y-4">
                    {visibleScores.length > 0 && (
                      <div>
                        <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-secondary">我的谱子</p>
                        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                          {visibleScores.map((score) => {
                            return (
                              <div
                                key={score.id}
                                className="flex w-full flex-wrap items-center gap-2 rounded-lg border border-divider bg-score-paper px-4 py-3 text-left text-sm transition-colors hover:border-link/40 hover:bg-link-soft"
                              >
                                <Button variant="unstyled" size={null}
                                  type="button"
                                  onClick={() => handleOpen(score.id)}
                                  className="flex min-w-0 flex-1 items-center gap-2 text-left focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
                                  aria-label={`打开我的谱子：${score.title}`}
                                >
                                  <span className="text-base" aria-hidden="true">🎼</span>
                                  <span className="min-w-0 flex-1 truncate text-ink">{score.title}</span>
                                </Button>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    )}
                    {libraryMatches.length > 0 && (
                      <div>
                        {visibleScores.length > 0 && (
                          <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-secondary">公共曲谱</p>
                        )}
                        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                          {libraryMatches.map(({ category, score }) => {
                            return (
                              <div
                                key={`${category.id}-${score.id}`}
                                className="flex w-full flex-wrap items-center gap-2 rounded-lg border border-divider bg-score-paper px-4 py-3 text-left text-sm transition-colors hover:border-link/40 hover:bg-link-soft"
                              >
                                <Button variant="unstyled" size={null}
                                  type="button"
                                  onClick={() => handleLoadLibraryScore(category.id, score.id)}
                                  className="flex min-w-0 flex-1 items-center gap-2 text-left focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
                                  aria-label={`加载${category.name}：${score.name}${score.attribution ? `（${score.attribution}）` : ''}`}
                                >
                                  <span className="text-base" aria-hidden="true">🎵</span>
                                  <span className="min-w-0 flex-1 truncate text-ink">{score.name}</span>
                                </Button>
                                <span className="shrink-0 text-xs text-secondary">{category.name}</span>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>
            ) : (
              SCORE_CATEGORIES.map(category => (
                <TabsContent forceMount value={category.id}
                  key={category.id}
                  id={`library-panel-${category.id}`}
                  aria-labelledby={`library-tab-${category.id}`}
                  hidden={libraryTab !== category.id}
                >
                  {category.scores.length === 0 ? (
                    <p className="rounded-lg border border-dashed border-divider bg-score-paper px-4 py-5 text-sm text-secondary">
                      {category.name}曲谱待补充
                    </p>
                  ) : (
                    <>
                      <div className="mb-3 flex min-h-[26px] items-center pl-4">
                        <span className="text-xs text-secondary">共 {category.scores.length} 首</span>
                      </div>
                      <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                        {category.scores.map(score => (
                          <div
                            key={score.id}
                            className="flex w-full flex-wrap items-center gap-2 px-4 py-3 bg-score-paper border border-divider rounded-lg hover:border-link/40 hover:bg-link-soft transition-colors text-sm text-left"
                          >
                            <Button variant="unstyled" size={null}
                              type="button"
                              onClick={() => handleLoadLibraryScore(category.id, score.id)}
                              className="flex min-w-0 flex-1 items-center gap-2 text-left focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
                              aria-label={`加载${category.name}：${score.name}${score.attribution ? `（${score.attribution}）` : ''}`}
                            >
                              <span className="text-base" aria-hidden="true">🎵</span>
                              <span className="min-w-0 flex-1 text-ink truncate">{score.name}</span>
                            </Button>
                          </div>
                        ))}
                      </div>
                    </>
                  )}
                </TabsContent>
              ))
            )}

            <TabsContent forceMount value={COMMUNITY_TAB_ID}
              id={`library-panel-${COMMUNITY_TAB_ID}`}
              aria-labelledby={`library-tab-${COMMUNITY_TAB_ID}`}
              hidden={isSearching || libraryTab !== COMMUNITY_TAB_ID}
            >
              {!isSearching && libraryTab === COMMUNITY_TAB_ID && (
                <Suspense fallback={(
                  <div role="status" aria-label={communityText.loading} aria-busy="true">
                    <ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3" aria-hidden="true">
                      {Array.from({ length: COMMUNITY_SKELETON_COUNT }, (_, index) => (
                        <CommunityScoreSkeletonItem key={index} index={index} />
                      ))}
                    </ul>
                  </div>
                )}>
                  <CommunityScoreList
                    onOpen={handleOpenCommunity}
                    onTotalCountChange={handleCommunityTotalCountChange}
                  />
                </Suspense>
              )}
            </TabsContent>

            {/* 我的谱子面板 */}
            <TabsContent forceMount value={MY_SCORES_TAB_ID}
              id={`library-panel-${MY_SCORES_TAB_ID}`}
              aria-labelledby={`library-tab-${MY_SCORES_TAB_ID}`}
              hidden={isSearching || libraryTab !== MY_SCORES_TAB_ID}
            >
              <div
                onFocus={() => { cloudFocusInCardRef.current = true; }}
                onBlur={(event) => {
                  if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
                    cloudFocusInCardRef.current = false;
                  }
                }}
              >
                {cloudVisibility.showCard && (
                  <CloudScoreSyncPanel
                    onOpenLogin={() => setIsLoginOpen(true)}
                    onOpenConfirm={() => setCloudConfirmOpen(true)}
                    onOpenManage={() => setCloudManageOpen(true)}
                  />
                )}
              </div>
              {backupMessage && <p className="mb-3 text-xs text-secondary" role="status">{backupMessage}</p>}
              {saveError && (
                <div role="alert" className="mb-3 rounded-lg bg-warning-soft px-3 py-2 text-xs text-error">
                  {saveError} <Button variant="unstyled" size={null} onClick={retrySave} className="underline">重试保存</Button>
                </div>
              )}
              {duplicateScore && (
                <div role="status" className="mb-3 flex flex-wrap items-center gap-2 rounded-lg bg-warning-soft px-3 py-2 text-xs text-warning">
                  <span>
                    检测到与「{duplicateScore.title}」完全相同的谱，本次修改没有保存。内容仍保留在当前编辑器中。
                  </span>
                  <Button variant="unstyled" size={null} onClick={forceSave} className="font-medium underline">保存</Button>
                </div>
              )}
              {storageError && (
                <div className="mb-3 flex items-center gap-2 rounded-lg border border-divider bg-warning-soft py-2 pl-3 pr-2 text-xs leading-5 text-warning">
                  <TriangleAlert size={16} className="shrink-0" aria-hidden />
                  <span role="status" className="min-w-0 flex-1 break-words">
                    {directoryPermissionDenied
                      ? '需要文件夹访问权限才能继续备份。你也可以更改存储位置。'
                      : storageError}
                  </span>
                  {directoryPermissionDenied && (
                    <Button variant="unstyled" size={null} type="button" onClick={() => void handleReauthorizeDirectory()}
                      className="shrink-0 rounded-md border border-current/30 px-2 py-1 font-medium hover:bg-paper/60">
                      重新授权
                    </Button>
                  )}
                  <Button variant="unstyled" size={null} type="button" aria-label="关闭提示" onClick={() => setStorageError(null)}
                    className="grid size-7 shrink-0 place-items-center rounded-md hover:bg-paper/60">
                    <X size={15} aria-hidden />
                  </Button>
                </div>
              )}

              {myScores.length === 0 ? (
                <div className="flex flex-col items-center justify-center py-16 gap-3 bg-score-paper border border-dashed border-divider rounded-lg text-secondary">
                  <span className="text-4xl">🎼</span>
                  <p className="text-sm">还没有保存的曲谱</p>
                  <p className="text-xs text-center px-4">新建曲谱、导入曲谱，或在示例基础上编辑后自动保存</p>
                  <ButtonTip
                    tipContent="创建新曲谱"
                    position="top"
                    onClick={handleNew}
                    variant="primary"
                    size="md"
                    className="mt-2"
                  >
                    ＋ 新建曲谱
                  </ButtonTip>
                </div>
              ) : (
                visibleScores.length === 0 ? (
                  <p className="py-8 text-center text-sm text-secondary">没有匹配的曲谱</p>
                ) : <ul ref={listRef} className="space-y-2">
                  {visibleScores.map((score) => {
                    const isActive = score.id === currentScoreId;
                    const activity = activityMarkers.get(score.id) ?? null;
                    const practicedAt = score.lastPracticedAt ?? 0;
                    const practiceIsLatest = practicedAt > score.updatedAt;
                    const latestAt = practiceIsLatest ? practicedAt : score.updatedAt;
                    const milestone = formatScoreMilestone(score.practiceCount);
                    const community = score.community;
                    const communityStatus = community
                      ? community.role === 'owner'
                        ? communityText.communityOwnerStatus(community.version, hasLocalCommunityChanges(score))
                        : community.role === 'subscriber'
                          ? communityText.communityUpdatedStatus(community.shortId, community.version)
                          : communityText.communityForkStatus(community.shortId, community.version)
                      : null;

                    return (
                      <li
                        key={score.id}
                        className={`relative flex flex-col gap-2 overflow-hidden rounded-lg border bg-score-paper focus-within:border-link px-3 py-3 transition-colors sm:flex-row sm:items-center sm:gap-3 sm:px-4 ${
                          isActive
                            ? 'border-link/40 bg-link-soft'
                            : 'border-divider hover:border-link/30 hover:bg-control'
                        }`}
                      >
                        {/* 背景练习趋势：绝对定位，不占文档流、不改变行高。 */}
                        <PracticeTrend points={practiceTrend.get(score.id) ?? []} slotCount={trendSlotCount} />
                        {/* 当前指示器 + 标题区域 */}
                        <div className="relative z-10 flex min-w-0 flex-1 items-center gap-3">
                          <span
                            className={`h-2 w-2 flex-shrink-0 rounded-full ${
                              isActive ? 'bg-link' : 'bg-divider'
                            }`}
                          />
                          <div className="min-w-0 flex-1">
                            <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
                              <Tooltip content={score.title} placement="top">
                                <Button variant="unstyled"
                                  className="min-w-0 shrink truncate text-left text-base font-medium text-ink after:absolute after:inset-0 hover:text-link"
                                  onClick={() => handleOpen(score.id)}
                                >
                                  {score.title}
                                </Button>
                              </Tooltip>
                              {activity && (
                                <span className="shrink-0 rounded-full bg-link-soft px-1.5 py-0.5 text-xs font-medium leading-none text-link">
                                  {activity.label}
                                </span>
                              )}
                              {milestone && (
                                <span
                                  data-score-milestone=""
                                  className="shrink-0 rounded-full bg-link-soft px-1.5 py-0.5 text-xs font-medium leading-none text-link"
                                >
                                  {milestone}
                                </span>
                              )}
                              {cloudSync.enabled && cloudSync.itemStates[score.id] && cloudSync.itemStates[score.id].status !== 'synced' && (() => {
                                const item = cloudSync.itemStates[score.id]!;
                                const tooltip = item.status === 'invalid' && item.reason
                                  ? item.reason
                                  : cloudScoresText.itemTooltip[item.status];
                                return (
                                  <Tooltip content={tooltip} placement="top">
                                    <span className="inline-flex shrink-0" data-cloud-score-status={item.status}>
                                      <CloudScoreStatusBadge status={item.status} short />
                                    </span>
                                  </Tooltip>
                                );
                              })()}
                            </div>
                            <p className="mt-0.5 text-xs text-secondary">
                              {practiceIsLatest ? '练习于' : '更新于'} {formatTime(latestAt)}
                            </p>
                            {communityStatus && (
                              <p data-community-local-status="" className="mt-0.5 text-xs leading-4 text-secondary">
                                {communityStatus}
                              </p>
                            )}
                          </div>
                        </div>

                        {/* 操作按钮：移动端单独占一行，避免挤压标题。 */}
                        <div className="relative z-10 flex flex-wrap items-center justify-end gap-1 pl-5 sm:shrink-0 sm:pl-0">
                          <ButtonTip tipContent={communityText.shareTip} onClick={() => setShareTarget(score)} variant="ghost" size="sm">分享/打印</ButtonTip>
                          {libraryCategories && (
                            <ButtonTip
                              tipContent="复制一份到公共曲谱库（仅本机开发环境可用）"
                              position="top"
                              onClick={() => handleOpenLibrarySave(score)}
                              variant="ghost"
                              size="sm"
                              className="text-link border border-divider hover:bg-link-soft"
                            >
                              存入曲谱库
                            </ButtonTip>
                          )}
                          <DeleteConfirmPopover
                            open={deleteConfirmId === score.id}
                            onOpenChange={next => { if (!next) resetDeletePrompt(); }}
                            trigger={(
                              <Button
                                type="button"
                                variant="ghost"
                                size="sm"
                                aria-expanded={deleteConfirmId === score.id}
                                onClick={() => handleDeleteClick(score.id)}
                                className={`border border-divider hover:border-divider hover:bg-error-soft hover:text-error ${
                                  deleteConfirmId === score.id ? 'bg-selection text-error' : 'text-secondary'
                                }`}
                              >
                                删除
                              </Button>
                            )}
                            prompt="删除这首曲谱？"
                            detail={`《${score.title || '未命名曲谱'}》`}
                            description={isCountingRecordings ? '正在检查录音…'
                              : deleteRecordingCount === null ? '未能读取录音数量。仅删除曲谱，保留所有录音。'
                              : deleteRecordingCount === 0 ? '曲谱删除后无法恢复。'
                              : includeRecordings ? '曲谱和录音删除后均无法恢复。'
                              : '曲谱删除后无法恢复。录音仍可在「我的练习」中查看。'}
                            extra={!!deleteRecordingCount && !isCountingRecordings ? (
                              <label className="flex cursor-pointer items-center gap-2 text-sm">
                                <input type="checkbox" checked={includeRecordings}
                                  onChange={event => setIncludeRecordings(event.target.checked)} />
                                同时删除 {deleteRecordingCount} 条录音
                              </label>
                            ) : undefined}
                            confirmLabel={includeRecordings ? '删除曲谱和录音' : '删除曲谱'}
                            confirmDisabled={isCountingRecordings}
                            onCancel={resetDeletePrompt}
                            onConfirm={() => handleDeleteConfirm(score.id, includeRecordings && !!deleteRecordingCount)}
                          />
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
            </TabsContent>
          </section>
          </Tabs>

          {shouldShowCommunityPracticeCalendar(libraryTab, isSearching) && (
            <div className="my-scores-footer sticky bottom-0 z-20 -mx-4 space-y-2 bg-canvas px-4 pb-[calc(0.5rem+env(safe-area-inset-bottom))] pt-3 before:pointer-events-none before:absolute before:inset-x-0 before:bottom-full before:h-8 before:bg-gradient-to-t before:from-canvas before:to-transparent before:content-[''] sm:space-y-3">
              {/* 社区分类显示公开汇总；个人热力图在个人中心（/me）展示 */}
              <MyScoresPracticePanel
                libraryTab={libraryTab}
                isSearching={isSearching}
                communityRefreshKey={communityPracticeRefreshKey}
              />
            </div>
          )}
        </div>
      </main>

      {/* 底部提示 */}
      {/* <footer className="px-4 py-2 border-t border-barline bg-paper text-center">
        <p className="text-xs text-secondary">
          极简动态谱
        </p>
      </footer> */}

      {/* 放弃存储确认弹框 */}
      <Modal
        open={isAbandonDialogOpen}
        onClose={() => { if (!isAbandoning) { setIsAbandonDialogOpen(false); setAbandonInput(''); } }}
        labelledBy="abandon-storage-title"
        describedBy="abandon-storage-desc"
        className="max-w-md"
      >
        <form className="overflow-y-auto p-5 sm:p-6" onSubmit={event => {
          event.preventDefault();
          void handleAbandonStorage();
        }}>
          <h3 id="abandon-storage-title" className="text-lg font-semibold text-ink">放弃存储并删除本地数据？</h3>
          <p id="abandon-storage-desc" className="mt-2 text-sm leading-6 text-secondary">
            此操作无法撤销。请先备份需要保留的曲谱和录音。
          </p>
          <div className="my-4 space-y-3 rounded-lg bg-error-soft p-4 text-sm leading-5">
            {storageLocation.type !== 'localStorage' && <div>
              <p className="break-all font-semibold text-error">本地目录「{storageLocation.directoryName}」</p>
              <p className="mt-1">删除应用登记的曲谱、练习记录文件和整个「录音」文件夹，包括其中的其他文件。</p>
            </div>}
            <div>
              <p className="font-semibold text-error">当前浏览器</p>
              <p className="mt-1">清除曲谱、录音、本地练习数据和存储设置。</p>
              <p className="mt-1">{cloudScoresText.abandonNote}</p>
            </div>
          </div>
          {personalPractice.pendingCount > 0 && (
            <p role="alert" className="mb-4 text-sm text-error">
              {personalPractice.pendingCount} 条未上传的练习记录将丢失，已同步的个人练习历史仍保留在云端。
            </p>
          )}
          <label htmlFor="abandon-confirm" className="text-sm">输入 <strong className="font-mono tracking-wider">DELETE</strong> 确认删除</label>
          <Input id="abandon-confirm" data-modal-autofocus type="text" autoComplete="off" spellCheck={false}
            disabled={isAbandoning} value={abandonInput} onChange={event => setAbandonInput(event.target.value)}
            placeholder="请输入大写字母" className="mt-2 w-full font-mono" />
          {abandonError && !isAbandoning && <p role="alert" className="mt-2 text-sm text-error">放弃存储失败，请重试。</p>}
          <div className="mt-5 flex justify-end gap-2">
            <Button type="button" variant="outline" disabled={isAbandoning}
              onClick={() => { setIsAbandonDialogOpen(false); setAbandonInput(''); }}>取消</Button>
            <Button type="submit" variant="destructive" className="danger-action"
              disabled={abandonInput !== 'DELETE' || isAbandoning}>
              {isAbandoning ? '删除中…' : '删除本地数据'}
            </Button>
          </div>
        </form>
      </Modal>

      <CloudScoreSyncConfirmDialog
        open={cloudConfirmOpen}
        onClose={() => setCloudConfirmOpen(false)}
      />
      <CloudScoreManageDialog
        open={cloudManageOpen}
        onClose={() => setCloudManageOpen(false)}
      />

      <AnimatePresence>
        {isImportOpen && (
          <Suspense fallback={<LoadingDialog onClose={() => setIsImportOpen(false)} />}>
            <ScoreImportModal onClose={() => setIsImportOpen(false)} onImport={handleImportScore} />
          </Suspense>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {midiKeyReview && (
          <Suspense fallback={<LoadingDialog onClose={handleCloseMidiKey} />}>
            <MidiKeyModal title={midiKeyReview.result.title}
              onClose={handleCloseMidiKey} onChoose={handleConfirmMidiKey} />
          </Suspense>
        )}
      </AnimatePresence>

      {isLoginOpen && (
        <Suspense fallback={<LoadingDialog onClose={() => setIsLoginOpen(false)} />}>
          <CommunityLoginDialog
            onClose={() => setIsLoginOpen(false)}
            onAuthenticated={() => setIsLoginOpen(false)}
          />
        </Suspense>
      )}

      <AnimatePresence>
        {librarySaveTarget && libraryCategories && (
          <ScoreLibrarySaveModal
            title={librarySaveTarget.title}
            source={librarySaveTarget.source}
            categories={libraryCategories}
            onClose={() => setLibrarySaveTarget(null)}
            onSaved={handleLibrarySaved}
          />
        )}
      </AnimatePresence>

      <AnimatePresence>
        {shareTarget && (
          <Suspense fallback={<LoadingDialog onClose={() => setShareTarget(null)} />}>
            <CommunityShareDialog
              score={shareTarget}
              onClose={() => {
                setShareTarget(null);
                refreshMyScores();
                refreshCommunityScoreCount();
              }}
              onPracticeCard={handlePracticeCard}
              onViewCommunity={handleViewCommunity}
              onReturnToEdit={handleReturnToEdit}
              onOpenPublished={handleOpenPublished}
            />
          </Suspense>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {shareCard && (
          <Suspense fallback={<LoadingDialog onClose={() => setShareCard(null)} />}>
            <ShareCardModal isOpen onClose={() => setShareCard(null)} score={shareCard.score}
              fallbackTitle={shareCard.title} />
          </Suspense>
        )}
      </AnimatePresence>
    </div>
  );
};

export default MyScoresPage;
