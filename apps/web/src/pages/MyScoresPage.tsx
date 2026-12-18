import React, { lazy, Suspense, useState, useCallback, useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useShallow } from 'zustand/react/shallow';
import { parse, type Score, type ScoreDifficulty } from '@hh-jianpu/core';
import { useStore } from '../store/useStore';
import { SCORE_CATEGORIES } from '../services/scoreLibrary';
import { DEFAULT_INSTRUMENT_ID } from '../services/timbres';
import { ScoreLibrarySaveModal } from '../components/ScoreLibrarySave';
import TopBar from '../components/Layout/TopBar';
import ButtonTip from '../components/ui/ButtonTip';
import Tooltip from '../components/ui/Tooltip';
import DirectoryPermissionHint from '../components/ui/DirectoryPermissionHint';
import LoadingDialog from '../components/ui/LoadingDialog';
import Modal from '../components/ui/Modal';
import PracticeHeatmap from '../components/MyScores/PracticeHeatmap';
import PracticeTrend from '../components/MyScores/PracticeTrend';
import DifficultyStars from '../components/DifficultyStars/DifficultyStars';
import { evaluateDifficultySource } from '../features/difficulty-lab/model';
import { COMMUNITY_SKELETON_COUNT, CommunityScoreSkeletonItem } from '../components/CommunityScores/CommunityScoreSkeleton';
import SiteViewCount from '../components/SiteViews/SiteViewCount';
import { useMediaQuery } from '../hooks/useMediaQuery';
import { usePracticeInstrument } from '../hooks/usePracticeInstrument';
import { scheduleIdleAfterPaint } from '../utils/scheduleAfterPaint';
import { buildPracticeHeatmap, clearPracticeLog, loadPracticeLog, migratePracticeLogToFileSystem, scanPracticeLogFromFileSystem } from '../services/practiceLog';
import { loadPracticeSessions } from '../services/practiceSessions';
import { TREND_SLOT_PX, buildPracticeTrend } from '../services/practiceTrend';
import { scoreActivityMarkers } from '../services/scoreActivity';
import type { MyScore } from '../services/myScores';
import { COMMUNITY_TAB_ID, communityText } from '../communityScoresConfig';
import { communityScorePath, libraryScorePath, myScorePath, scoreNewPath } from '../services/scoreRoutes';
import { probeScoreLibraryEditor, type LibraryCategorySummary, type SaveScoreToLibraryResult } from '../services/scoreLibraryEditor';
import { migrateScoresToFileSystem, scanScoresFromFileSystem, clearAllScores, serializeMyScoresBackup, serializeScoreFile, importScoreFile, getFilesystemSyncError, getFilesystemSyncState, reauthorizeFilesystemSync } from '../services/myScores';
import { clearAllRecordings, countRecordingClips, migrateRecordingsToFileSystem, prepareRecordingDirectory } from '../services/recordings';
import {
  getStorageLocation,
  pickStorageDirectory,
  getSavedDirectoryHandle,
  isFileSystemAccessSupported,
  abandonStorage,
  type StorageLocation,
} from '../services/storageLocation';

const QUICK_START_DISMISSED_KEY = 'hh-jianpu:quick-start-dismissed';
const LIBRARY_SAVE_MESSAGE_KEY = 'hh-jianpu:library-save-message';
const MY_SCORES_TAB_ID = 'mine';
const ACTIVE_LIBRARY_TAB_KEY = 'hh-jianpu:active-library-tab';
const LIBRARY_TABS = [
  { id: MY_SCORES_TAB_ID, name: '我的谱子' },
  ...SCORE_CATEGORIES.flatMap(category => [
    ...(category.id === 'examples' ? [{ id: COMMUNITY_TAB_ID, name: communityText.tab }] : []),
    { id: category.id, name: category.name },
  ]),
] as const;
const CommunityScoreList = lazy(() => import('../components/CommunityScores/CommunityScoreList'));
const CommunityShareDialog = lazy(() => import('../components/CommunityScores/CommunityShareDialog'));
const PagePetLayer = lazy(() => import('../components/PagePet/PagePetLayer'));
const ScoreImportModal = lazy(() => import('../components/ScoreImport/ScoreImportModal').then(module => ({ default: module.ScoreImportModal })));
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
  const [practiceInstrument] = usePracticeInstrument();
  const [routeNotice, setRouteNotice] = useState<string | null>(() => {
    const notice = (location.state as { notice?: unknown } | null)?.notice;
    return typeof notice === 'string' && notice ? notice : null;
  });
  const {
    myScores, saveError, retrySave, duplicateScore, forceSave, currentScoreId,
    loadMyScore, deleteScore, renameScore, newScore, refreshMyScores,
  } = useStore(useShallow(state => ({
    myScores: state.myScores,
    saveError: state.saveError,
    retrySave: state.retrySave,
    duplicateScore: state.duplicateScore,
    forceSave: state.forceSave,
    currentScoreId: state.currentScoreId,
    loadMyScore: state.loadMyScore,
    deleteScore: state.deleteScore,
    renameScore: state.renameScore,
    newScore: state.newScore,
    refreshMyScores: state.refreshMyScores,
  })));

  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState('');
  const [renameError, setRenameError] = useState<string | null>(null);
  const [deleteConfirmId, setDeleteConfirmId] = useState<string | null>(null);
  const [deleteRecordingCount, setDeleteRecordingCount] = useState<number | null>(null);
  const [isCountingRecordings, setIsCountingRecordings] = useState(false);
  const deleteCountRequestRef = useRef(0);
  const [searchQuery, setSearchQuery] = useState('');
  const [libraryTab, setLibraryTab] = useState<string>(() => {
    try {
      const saved = localStorage.getItem(ACTIVE_LIBRARY_TAB_KEY);
      if (saved && LIBRARY_TABS.some((tab) => tab.id === saved)) return saved;
    } catch {
      // localStorage 不可用时退回默认标签。
    }
    return MY_SCORES_TAB_ID;
  });
  const [backupMessage, setBackupMessage] = useState<string | null>(null);
  const [isImportOpen, setIsImportOpen] = useState(false);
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
  const tablistRef = useRef<HTMLDivElement>(null);
  const tabRefs = useRef<Record<string, HTMLButtonElement | null>>({});
  const [tabThumb, setTabThumb] = useState<{ left: number; width: number } | null>(null);
  const normalizedQuery = searchQuery.trim().toLocaleLowerCase();
  const isSearching = normalizedQuery.length > 0;
  const visibleScores = myScores.filter((score) => score.title.toLocaleLowerCase().includes(normalizedQuery));
  // 整个列表每种提醒标记最多出现一次，落在最靠前的那首曲谱上。
  const activityMarkers = scoreActivityMarkers(visibleScores);
  // 进入页面时读取一次每日练习记录；播放和录音发生在编辑页，返回本页会重新挂载。
  const [practiceHeatmap, setPracticeHeatmap] = useState(() => buildPracticeHeatmap(loadPracticeLog()));
  // 每条曲谱的练习评分趋势：同步读取会话缓存，不读录音、不解析曲谱。
  // 录音发生在本页之外，返回列表会重新挂载；以 myScores 刷新作为失效信号。
  const practiceTrend = useMemo(
    () => buildPracticeTrend(loadPracticeSessions().sessions),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [myScores],
  );
  // 常规曲谱列表的难度星：按曲谱源码实时计算默认画像结果，解析失败的曲谱不显示。
  const myScoreDifficulties = useMemo(() => {
    const map = new Map<string, ScoreDifficulty>();
    for (const score of myScores) {
      const evaluation = evaluateDifficultySource(score.source);
      if (evaluation.status === 'ok') {
        map.set(score.id, evaluation.results[practiceInstrument]);
      }
    }
    return map;
  }, [myScores, practiceInstrument]);
  const libraryDifficulties = useMemo(() => {
    const map = new Map<string, ScoreDifficulty>();
    for (const category of SCORE_CATEGORIES) {
      for (const score of category.scores) {
        const evaluation = evaluateDifficultySource(score.source);
        if (evaluation.status === 'ok') {
          map.set(`${category.id}:${score.id}`, evaluation.results[practiceInstrument]);
        }
      }
    }
    return map;
  }, [practiceInstrument]);
  // 背景趋势图按固定像素一格排列，整个列表共用一个观察者换算格子数。
  const listRef = useRef<HTMLUListElement>(null);
  const [trendSlotCount, setTrendSlotCount] = useState(0);
  const libraryMatches = SCORE_CATEGORIES.flatMap(category =>
    category.scores
      .filter(score => score.name.toLocaleLowerCase().includes(normalizedQuery))
      .map(score => ({ category, score }))
  );
  const libraryTabs = useMemo(
    () => LIBRARY_TABS.map((tab) => ({
      ...tab,
      count: tab.id === MY_SCORES_TAB_ID
        ? myScores.length
        : SCORE_CATEGORIES.find((category) => category.id === tab.id)?.scores.length ?? 0,
    })),
    [myScores.length],
  );

  // ---- 存储位置 ----
  const [storageLocation, setStorageLocation] = useState<StorageLocation>({ type: 'localStorage' });
  const [isChangingStorage, setIsChangingStorage] = useState(false);
  const [storageError, setStorageError] = useState<string | null>(null);
  const [directoryPermissionDenied, setDirectoryPermissionDenied] = useState(false);

  // ---- 放弃存储确认弹框 ----
  const [isAbandonDialogOpen, setIsAbandonDialogOpen] = useState(false);
  const [abandonInput, setAbandonInput] = useState('');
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
        setDirectoryPermissionDenied(getFilesystemSyncState().permissionDenied);
        setStorageError(getFilesystemSyncError());
        if (scan.conflictCopies > 0) {
          setBackupMessage(`发现 ${scan.conflictCopies} 首曲谱在浏览器与目录中的内容不同，已将较旧版本保留为“冲突副本”`);
        }
        const practiceLog = await scanPracticeLogFromFileSystem();
        setPracticeHeatmap(buildPracticeHeatmap(practiceLog));
      }
      // 无论何种模式，均从 localStorage 刷新 store
      refreshMyScores();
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

  // ---- 让选中标识跟随标签宽度和位置（Apple 分段控件式滑块） ----
  useLayoutEffect(() => {
    const container = tablistRef.current;
    if (!container) return;
    const update = () => {
      const active = tabRefs.current[libraryTab];
      if (!active) return;
      const containerRect = container.getBoundingClientRect();
      const activeRect = active.getBoundingClientRect();
      setTabThumb({
        left: activeRect.left - containerRect.left,
        width: activeRect.width,
      });
    };
    update();
    if (typeof ResizeObserver === 'function') {
      const observer = new ResizeObserver(update);
      observer.observe(container);
      for (const element of Object.values(tabRefs.current)) {
        if (element) observer.observe(element);
      }
      return () => observer.disconnect();
    }
    window.addEventListener('resize', update);
    return () => window.removeEventListener('resize', update);
  }, [libraryTab, myScores.length]);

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
      if (document.querySelector('dialog[open]')) return;
      event.preventDefault();
      searchRef.current?.focus();
      searchRef.current?.select();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  // ---- 重命名 ----
  const handleRenameStart = useCallback((score: MyScore) => {
    setRenamingId(score.id);
    setRenameValue(score.title);
    setRenameError(null);
    setDeleteConfirmId(null);
  }, []);

  const handleRenameConfirm = useCallback(() => {
    if (renamingId && renameValue.trim()) {
      const result = renameScore(renamingId, renameValue.trim());
      if (result.status === 'duplicate') {
        setRenameError(`检测到与「${result.duplicateTitle}」完全相同的谱，重命名没有保存。`);
      } else {
        setRenameError(null);
      }
    }
    setRenamingId(null);
    setRenameValue('');
  }, [renamingId, renameValue, renameScore]);

  const handleRenameKeyDown = useCallback(
    (e: React.KeyboardEvent<HTMLInputElement>) => {
      if (e.key === 'Enter') handleRenameConfirm();
      if (e.key === 'Escape') {
        setRenamingId(null);
        setRenameValue('');
      }
    },
    [handleRenameConfirm]
  );

  // ---- 删除 ----
  const handleDeleteClick = useCallback((id: string) => {
    const request = ++deleteCountRequestRef.current;
    setDeleteConfirmId(id);
    setRenamingId(null);
    setDeleteRecordingCount(null);
    setIsCountingRecordings(true);
    void countRecordingClips(id)
      .then((count) => {
        if (request !== deleteCountRequestRef.current) return;
        setDeleteRecordingCount(count);
      })
      .catch(() => {
        if (request !== deleteCountRequestRef.current) return;
        setDeleteRecordingCount(0);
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

  const handleLibraryTabKeyDown = useCallback(
    (event: React.KeyboardEvent<HTMLButtonElement>, id: string) => {
      if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
      const currentIndex = LIBRARY_TABS.findIndex((tab) => tab.id === id);
      if (currentIndex < 0) return;
      event.preventDefault();
      let nextIndex = currentIndex;
      if (event.key === 'ArrowLeft') {
        nextIndex = (currentIndex - 1 + LIBRARY_TABS.length) % LIBRARY_TABS.length;
      } else if (event.key === 'ArrowRight') {
        nextIndex = (currentIndex + 1) % LIBRARY_TABS.length;
      } else if (event.key === 'Home') {
        nextIndex = 0;
      } else {
        nextIndex = LIBRARY_TABS.length - 1;
      }
      const next = LIBRARY_TABS[nextIndex];
      if (!next) return;
      setLibraryTab(next.id);
      if (isSearching) setSearchQuery('');
      tabRefs.current[next.id]?.focus();
    },
    [isSearching],
  );

  const downloadFile = (text: string, fileName: string) => {
    const blob = new Blob([text], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = fileName;
    anchor.click();
    URL.revokeObjectURL(url);
  };

  const createDownloadFileName = (title: string) => {
    const safeTitle = Array.from(title.trim(), character =>
      character.charCodeAt(0) < 32 || /[\\/:*?"<>|]/.test(character) ? '_' : character
    ).join('') || '未命名曲谱';
    const now = new Date();
    const timestamp = [
      now.getFullYear(),
      String(now.getMonth() + 1).padStart(2, '0'),
      String(now.getDate()).padStart(2, '0'),
    ].join('') + '-' + [
      String(now.getHours()).padStart(2, '0'),
      String(now.getMinutes()).padStart(2, '0'),
      String(now.getSeconds()).padStart(2, '0'),
    ].join('');
    return `${safeTitle}-${timestamp}.jsonc`;
  };

  const handleDownloadSingle = (score: MyScore) => {
    const current = useStore.getState();
    downloadFile(serializeScoreFile({ ...score, ...(current.currentScoreId === score.id ? { source: current.source, updatedAt: Date.now() } : {}) }), createDownloadFileName(score.title));
    setBackupMessage('曲谱已下载为 JSONC，可通过“导入曲谱”重新导入');
  };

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

  const handleDownloadBackup = () => {
    const state = useStore.getState();
    const scores = [...state.myScores];
    const currentScore = state.currentScoreId
      ? scores.find((score) => score.id === state.currentScoreId)
      : undefined;
    const sourceTitle = state.source.match(/^\s*(?:标题|title)\s*[:：]\s*(.+)$/mi)?.[1]?.trim();
    const draft = {
      id: state.currentScoreId ?? `draft-${Date.now()}`,
      title: sourceTitle || state.score?.metadata?.title || '未命名曲谱（当前草稿）',
      source: state.source,
      createdAt: currentScore?.createdAt ?? Date.now(),
      updatedAt: Date.now(),
    };

    if (currentScore) {
      const index = scores.findIndex((score) => score.id === currentScore.id);
      scores[index] = { ...currentScore, ...draft };
    } else {
      scores.unshift(draft);
    }

    downloadFile(serializeMyScoresBackup(scores), createDownloadFileName('曲谱库备份'));
    setBackupMessage('全部曲谱已下载为 JSONC，已包含当前编辑内容');
  };

  const handleImportScore = async (file: File) => {
    const result = importScoreFile(await file.text());
    setPracticeHeatmap(buildPracticeHeatmap(loadPracticeLog()));
    refreshMyScores();
    setBackupMessage(`导入 ${result.imported} 首，跳过 ${result.skipped} 首`);
  };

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
    if (!isFileSystemAccessSupported()) {
      setStorageError('您的浏览器不支持本地文件系统访问，请使用 Chrome 86+ 或 Edge 86+ 浏览器');
      return;
    }
    setIsChangingStorage(true);
    try {
      // 加载已有句柄，让 picker 默认定位到当前目录
      const currentHandle = await getSavedDirectoryHandle();
      const location = await pickStorageDirectory(currentHandle);
      // 迁移现有数据到新目录（曲谱/录音两个子目录）
      await migrateScoresToFileSystem();
      await prepareRecordingDirectory().catch(() => undefined);
      await migrateRecordingsToFileSystem().catch(() => undefined);
      await migratePracticeLogToFileSystem().catch(() => undefined);
      setPracticeHeatmap(buildPracticeHeatmap(loadPracticeLog()));
      setStorageLocation(location);
      setDirectoryPermissionDenied(false);
      const backupError = getFilesystemSyncError();
      setStorageError(backupError ? `浏览器曲谱已保存，但本地文件夹备份失败：${backupError}` : null);
    } catch (e) {
      const err = e as Error;
      if (err.name === 'AbortError') {
        // 用户主动取消，不报错
      } else if (err.message === 'NOT_SUPPORTED') {
        setStorageError('您的浏览器不支持本地文件系统访问，请使用 Chrome 86+ 或 Edge 86+ 浏览器');
      } else {
        setStorageError('更改存储位置失败，请重试');
      }
    } finally {
      setIsChangingStorage(false);
    }
  }, []);

  // ---- 放弃存储 ----
  const handleAbandonStorage = useCallback(async () => {
    if (abandonInput !== 'DELETE') return;
    setIsAbandoning(true);
    try {
      await abandonStorage();
      await clearAllRecordings();
      clearAllScores();
      clearPracticeLog();
      setPracticeHeatmap(buildPracticeHeatmap(loadPracticeLog()));
      setStorageLocation({ type: 'localStorage' });
      setIsAbandonDialogOpen(false);
      setAbandonInput('');
      refreshMyScores();
    } catch {
      setStorageError('放弃存储失败，请重试');
    } finally {
      setIsAbandoning(false);
    }
  }, [abandonInput, refreshMyScores]);

  const handleLoadLibraryScore = useCallback((categoryId: string, scoreId: string) => {
    navigate(libraryScorePath(categoryId, scoreId));
  }, [navigate]);

  return (
    <div className="flex h-dvh flex-col bg-canvas">
      <TopBar warm />

      <main className="relative z-10 flex-1 overflow-y-auto overflow-x-hidden overscroll-contain">
        {/* 黑猫固定在右下角（≥640px）；练习记录贴近视口底部，长列表在它上方滚动。 */}
        {canShowPagePet && pagePetReady && <Suspense fallback={null}><PagePetLayer /></Suspense>}
        <div data-page-pet-content className="pointer-events-none relative z-10 mx-auto max-w-3xl space-y-6 px-4 pt-6 pb-[calc(1.5rem+env(safe-area-inset-bottom))] [&>*]:pointer-events-auto">
          {routeNotice && (
            <div role="alert" className="flex items-center justify-between gap-3 rounded-lg border border-divider bg-warning-soft px-4 py-3 text-sm text-error">
              <span>{routeNotice}</span>
              <button
                type="button"
                onClick={() => setRouteNotice(null)}
                className="shrink-0 rounded px-2 py-1 text-xs text-secondary hover:bg-control hover:text-ink"
              >
                关闭
              </button>
            </div>
          )}
          {/* 首次使用 / 快速开始 */}
          {isQuickStartVisible && (
            <section
              aria-labelledby="quick-start-heading"
              className="relative rounded-lg border border-divider bg-score-paper px-4 py-4 sm:px-5"
            >
              <button
                type="button"
                onClick={handleDismissQuickStart}
                aria-label="关闭快速开始"
                className="absolute right-2 top-2 rounded-md p-1 text-secondary transition-colors hover:bg-control hover:text-ink focus-visible:outline focus-visible:outline-2 focus-visible:outline-link"
              >
                <svg aria-hidden="true" className="h-3.5 w-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <path d="M6 6l12 12M18 6L6 18" strokeLinecap="round" />
                </svg>
              </button>
              <div className="flex flex-col gap-3 pr-6 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex min-w-0 items-start gap-3">
                  <span aria-hidden="true" className="grid h-9 w-9 shrink-0 place-items-center rounded-md bg-accent font-mono text-lg font-bold text-ink">5·</span>
                  <div className="min-w-0">
                  <h2 id="quick-start-heading" className="text-sm font-semibold text-ink">
                    第一次用？先听一首《小星星》
                  </h2>
                  <p className="mt-1 text-xs leading-5 text-secondary">
                    点播放，音符会逐个高亮；想自己写谱，可以先看一遍 30 秒上手。
                  </p>
                  </div>
                </div>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => handleLoadLibraryScore('examples', 'l_mxpsrp0s4c7f')}
                    className="primary-action rounded-md px-3 py-2 text-xs font-medium"
                  >
                    试试小星星
                  </button>
                  <button
                    type="button"
                    onClick={() => navigate('/help')}
                    className="rounded-lg border border-divider bg-control px-3 py-2 text-xs font-medium text-secondary transition-colors hover:border-link/40 hover:text-link focus-visible:outline focus-visible:outline-2 focus-visible:outline-link"
                  >
                    看帮助
                  </button>
                </div>
              </div>
            </section>
          )}

          {/* 公共曲谱分类（由资源配置生成） */}
          <section aria-labelledby="score-library-heading">
            <h2 id="score-library-heading" className="sr-only">曲谱库</h2>
            <div className="mb-3 flex flex-wrap items-center gap-2 sm:gap-3">
              <div
                ref={tablistRef}
                role="tablist"
                aria-label="曲谱库"
                className="relative flex w-full min-w-0 items-center rounded-[11px] bg-control p-0.5 ring-1 ring-inset ring-divider sm:w-auto"
              >
                {tabThumb && (
                  <span
                    aria-hidden="true"
                    className={`pointer-events-none absolute inset-y-0.5 left-0 rounded-[9px] bg-link-soft ring-1 ring-inset ring-divider transition-[transform,width,opacity] duration-300 ease-[cubic-bezier(0.32,0.72,0,1)] motion-reduce:transition-none ${
                      isSearching ? 'opacity-0' : 'opacity-100'
                    }`}
                    style={{ width: tabThumb.width, transform: `translateX(${tabThumb.left}px)` }}
                  />
                )}
                {libraryTabs.map((tab) => {
                  const selected = !isSearching && libraryTab === tab.id;
                  return (
                    <Tooltip key={tab.id} content="清除搜索并查看该分类" placement="bottom" disabled={!isSearching}>
                      <button
                        ref={(node) => {
                          tabRefs.current[tab.id] = node;
                        }}
                        type="button"
                        role="tab"
                        id={`library-tab-${tab.id}`}
                        aria-selected={selected}
                        aria-controls={isSearching ? undefined : `library-panel-${tab.id}`}
                        tabIndex={libraryTab === tab.id ? 0 : -1}
                        onClick={() => selectLibraryTab(tab.id)}
                        onKeyDown={(event) => handleLibraryTabKeyDown(event, tab.id)}
                        className={`relative z-10 flex h-8 min-w-0 flex-1 items-center justify-center gap-1 rounded-[8px] px-1 text-xs sm:gap-1.5 sm:text-[13px] font-semibold tracking-[-0.01em] transition-colors duration-150 focus-visible:outline focus-visible:outline-2 focus-visible:outline-focus sm:min-w-[116px] sm:flex-none sm:px-4 ${
                          selected
                            ? 'text-link'
                            : 'text-secondary hover:text-ink'
                        }`}
                      >
                        <span className="truncate">{tab.name}</span>
                        {tab.count > 0 && (
                          <span className="shrink-0 text-[11px] font-medium tabular-nums opacity-50">
                            {tab.count}
                          </span>
                        )}
                      </button>
                    </Tooltip>
                  );
                })}
              </div>
              <label className="relative w-full sm:ml-auto sm:w-60">
                <span className="sr-only">按标题搜索曲谱</span>
                <svg aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-secondary" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <circle cx="11" cy="11" r="7" />
                  <path d="m20 20-4-4" strokeLinecap="round" />
                </svg>
                <input
                  ref={searchRef}
                  type="text"
                  value={searchQuery}
                  onChange={(event) => setSearchQuery(event.target.value)}
                  placeholder="按标题搜索曲谱"
                  aria-label="按标题搜索曲谱"
                  aria-keyshortcuts="Meta+K Control+K"
                  autoComplete="off"
                  className="h-9 w-full rounded-[10px] border border-control-border bg-paper py-2 pl-8 pr-14 text-[13px] text-ink transition-colors duration-150 placeholder:text-secondary hover:border-link focus-visible:outline-2 focus-visible:outline-focus"
                />
                <Tooltip content="Command / Ctrl + K" placement="bottom">
                  <kbd className="absolute right-2 top-1/2 hidden -translate-y-1/2 rounded-[5px] border border-divider bg-score-paper/80 px-1.5 py-0.5 text-[10px] text-secondary sm:inline-block">
                    ⌘K
                  </kbd>
                </Tooltip>
              </label>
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
                        <p className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-secondary">我的谱子</p>
                        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                          {visibleScores.map((score) => {
                            const difficulty = myScoreDifficulties.get(score.id);
                            return (
                              <ButtonTip
                                key={score.id}
                                tipContent={`打开我的谱子：${score.title}`}
                                position="top"
                                onClick={() => handleOpen(score.id)}
                                variant="ghost"
                                className="flex w-full items-center gap-2 rounded-lg border border-divider bg-score-paper px-4 py-3 text-left text-sm transition-colors hover:border-link/40 hover:bg-link-soft"
                              >
                                <span className="text-base">🎼</span>
                                <span className="min-w-0 flex-1 truncate text-ink">{score.title}</span>
                                {difficulty && <DifficultyStars result={difficulty} size="sm" includeInstrument />}
                              </ButtonTip>
                            );
                          })}
                        </div>
                      </div>
                    )}
                    {libraryMatches.length > 0 && (
                      <div>
                        {visibleScores.length > 0 && (
                          <p className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-secondary">公共曲谱</p>
                        )}
                        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                          {libraryMatches.map(({ category, score }) => {
                            const difficulty = libraryDifficulties.get(`${category.id}:${score.id}`);
                            return (
                              <ButtonTip
                                key={`${category.id}-${score.id}`}
                                tipContent={`加载${category.name}：${score.name}${score.attribution ? `（${score.attribution}）` : ''}`}
                                position="top"
                                onClick={() => handleLoadLibraryScore(category.id, score.id)}
                                variant="ghost"
                                className="flex w-full items-center gap-2 rounded-lg border border-divider bg-score-paper px-4 py-3 text-left text-sm transition-colors hover:border-link/40 hover:bg-link-soft"
                              >
                                <span className="text-base">🎵</span>
                                <span className="min-w-0 flex-1 truncate text-ink">{score.name}</span>
                                {difficulty && <DifficultyStars result={difficulty} size="sm" includeInstrument />}
                                <span className="shrink-0 text-[10px] text-secondary">{category.name}</span>
                              </ButtonTip>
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
                <div
                  key={category.id}
                  role="tabpanel"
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
                        {category.scores.map(score => {
                          const difficulty = libraryDifficulties.get(`${category.id}:${score.id}`);
                          return (
                            <ButtonTip
                              key={score.id}
                              tipContent={`加载${category.name}：${score.name}${score.attribution ? `（${score.attribution}）` : ''}`}
                              position="top"
                              onClick={() => handleLoadLibraryScore(category.id, score.id)}
                              variant="ghost"
                              className="flex items-center gap-2 px-4 py-3 bg-score-paper border border-divider rounded-lg hover:border-link/40 hover:bg-link-soft transition-colors text-sm text-left w-full"
                            >
                              <span className="text-base">🎵</span>
                              <span className="min-w-0 flex-1 text-ink truncate">{score.name}</span>
                              {difficulty && <DifficultyStars result={difficulty} size="sm" includeInstrument />}
                            </ButtonTip>
                          );
                        })}
                      </div>
                    </>
                  )}
                </div>
              ))
            )}

            <div
              role="tabpanel"
              id={`library-panel-${COMMUNITY_TAB_ID}`}
              aria-labelledby={`library-tab-${COMMUNITY_TAB_ID}`}
              hidden={isSearching || libraryTab !== COMMUNITY_TAB_ID}
            >
              {!isSearching && libraryTab === COMMUNITY_TAB_ID && (
                <Suspense fallback={(
                  <div>
                    <span className="sr-only" role="status">{communityText.loading}</span>
                    <ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3" aria-hidden="true">
                      {Array.from({ length: COMMUNITY_SKELETON_COUNT }, (_, index) => (
                        <CommunityScoreSkeletonItem key={index} index={index} />
                      ))}
                    </ul>
                  </div>
                )}>
                  <CommunityScoreList onOpen={handleOpenCommunity} />
                </Suspense>
              )}
            </div>

            {/* 我的谱子面板 */}
            <div
              role="tabpanel"
              id={`library-panel-${MY_SCORES_TAB_ID}`}
              aria-labelledby={`library-tab-${MY_SCORES_TAB_ID}`}
              hidden={isSearching || libraryTab !== MY_SCORES_TAB_ID}
            >
              <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
                <div className="flex flex-wrap items-center gap-2">
                  {myScores.length > 0 && (
                    <span className="pl-4 text-xs text-secondary">
                      共 {myScores.length} 首
                    </span>
                  )}
                  <button
                    onClick={handleNew}
                    className="primary-action rounded-md border border-transparent px-2 py-1 text-xs font-medium"
                  >
                    新建曲谱
                  </button>
                  <ButtonTip
                    tipContent="导入 JSON 或 JSONC 曲谱文件，兼容公共曲谱和已有备份"
                    onClick={() => setIsImportOpen(true)}
                    variant="nude"
                    size="sm"
                    className="selected-control whitespace-nowrap rounded-md font-medium"
                  >
                    导入曲谱
                  </ButtonTip>
                </div>
                <div className="flex items-center gap-2">
                  <Tooltip
                    placement="bottom"
                    content={
                      storageLocation.type === 'localStorage'
                        ? '数据存储在浏览器 localStorage 中'
                        : `已同步至本地目录「${storageLocation.directoryName}」（受浏览器安全限制，仅可显示目录名，不含完整路径）`
                    }
                  >
                    <span className="text-xs text-secondary select-none hidden sm:inline">
                      {storageLocation.type === 'localStorage'
                        ? '浏览器缓存(默认)'
                        : <>
                          📁 {storageLocation.directoryName}
                          <ButtonTip
                            tipContent="删除所有本地存储内容并清空存储设置（不可恢复）"
                            position="top"
                            onClick={() => { setIsAbandonDialogOpen(true); setAbandonInput(''); }}
                            variant="ghost"
                            size="sm"
                            className="ml-2 text-secondary hover:text-secondary"
                          >×</ButtonTip></>
                        }
                    </span>
                  </Tooltip>
                  <ButtonTip
                    tipContent="更改数据存储位置（需要 Chrome / Edge 86+ 支持）"
                    position="top"
                    onClick={handleChangeStorage}
                    disabled={isChangingStorage}
                    variant="nude"
                    size="sm"
                    className="text-xs text-secondary hover:text-link transition-colors disabled:opacity-50 disabled:cursor-not-allowed whitespace-nowrap"
                  >
                    {isChangingStorage ? '选择中…' : '更改存储位置'}
                  </ButtonTip>
                </div>
              </div>
              {backupMessage && <p className="mb-3 text-xs text-secondary" role="status">{backupMessage}</p>}
              {saveError && (
                <div role="alert" className="mb-3 rounded-lg bg-warning-soft px-3 py-2 text-xs text-error">
                  {saveError} <button onClick={retrySave} className="underline">重试保存</button>
                </div>
              )}
              {renameError && (
                <div role="alert" className="mb-3 flex flex-wrap items-center gap-2 rounded-lg bg-warning-soft px-3 py-2 text-xs text-error">
                  <span>{renameError}</span>
                  <button onClick={() => setRenameError(null)} className="underline">关闭</button>
                </div>
              )}
              {duplicateScore && (
                <div role="status" className="mb-3 flex flex-wrap items-center gap-2 rounded-lg bg-warning-soft px-3 py-2 text-xs text-warning">
                  <span>
                    检测到与「{duplicateScore.title}」完全相同的谱，本次修改没有保存。内容仍保留在当前编辑器中。
                  </span>
                  <button onClick={forceSave} className="font-medium underline">保存</button>
                </div>
              )}
              {storageError && (
                <div className="mb-3 px-3 py-2 text-xs text-warning bg-warning-soft border border-divider rounded-lg flex items-start gap-2">
                  <span className="flex-shrink-0 mt-0.5">⚠️</span>
                  <span>
                    {directoryPermissionDenied ? (
                      <DirectoryPermissionHint
                        message={storageError}
                        onReauthorize={() => void handleReauthorizeDirectory()}
                      />
                    ) : storageError}
                  </span>
                  <ButtonTip
                    tipContent="关闭提示"
                    position="left"
                    onClick={() => setStorageError(null)}
                    variant="ghost"
                    className="ml-auto flex-shrink-0 text-warning hover:text-warning"
                    aria-label="关闭"
                  >
                    ✕
                  </ButtonTip>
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
                    variant="nude"
                    size="md"
                    className="primary-action mt-2 rounded-md font-medium"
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
                    const isRenaming = renamingId === score.id;
                    const isConfirmingDelete = deleteConfirmId === score.id;
                    const activity = activityMarkers.get(score.id) ?? null;
                    const difficulty = myScoreDifficulties.get(score.id);
                    const practicedAt = score.lastPracticedAt ?? 0;
                    const practiceIsLatest = practicedAt > score.updatedAt;
                    const latestAt = practiceIsLatest ? practicedAt : score.updatedAt;

                    return (
                      <li
                        key={score.id}
                        className={`relative flex flex-col gap-2 overflow-hidden rounded-lg border bg-score-paper px-3 py-3 transition-colors sm:flex-row sm:items-center sm:gap-3 sm:px-4 ${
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
                            {isRenaming ? (
                              <input
                                autoFocus
                                value={renameValue}
                                onChange={(e) => setRenameValue(e.target.value)}
                                onBlur={handleRenameConfirm}
                                onKeyDown={handleRenameKeyDown}
                                className="w-full rounded border border-control-border px-2 py-0.5 text-sm focus-visible:outline-2 focus-visible:outline-focus"
                              />
                            ) : (
                              <div className="flex min-w-0 items-center gap-2">
                                <Tooltip content={score.title} placement="top">
                                  <p
                                    className="min-w-0 shrink cursor-pointer truncate text-sm font-medium text-ink hover:text-link"
                                    onClick={() => handleOpen(score.id)}
                                  >
                                    {score.title}
                                  </p>
                                </Tooltip>
                                {difficulty && (
                                  <DifficultyStars result={difficulty} size="sm" focusable includeInstrument />
                                )}
                                {activity && (
                                  <span className="shrink-0 rounded-full bg-link-soft px-1.5 py-0.5 text-[10px] font-medium leading-none text-link">
                                    {activity.label}
                                  </span>
                                )}
                              </div>
                            )}
                            <p className="mt-0.5 text-xs text-secondary">
                              {practiceIsLatest ? '练习于' : '更新于'} {formatTime(latestAt)}
                            </p>
                          </div>
                        </div>

                        {/* 操作按钮：移动端单独占一行，避免挤压标题。 */}
                        <div className="relative z-10 flex flex-wrap items-center justify-end gap-1 pl-5 sm:shrink-0 sm:pl-0">
                          <ButtonTip tipContent={communityText.shareTip} onClick={() => setShareTarget(score)} variant="ghost" size="sm">分享</ButtonTip>
                          <ButtonTip tipContent="下载 JSONC 曲谱文件，可通过“导入曲谱”重新导入" onClick={() => handleDownloadSingle(score)} variant="ghost" size="sm">下载</ButtonTip>
                          {libraryCategories && (
                            <ButtonTip
                              tipContent="复制一份到公共曲谱库（仅本机开发环境可用）"
                              position="top"
                              onClick={() => handleOpenLibrarySave(score)}
                              variant="ghost"
                              size="sm"
                              className="text-link border border-link/30 hover:bg-link-soft"
                            >
                              存入曲谱库
                            </ButtonTip>
                          )}
                          {isConfirmingDelete ? (
                            isCountingRecordings ? (
                              <>
                                <span className="w-full text-right text-xs text-secondary sm:mr-1 sm:w-auto">
                                  正在检查录音…
                                </span>
                                <ButtonTip
                                  tipContent="取消删除"
                                  position="top"
                                  onClick={resetDeletePrompt}
                                  variant="secondary"
                                  size="sm"
                                >
                                  取消
                                </ButtonTip>
                              </>
                            ) : deleteRecordingCount && deleteRecordingCount > 0 ? (
                              <>
                                <span className="w-full text-right text-xs leading-5 text-error sm:mr-1 sm:w-auto">
                                  这首谱子有 {deleteRecordingCount} 条录音，是否一起删除？
                                </span>
                                <ButtonTip
                                  tipContent="删除曲谱，并删除它的全部录音"
                                  position="top"
                                  onClick={() => handleDeleteConfirm(score.id, true)}
                                  variant="danger"
                                  size="sm"
                                >
                                  一起删除
                                </ButtonTip>
                                <ButtonTip
                                  tipContent="只删除曲谱，录音保留在右上角「我的练习」中"
                                  position="top"
                                  onClick={() => handleDeleteConfirm(score.id, false)}
                                  variant="secondary"
                                  size="sm"
                                >
                                  保留录音
                                </ButtonTip>
                                <ButtonTip
                                  tipContent="取消删除"
                                  position="top"
                                  onClick={resetDeletePrompt}
                                  variant="ghost"
                                  size="sm"
                                >
                                  取消
                                </ButtonTip>
                              </>
                            ) : (
                              <>
                                <span className="w-full text-right text-xs text-error sm:mr-1 sm:w-auto">
                                  确认删除？
                                </span>
                                <ButtonTip
                                  tipContent="确认删除"
                                  position="top"
                                  onClick={() => handleDeleteConfirm(score.id, true)}
                                  variant="danger"
                                  size="sm"
                                >
                                  删除
                                </ButtonTip>
                                <ButtonTip
                                  tipContent="取消删除"
                                  position="top"
                                  onClick={resetDeletePrompt}
                                  variant="secondary"
                                  size="sm"
                                >
                                  取消
                                </ButtonTip>
                              </>
                            )
                          ) : (
                            <>
                              <ButtonTip
                                tipContent="重命名"
                                position="top"
                                onClick={() => handleRenameStart(score)}
                                variant="ghost"
                                size="sm"
                                className="text-secondary border border-divider hover:bg-control"
                              >
                                重命名
                              </ButtonTip>
                              <ButtonTip
                                tipContent="删除"
                                position="top"
                                onClick={() => handleDeleteClick(score.id)}
                                variant="ghost"
                                size="sm"
                                className="text-secondary border border-divider hover:border-divider hover:bg-error-soft hover:text-error"
                              >
                                删除
                              </ButtonTip>
                            </>
                          )}
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
              <div className="mt-3 flex justify-end">
                <ButtonTip tipContent="下载 JSONC 曲谱库备份，包含当前编辑内容，用于迁移或恢复" onClick={handleDownloadBackup} variant="nude" size="sm" className="text-secondary hover:text-link">
                  下载全部曲谱
                </ButtonTip>
              </div>
            </div>
          </section>

          <div className="sticky bottom-0 z-20 -mx-4 space-y-2 bg-canvas px-4 pb-[calc(0.5rem+env(safe-area-inset-bottom))] pt-3 before:pointer-events-none before:absolute before:inset-x-0 before:bottom-full before:h-8 before:bg-gradient-to-t before:from-canvas before:to-transparent before:content-[''] sm:space-y-3">
            {/* 练习记录 */}
            <PracticeHeatmap data={practiceHeatmap} />

            {/* 站点累计浏览：低对比度信息文案，接口失败时只保留占位 */}
            <SiteViewCount />
          </div>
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
        onClose={() => { setIsAbandonDialogOpen(false); setAbandonInput(''); }}
        onConfirm={() => void handleAbandonStorage()}
        labelledBy="abandon-storage-title"
        className="max-w-sm"
      >
          <div className="overflow-y-auto space-y-4 p-6">
            <div className="flex items-start gap-3">
              <span className="text-2xl">⚠️</span>
              <div>
                <h3 id="abandon-storage-title" className="font-semibold text-ink">放弃存储</h3>
                <p className="text-sm text-secondary mt-1">
                  此操作将<strong>删除本地目录中所有曲谱文件</strong>，并清除浏览器中的所有曲谱数据与存储设置。
                  <br />此操作<strong>不可恢复</strong>。
                </p>
              </div>
            </div>
            <div className="space-y-2">
              <label className="text-sm text-secondary">
                请输入 <span className="font-mono font-bold text-error">DELETE</span> 以确认：
              </label>
              <input
                data-modal-autofocus
                type="text"
                value={abandonInput}
                onChange={(e) => setAbandonInput(e.target.value)}
                onKeyDown={(e) => { if (e.key === 'Enter') void handleAbandonStorage(); }}
                placeholder="DELETE"
                className="w-full rounded-lg border border-divider bg-score-paper px-3 py-2 text-sm outline-none focus:border-error focus:ring-2 focus:ring-error"
              />
            </div>
            <div className="flex justify-end gap-2 pt-1">
              <button
                onClick={() => { setIsAbandonDialogOpen(false); setAbandonInput(''); }}
                className="rounded-lg border border-divider px-4 py-2 text-sm text-secondary transition-colors hover:bg-control"
              >
                取消
              </button>
              <button
                onClick={() => void handleAbandonStorage()}
                disabled={abandonInput !== 'DELETE' || isAbandoning}
                className="px-4 py-2 text-sm rounded-lg danger-action"
              >
                {isAbandoning ? '删除中…' : '确认放弃'}
              </button>
            </div>
          </div>
      </Modal>

      {isImportOpen && (
        <Suspense fallback={<LoadingDialog onClose={() => setIsImportOpen(false)} />}>
          <ScoreImportModal onClose={() => setIsImportOpen(false)} onImport={handleImportScore} />
        </Suspense>
      )}

      {librarySaveTarget && libraryCategories && (
        <ScoreLibrarySaveModal
          title={librarySaveTarget.title}
          source={librarySaveTarget.source}
          categories={libraryCategories}
          onClose={() => setLibrarySaveTarget(null)}
          onSaved={handleLibrarySaved}
        />
      )}

      {shareTarget && (
        <Suspense fallback={<LoadingDialog onClose={() => setShareTarget(null)} />}>
          <CommunityShareDialog score={shareTarget} onClose={() => setShareTarget(null)}
            onPracticeCard={handlePracticeCard} onViewCommunity={handleViewCommunity} />
        </Suspense>
      )}

      {shareCard && (
        <Suspense fallback={<LoadingDialog onClose={() => setShareCard(null)} />}>
          <ShareCardModal isOpen onClose={() => setShareCard(null)} score={shareCard.score}
            variant="postcard" fallbackTitle={shareCard.title} />
        </Suspense>
      )}
    </div>
  );
};

export default MyScoresPage;
