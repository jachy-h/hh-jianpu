import { createTimbrePlayer } from '../services/timbrePlayer';
import { create } from 'zustand';
import { parse } from '@hh-jianpu/core';
import type { Player } from '../adapters/audio/synth';
import { TRIANGLE_INSTRUMENT } from '../adapters/audio/triangle-instrument';
import type { Score, ParseError, PlaybackStatus } from '@hh-jianpu/core';
import { DEFAULT_SCORE_SOURCE, getLibraryScore } from '../services/scoreLibrary';
import type { ScoreTemplate } from '../services/scoreLibrary';
import { AUTO_SAVE_DELAY_MS } from '../config';
import { loadInstrumentPreference, saveInstrumentPreference } from '../services/playbackInstruments';
import { loadScoreFontSize, saveScoreFontSize } from '../services/playbackPreferences';
import { HOME_PRESETS, SILENT_INSTRUMENT, AVAILABLE_INSTRUMENTS } from '../services/timbres';
import { sweepTimbreCache } from '../services/timbreCache';
import type { ImportMode } from '../services/ocr';
import { createRecognitionState, type RecognitionState } from '../services/ocr/recognitionState';
import { isMobileLayout } from '../hooks/mobileLayout';
import {
  loadMyScores,
  findMyScore,
  createMyScore,
  updateMyScore,
  deleteMyScore,
  findIdenticalScore,
  markScoreOpened,
  recordScorePractice,
  recordScorePracticeSession,
  resolveScoreId,
  type MyScore,
} from '../services/myScores';
import { deleteRecordingsForScore } from '../services/recordings';
import { sanitizeCommunityScoreId } from '../services/practiceSessions';
import { createPlaybackPracticeClock } from '../services/playbackPracticeClock';
import { rememberPracticeAccount } from '../services/practiceAccount';
import { notifyPracticeChanged } from '../services/practiceSync';
import { scoreSourceHash } from '../services/scoreHash';
import { communityPracticeLinkForScore, isCommunitySubscriberLocked } from '../services/communityScoreLink';
import { appendRecognizedScore } from '../services/scoreSource';
import { recordSiteUsageUse } from '../services/communityUsageStats';
import { beginProductTask, finishProductTask, trackProductFeature, type ProductAttempt } from '../services/productAnalytics';

/** 视图模式 */
export type ViewMode = 'edit';
export interface LoopSelection {
  readonly startMeasure: number;
  readonly endMeasure: number | null;
}

// ============================================================
// localStorage 持久化工具
// ============================================================
const STORAGE_KEY = 'hh-jianpu-state';
const PAGE_PET_HIDDEN_KEY = 'hh-jianpu:page-pet-hidden';
const METRONOME_ENABLED_KEY = 'hh-jianpu:metronome-enabled';
/** 新用户默认 4 拍预备拍；已有用户仍使用保存的 0/4/8/16。 */
const DEFAULT_PLAY_DELAY = 4;
/** 旧版本总是把 0 写进草稿；首次升级时把这类 0 迁移为新的 4 拍默认值。 */
const PLAY_DELAY_DEFAULT_KEY = 'hh-jianpu:play-delay-default-4';
/** 桌面默认「大杯」24；手机保持「演奏」36，避免小屏读谱过小。 */
const DEFAULT_NOTE_FONT_SIZE_DESKTOP = 24;
const DEFAULT_NOTE_FONT_SIZE_MOBILE = 36;

function loadMetronomeEnabled(): boolean {
  try {
    return localStorage.getItem(METRONOME_ENABLED_KEY) !== '0';
  } catch {
    return true;
  }
}

function saveMetronomeEnabled(enabled: boolean): void {
  try {
    localStorage.setItem(METRONOME_ENABLED_KEY, enabled ? '1' : '0');
  } catch {
    // 偏好不可写时只保留本次会话内的状态。
  }
}

function shouldApplyPlayDelayDefault(): boolean {
  try {
    return localStorage.getItem(PLAY_DELAY_DEFAULT_KEY) !== '1';
  } catch {
    return false;
  }
}

function markPlayDelayDefaultApplied(): void {
  try {
    localStorage.setItem(PLAY_DELAY_DEFAULT_KEY, '1');
  } catch {
    // 无法记录迁移状态时保留当前会话内的默认值。
  }
}

function loadPagePetHidden(): boolean {
  try {
    return localStorage.getItem(PAGE_PET_HIDDEN_KEY) === '1';
  } catch {
    return false;
  }
}

function savePagePetHidden(hidden: boolean): void {
  try {
    if (hidden) {
      localStorage.setItem(PAGE_PET_HIDDEN_KEY, '1');
    } else {
      localStorage.removeItem(PAGE_PET_HIDDEN_KEY);
    }
  } catch {
    // localStorage 不可用时只保留本次会话内的状态。
  }
}

interface PersistedState {
  source: string;
  tempo: number;
  playDelay: number;
  currentScoreId: string | null;
  sourceUpdatedAt: number;
}

function loadPersistedState(): Partial<PersistedState> {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return {};
    const value: unknown = JSON.parse(raw);
    if (typeof value !== 'object' || value === null) return {};
    const data = value as Record<string, unknown>;
    return {
      ...(typeof data.source === 'string' ? { source: data.source } : {}),
      ...(typeof data.tempo === 'number' && Number.isFinite(data.tempo) && data.tempo > 0 ? { tempo: data.tempo } : {}),
      ...(typeof data.playDelay === 'number' && Number.isFinite(data.playDelay) && data.playDelay >= 0 ? { playDelay: data.playDelay } : {}),
      ...(typeof data.currentScoreId === 'string' || data.currentScoreId === null ? { currentScoreId: data.currentScoreId } : {}),
      ...(typeof data.sourceUpdatedAt === 'number' && Number.isFinite(data.sourceUpdatedAt) ? { sourceUpdatedAt: data.sourceUpdatedAt } : {}),
    };
  } catch {
    return {};
  }
}

function savePersistedState(state: PersistedState): boolean {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    return true;
  } catch {
    return false;
  }
}

/** 构造持久化状态对象（补全 playDelay 默认值） */
function buildPersistedState(
  source: string,
  tempo: number,
  playDelay: number,
  currentScoreId: string | null,
  sourceUpdatedAt: number = Date.now()
): PersistedState {
  return { source, tempo, playDelay, currentScoreId, sourceUpdatedAt };
}

/** 从解析结果或源文本提取标题 */
function extractTitle(score: Score | null, source: string): string {
  if (score?.metadata?.title) return score.metadata.title;
  const match = source.match(/标题[:：]\s*(.+)/);
  return match?.[1]?.trim() || '未命名曲谱';
}

/** 保存时检测到的另一首完全相同的曲谱。 */
export interface DuplicateScore {
  readonly id: string;
  readonly title: string;
}

export type SaveCommitResult = 'saved' | 'failed' | 'duplicate';

export type RenameScoreResult =
  | { readonly status: 'saved' }
  | { readonly status: 'duplicate'; readonly duplicateTitle: string }
  | { readonly status: 'failed' };

interface AppState extends RecognitionState {
  // 源文本
  source: string;
  setSource: (s: string) => void;
  setSourceImmediate: (s: string) => void; // 不经过防抖的直接设置
  retrySave: () => void;

  // 解析结果
  score: Score | null;
  parseErrors: ParseError[];

  // 播放状态
  playbackStatus: PlaybackStatus;
  playbackError: string | null;
  instrumentId: string;
  instrumentProgress: number | null;
  isUsingFallbackInstrument: boolean;
  preloadInstrument: () => Promise<void>;
  setInstrument: (id: string) => void;
  currentNoteIndex: number;
  activeNoteIndices: number[];
  mutedVoices: ('upper' | 'lower')[];
  setVoiceMuted: (id: 'upper' | 'lower', muted: boolean) => void;
  tempo: number;
  practiceSpeed: number;
  setPracticeSpeed: (speed: number) => void;
  isLoading: boolean; // 音频加载状态
  setTempo: (bpm: number) => void;

  // 播放延迟（倒计时）
  playDelay: number;        // 用户设置的延迟拍数（0 = 不延迟）
  countdownValue: number;   // 当前倒计时剩余拍数（0 = 未在倒计时）
  isMetronomeActive: boolean; // 节拍器是否处于预热阶段
  metronomeEnabled: boolean;
  setMetronomeEnabled: (enabled: boolean) => void;
  setPlayDelay: (beats: number) => void;
  loopSelection: LoopSelection | null;
  loopModeActive: boolean;
  toggleLoopMode: () => void;
  /** 长按小节时直接开启循环并以该小节为起点。 */
  startLoopAt: (measure: number) => void;
  loopWholeScore: (gap: number) => void;
  selectLoopMeasure: (measure: number) => void;
  clearLoopSelection: () => void;
  cancelCountdown: () => void;

  // 音符字体大小（演奏模式）
  noteFontSize: number;
  hasCustomNoteFontSize: boolean;
  setNoteFontSize: (size: number) => void;

  // 页面宠物
  pagePetHidden: boolean;
  setPagePetHidden: (hidden: boolean) => void;

  // 播放器实例
  player: Player;

  // 我的谱子
  myScores: MyScore[];
  currentScoreId: string | null; // 正在编辑的曲谱 ID（null 表示加载自示例或未保存）
  /** 当前草稿来自哪一首社区曲谱（UUID）；仅社区曲谱路由或源码哈希匹配时设置。 */
  communityPracticeScoreId: string | null;
  /** 绑定时曲谱完整源码的 SHA-256；源码改动后不再计入该社区曲谱。 */
  communityPracticeSourceHash: string | null;
  setCommunityPracticeScoreId: (id: string | null, sourceHash?: string | null) => void;
  isAutoSaving: boolean;
  saveStatus: 'idle' | 'saving' | 'saved' | 'duplicate' | 'error';
  saveError: string | null;
  /** 自动保存被完全相同的另一首谱拦截时记录该谱；手动保存后清空。 */
  duplicateScore: DuplicateScore | null;
  lastSavedAt: Date | null; // 最近一次自动保存完成的时间

  // 操作
  /** scoreOverride 只用于本次播放（如录音临时调号），不写入 source 或曲库。 */
  play: (scoreOverride?: Score) => Promise<void>;
  pause: () => void;
  stop: () => void;
  /** 把任意源码作为临时草稿载入编辑页，不创建「我的谱子」。 */
  loadSourceAsDraft: (source: string) => boolean;
  loadTemplate: (template: ScoreTemplate) => boolean;
  loadLibraryScore: (categoryId: string, scoreId: string) => boolean;

  // OCR 操作
  applyOCRResult: (mode: ImportMode, reviewedSource?: string) => void;

  // 我的谱子操作
  loadMyScore: (id: string) => void;
  /** 删除曲谱；默认连同录音一起删除，可显式保留录音。 */
  deleteScore: (id: string, options?: { readonly deleteRecordings?: boolean }) => void;
  renameScore: (id: string, title: string) => RenameScoreResult;
  recordPractice: (id: string) => void;
  /** 确保当前编辑器内容已绑定到「我的谱子」；未保存的草稿或曲库曲谱会在此自动保存。 */
  ensureCurrentScoreSaved: () => string | null;
  newScore: () => void;
  refreshMyScores: () => void;
  saveAsNewScore: (source: string, titleSuffix?: string) => void;
  /** 跳过重复检查，强制把当前源码写入曲谱库。 */
  forceSave: () => void;
}

/** 解析源文本并更新 store */
function parseSource(source: string): { score: Score | null; parseErrors: ParseError[] } {
  const result = parse(source);
  return { score: result.score, parseErrors: result.errors };
}

// 防抖定时器
let debounceTimer: ReturnType<typeof setTimeout> | null = null;
let parseDebounceTimer: ReturnType<typeof setTimeout> | null = null;
let pendingEdit: { source: string; targetId: string | null; revision: number } | null = null;
let editRevision = 0;

export const useStore = create<AppState>((set, get) => {
  let parsedCache: { source: string; result: ReturnType<typeof parseSource> } | undefined;
  const parseEditorSource = (source: string) => {
    if (parsedCache?.source !== source) parsedCache = { source, result: parseSource(source) };
    return parsedCache.result;
  };
  const initialInstrumentId = loadInstrumentPreference();
  const initialMetronomeEnabled = loadMetronomeEnabled();
  const savedNoteFontSize = loadScoreFontSize();
  const initialNoteFontSize = isMobileLayout()
    ? DEFAULT_NOTE_FONT_SIZE_MOBILE
    : DEFAULT_NOTE_FONT_SIZE_DESKTOP;
  const player = createTimbrePlayer({
    instrumentId: initialInstrumentId,
    onInstrumentProgress: (progress) => {
      set({ instrumentProgress: progress === null ? null : Math.round(100 * progress) });
    },
  }, [...HOME_PRESETS, SILENT_INSTRUMENT]);
  player.setMetronomeEnabled(initialMetronomeEnabled);
  let playbackRequest = 0;
  let playAttempt: ProductAttempt | undefined;
  const recognitionState = createRecognitionState(set);
  let parsedSource = '';
  /** 当前播放会话是否已经计过练习；暂停恢复不重复计入。 */
  let practiceRecordedForPlayback = false;
  const practiceClock = createPlaybackPracticeClock();

  const startTimedPracticeSession = (scoreId: string): void => {
    const startedAt = Date.now();
    try {
      const state = get();
      const communityScoreId = state.communityPracticeScoreId
        && state.communityPracticeSourceHash === scoreSourceHash(state.source)
        ? state.communityPracticeScoreId
        : undefined;
      const recorded = recordScorePracticeSession(scoreId, startedAt, communityScoreId);
      if (!recorded) return;
      rememberPracticeAccount(recorded.sessionId);
      notifyPracticeChanged();
      practiceClock.start(recorded.sessionId, startedAt);
      set({ myScores: loadMyScores() });
    } catch {
      practiceClock.finish();
    }
  };

  const showDuplicateState = (duplicate: MyScore): void => {
    set({
      isAutoSaving: false,
      saveStatus: 'duplicate',
      saveError: null,
      duplicateScore: { id: duplicate.id, title: duplicate.title },
    });
  };

  const isSubscriberLocked = (scoreId: string | null): boolean => (
    scoreId !== null && isCommunitySubscriberLocked(findMyScore(scoreId))
  );

  const commitEdit = (
    edit: { source: string; targetId: string | null },
    options?: { readonly allowDuplicate?: boolean },
  ): SaveCommitResult => {
    if (isSubscriberLocked(edit.targetId)) {
      set({ isAutoSaving: false, saveStatus: 'idle', saveError: null, duplicateScore: null });
      return 'failed';
    }
    if (!options?.allowDuplicate) {
      const duplicate = findIdenticalScore(edit.source, edit.targetId);
      if (duplicate) {
        showDuplicateState(duplicate);
        return 'duplicate';
      }
    }
    try {
      const { score, parseErrors } = parseEditorSource(edit.source);
      parsedSource = edit.source;
      const title = extractTitle(score, edit.source);
      let saved = edit.targetId ? updateMyScore(edit.targetId, { source: edit.source, title }) : null;
      if (!saved) saved = createMyScore(edit.source, title);
      // 主库成功后立即绑定 ID，恢复状态单独写入失败时重试不会重复建谱。
      if (pendingEdit?.source === edit.source && pendingEdit.targetId === edit.targetId) {
        pendingEdit.targetId = saved.id;
      }
      set({ currentScoreId: saved.id, myScores: loadMyScores() });

      const scoreTempo = score?.metadata?.tempo;
      if (scoreTempo) player.setTempo(Math.round(scoreTempo * get().practiceSpeed));
      if (!savePersistedState(buildPersistedState(edit.source, scoreTempo ?? get().tempo, get().playDelay, saved.id, saved.updatedAt))) {
        throw new Error('PERSISTED_STATE_WRITE_FAILED');
      }
      set({
        score,
        parseErrors,
        currentScoreId: saved.id,
        myScores: loadMyScores(),
        isAutoSaving: false,
        saveStatus: 'saved',
        saveError: null,
        duplicateScore: null,
        lastSavedAt: new Date(),
        ...(scoreTempo ? { tempo: scoreTempo } : {}),
      });
      return 'saved';
    } catch (error) {
      console.error('曲谱保存失败:', error);
      set({
        isAutoSaving: false,
        saveStatus: 'error',
        saveError: '本地保存失败，请重试或下载备份。',
        duplicateScore: null,
      });
      return 'failed';
    }
  };

  const queueSourceEdit = (s: string, immediatePreview = false): void => {
    if (isSubscriberLocked(get().currentScoreId)) return;
    if (s !== get().source && (get().player.status !== 'idle' || get().isLoading || get().isMetronomeActive)) {
      get().stop();
    }
    if (get().loopSelection || get().loopModeActive) {
      get().player.setLoopRange(null);
      set({ loopSelection: null, loopModeActive: false });
    }
    if (debounceTimer) {
      clearTimeout(debounceTimer);
    }
    const edit = { source: s, targetId: get().currentScoreId, revision: ++editRevision };
    pendingEdit = edit;
    const draftSaved = savePersistedState(buildPersistedState(s, get().tempo, get().playDelay, edit.targetId));
    set({
      source: s,
      isAutoSaving: true,
      saveStatus: draftSaved ? 'saving' : 'error',
      saveError: draftSaved ? null : '本地草稿保存失败，请及时下载备份。',
      duplicateScore: null,
    });
    if (parseDebounceTimer) clearTimeout(parseDebounceTimer);
    parseDebounceTimer = null;
    const updatePreview = () => {
      parseDebounceTimer = null;
      if (edit.revision !== editRevision) return;
      const parsed = parseEditorSource(s);
      parsedSource = s;
      const scoreTempo = parsed.score?.metadata?.tempo;
      if (scoreTempo) player.setTempo(Math.round(scoreTempo * get().practiceSpeed));
      set({
        score: parsed.score,
        parseErrors: parsed.parseErrors,
        ...(scoreTempo ? { tempo: scoreTempo } : {}),
      });
    };
    if (immediatePreview) updatePreview();
    else parseDebounceTimer = setTimeout(updatePreview, 300);
    debounceTimer = setTimeout(() => {
      if (pendingEdit?.revision !== edit.revision) return;
      debounceTimer = null;
      if (commitEdit(edit) === 'saved') pendingEdit = null;
    }, AUTO_SAVE_DELAY_MS);
  };

  const flushPendingEdit = (): boolean => {
    if (parseDebounceTimer) {
      clearTimeout(parseDebounceTimer);
      parseDebounceTimer = null;
    }
    if (debounceTimer) {
      clearTimeout(debounceTimer);
      debounceTimer = null;
    }
    if (!pendingEdit) return get().saveStatus !== 'error';
    const edit = pendingEdit;
    if (commitEdit(edit) === 'failed') return false;
    pendingEdit = null;
    return true;
  };

  if (typeof window !== 'undefined') {
    window.addEventListener('pagehide', () => { flushPendingEdit(); });
  }

  // 初始加载：先读取曲谱库（同时迁移旧本地 ID），再读取草稿，确保草稿绑定新 ID。
  const initialScores = loadMyScores();
  const persisted = loadPersistedState();
  const initialCurrentScoreId = persisted.currentScoreId ?? null;
  const initialSavedScore = initialCurrentScoreId ? findMyScore(initialCurrentScoreId) : null;
  const libraryIsNewer = initialSavedScore && persisted.sourceUpdatedAt !== undefined
    && initialSavedScore.updatedAt > persisted.sourceUpdatedAt;
  const initialSource = libraryIsNewer ? initialSavedScore.source : persisted.source ?? DEFAULT_SCORE_SOURCE;
  const initialParse = parseEditorSource(initialSource);
  // 输入时写入 localStorage 的源码是页面崩溃/刷新后的恢复草稿。
  // 启动时按草稿绑定的曲谱 ID 回写库，避免恢复后再次离开时丢失最新编辑。
  let recoveryFailed = false;
  let recoveryDuplicate: DuplicateScore | null = null;
  try {
    if (initialCurrentScoreId) {
      const savedScore = findMyScore(initialCurrentScoreId);
      if (savedScore && savedScore.source !== initialSource) {
        const duplicate = findIdenticalScore(initialSource, initialCurrentScoreId);
        if (duplicate) {
          // 重复草稿不回写曲谱库，保留源码并提示用户手动保存。
          recoveryDuplicate = { id: duplicate.id, title: duplicate.title };
        } else {
          updateMyScore(initialCurrentScoreId, {
            source: initialSource,
            title: extractTitle(initialParse.score, initialSource),
          });
        }
      }
    }
  } catch {
    recoveryFailed = true;
  }
  // playDelay 从 localStorage 读取；新用户默认 4 拍。
  // 旧版本会把默认的 0 写进草稿，首次升级时迁移为 4 拍；之后再尊重用户明确选择的 0。
  const applyPlayDelayDefault = shouldApplyPlayDelayDefault();
  const initialPlayDelay = applyPlayDelayDefault
    ? DEFAULT_PLAY_DELAY
    : persisted.playDelay ?? DEFAULT_PLAY_DELAY;
  if (applyPlayDelayDefault) markPlayDelayDefaultApplied();

  if (libraryIsNewer || applyPlayDelayDefault) {
    savePersistedState(buildPersistedState(
      initialSource,
      initialParse.score?.metadata.tempo ?? persisted.tempo ?? 120,
      initialPlayDelay,
      initialCurrentScoreId,
      libraryIsNewer ? initialSavedScore?.updatedAt : undefined,
    ));
  }
  parsedSource = initialSource;
  // tempo 优先从曲谱元数据读取，其次是 localStorage，最后默认 120
  const initialTempo = initialParse.score?.metadata?.tempo ?? persisted.tempo ?? 120;

  // 同步初始 tempo 到 player
  player.setTempo(initialTempo);

  // 设置播放回调
  player.setNoteHighlightCallback((index: number, activeIndices?: number[]) => {
    set({ currentNoteIndex: index, activeNoteIndices: activeIndices ?? (index < 0 ? [] : [index]) });
  });

  player.setStatusChangeCallback((status: PlaybackStatus) => {
    set({ playbackStatus: status, isUsingFallbackInstrument: player.activeInstrumentId === TRIANGLE_INSTRUMENT.id });
    if (status === 'idle') {
      // 播放结束，结算本次练习时长，下一次起播才算新的一遍练习。
      practiceClock.finish();
      practiceRecordedForPlayback = false;
      set({ currentNoteIndex: -1, activeNoteIndices: [] });
      void import('../services/practiceSync')
        .then(({ syncPracticeCloud }) => syncPracticeCloud())
        .catch(() => undefined);
    } else if (status === 'playing') {
      finishProductTask(playAttempt, 'success');
      playAttempt = undefined;
      if (!practiceRecordedForPlayback) {
        // 播放和录音都以播放为起点，一次播放会话只计一遍；暂停后继续不重复。
        practiceRecordedForPlayback = true;
        void recordSiteUsageUse();
        const scoreId = get().currentScoreId ?? get().ensureCurrentScoreSaved();
        if (scoreId) startTimedPracticeSession(scoreId);
      } else {
        practiceClock.resume();
      }
    } else if (status === 'paused') {
      practiceClock.pause();
    }
  });

  return {
    source: initialSource,
    setSource: queueSourceEdit,

    setSourceImmediate: (s: string) => {
      if (!flushPendingEdit()) return;
      get().stop();
      get().player.setLoopRange(null);
      editRevision++;
      if (parseDebounceTimer) {
        clearTimeout(parseDebounceTimer);
        parseDebounceTimer = null;
      }
      const { score, parseErrors } = parseEditorSource(s);
      parsedSource = s;
      // 如果曲谱元数据里有速度，同步到 store
      const scoreTempo = score?.metadata?.tempo;
      if (scoreTempo) {
        player.setTempo(Math.round(scoreTempo * get().practiceSpeed));
      }
      const wasDuplicate = get().saveStatus === 'duplicate';
      set({
        source: s,
        score,
        parseErrors,
        loopSelection: null,
        loopModeActive: false,
        ...(wasDuplicate ? { saveStatus: 'idle' as const, duplicateScore: null } : {}),
        ...(scoreTempo ? { tempo: scoreTempo } : {}),
      });
      // setSourceImmediate 用于加载示例/已存曲谱，不触发自动保存流程
      const currentId = get().currentScoreId;
      const persisted = savePersistedState(buildPersistedState(s, scoreTempo ?? get().tempo, get().playDelay, currentId));
      if (!persisted) set({ saveStatus: 'error', saveError: '本地草稿保存失败，请下载备份。' });
    },
    retrySave: () => {
      const attempt = beginProductTask('save');
      const { source, currentScoreId } = get();
      set({ isAutoSaving: true, saveStatus: 'saving', saveError: null });
      const result = commitEdit({ source, targetId: currentScoreId });
      finishProductTask(attempt, result === 'saved' ? 'success' : 'failure', { reason: result === 'duplicate' ? 'duplicate' : 'storage' });
      if (result === 'saved') {
        pendingEdit = null;
        if (debounceTimer) clearTimeout(debounceTimer);
        debounceTimer = null;
        void recordSiteUsageUse();
      }
    },
    forceSave: () => {
      const attempt = beginProductTask('save');
      const { source, currentScoreId } = get();
      set({ isAutoSaving: true, saveStatus: 'saving', saveError: null });
      const result = commitEdit({ source, targetId: currentScoreId }, { allowDuplicate: true });
      finishProductTask(attempt, result === 'saved' ? 'success' : 'failure', { reason: 'storage' });
      if (result === 'saved') {
        pendingEdit = null;
        if (debounceTimer) clearTimeout(debounceTimer);
        debounceTimer = null;
        void recordSiteUsageUse();
      }
    },

    score: initialParse.score,
    parseErrors: initialParse.parseErrors,

    // 我的谱子初始化
    myScores: initialScores,
    currentScoreId: initialCurrentScoreId,
    communityPracticeScoreId: null,
    communityPracticeSourceHash: null,
    setCommunityPracticeScoreId: (id, sourceHash) => {
      const validId = id === null ? null : sanitizeCommunityScoreId(id) ?? null;
      if (!validId) {
        set({ communityPracticeScoreId: null, communityPracticeSourceHash: null });
        return;
      }
      const validHash = typeof sourceHash === 'string' && /^[0-9a-f]{64}$/.test(sourceHash)
        ? sourceHash
        : sourceHash === undefined ? scoreSourceHash(get().source) : null;
      set({
        communityPracticeScoreId: validHash ? validId : null,
        communityPracticeSourceHash: validHash,
      });
    },
    isAutoSaving: false,
    saveStatus: recoveryFailed ? 'error' : recoveryDuplicate ? 'duplicate' : 'idle',
    saveError: recoveryFailed ? '恢复草稿尚未写入曲谱库，请重试或下载备份。' : null,
    duplicateScore: recoveryDuplicate,
    lastSavedAt: null,

    playbackStatus: 'idle',
    playbackError: null,
    instrumentId: initialInstrumentId,
    instrumentProgress: null,
    isUsingFallbackInstrument: false,
    preloadInstrument: async () => {
      try {
        await player.preloadInstrument();
      } catch {
        // 后台加载失败后，按播放时可重新尝试。
      }
      void sweepTimbreCache(get().instrumentId);
    },
    setInstrument: (id) => {
      if (!AVAILABLE_INSTRUMENTS.some(instrument => instrument.id === id) || id === get().instrumentId) return;
      trackProductFeature('timbre');
      get().stop();
      player.setInstrument(id);
      set({ instrumentId: id, instrumentProgress: null });
      saveInstrumentPreference(id);
    },
    currentNoteIndex: -1,
    activeNoteIndices: [],
    mutedVoices: [],
    setVoiceMuted: (id, muted) => {
      get().player.setVoiceMuted(id, muted);
      set({ mutedVoices: muted ? [...new Set([...get().mutedVoices, id])] : get().mutedVoices.filter(voice => voice !== id) });
    },
    tempo: initialTempo,
    practiceSpeed: 1,
    setPracticeSpeed: (speed: number) => {
      trackProductFeature('tempo');
      if (!Number.isFinite(speed) || speed < 0.25 || speed > 2) return;
      set({ practiceSpeed: speed });
      player.setTempo(Math.round(get().tempo * speed));
    },
    isLoading: false,
    setTempo: (bpm: number) => {
      trackProductFeature('tempo');
      set({ tempo: bpm });
      get().player.setTempo(Math.round(bpm * get().practiceSpeed));
      if (!savePersistedState(buildPersistedState(get().source, bpm, get().playDelay, get().currentScoreId))) {
        set({ saveStatus: 'error', saveError: '设置保存失败。' });
      }
    },

    playDelay: initialPlayDelay,
    metronomeEnabled: initialMetronomeEnabled,
    setMetronomeEnabled: (enabled: boolean) => {
      if (enabled) trackProductFeature('metronome');
      if (player.status !== 'idle' || get().isMetronomeActive) get().stop();
      player.setMetronomeEnabled(enabled);
      saveMetronomeEnabled(enabled);
      set({ metronomeEnabled: enabled });
    },
    loopSelection: null,
    loopModeActive: false,
    toggleLoopMode: () => {
      const active = get().loopModeActive;
      if (!active) trackProductFeature('loop');
      if (active) {
        if (get().player.status !== 'idle') get().player.stop();
        get().player.setLoopRange(null);
      }
      set({ loopModeActive: !active, loopSelection: null });
    },
    loopWholeScore: (gap) => {
      const score = get().score;
      if (!score?.measures.length) return;
      const { measures, secondaryVoice } = score;
      const lower = secondaryVoice?.measures ?? [];
      const range = {
        startMeasure: measures[0].number,
        endMeasure: Math.max(measures[measures.length - 1].number, lower[lower.length - 1]?.number ?? 0),
      };
      if (player.status !== 'idle') get().stop();
      player.setLoopGapBeats(gap);
      player.setLoopRange(range);
      set({ loopModeActive: true, loopSelection: range });
    },
    startLoopAt: (measure: number) => {
      if (player.status !== 'idle') get().stop();
      player.setLoopRange(null);
      set({
        loopModeActive: true,
        loopSelection: { startMeasure: measure, endMeasure: null },
      });
    },
    selectLoopMeasure: (measure: number) => {
      if (!get().loopModeActive) return;
      const current = get().loopSelection;
      if (!current || current.endMeasure !== null) {
        get().player.setLoopRange(null);
        if (get().player.status !== 'idle') get().player.stop();
        set({ loopSelection: { startMeasure: measure, endMeasure: null } });
        return;
      }
      const range = {
        startMeasure: Math.min(current.startMeasure, measure),
        endMeasure: Math.max(current.startMeasure, measure),
      };
      if (get().player.status !== 'idle') get().player.stop();
      get().player.setLoopRange(range);
      set({ loopSelection: range });
    },
    clearLoopSelection: () => {
      if (get().player.status !== 'idle') get().player.stop();
      get().player.setLoopRange(null);
      set({ loopSelection: null, loopModeActive: false });
    },
    countdownValue: 0,
    isMetronomeActive: false,
    noteFontSize: savedNoteFontSize ?? initialNoteFontSize,
    hasCustomNoteFontSize: savedNoteFontSize !== null,
    setNoteFontSize: (size: number) => {
      saveScoreFontSize(size);
      set({ noteFontSize: size, hasCustomNoteFontSize: true });
    },
    pagePetHidden: loadPagePetHidden(),
    setPagePetHidden: (hidden: boolean) => {
      savePagePetHidden(hidden);
      set({ pagePetHidden: hidden });
    },
    setPlayDelay: (beats: number) => {
      set({ playDelay: beats });
      if (!savePersistedState(buildPersistedState(get().source, get().tempo, beats, get().currentScoreId))) {
        set({ saveStatus: 'error', saveError: '设置保存失败。' });
      }
    },
    cancelCountdown: () => {
      playbackRequest++;
      finishProductTask(playAttempt, 'cancel');
      playAttempt = undefined;
      get().player.stopMetronomeWarmup();
      set({ countdownValue: 0, isMetronomeActive: false, isLoading: false });
    },

    player,

    // OCR 状态初始化
    ...recognitionState,

    play: async (scoreOverride?: Score) => {
      if (get().isLoading) return;
      if (get().isMetronomeActive) {
        get().stop();
        return;
      }
      const attempt = get().player.status === 'paused' && scoreOverride === undefined ? undefined : beginProductTask('play');
      playAttempt = attempt;
      const request = ++playbackRequest;
      set({ playbackError: null });
      let current = get();
      if (parsedSource !== current.source) {
        const parsed = parseEditorSource(current.source);
        parsedSource = current.source;
        const scoreTempo = parsed.score?.metadata?.tempo;
        if (scoreTempo) current.player.setTempo(Math.round(scoreTempo * get().practiceSpeed));
        set({ score: parsed.score, parseErrors: parsed.parseErrors, ...(scoreTempo ? { tempo: scoreTempo } : {}) });
        current = get();
      }
      const { player, playDelay } = current;
      const score = scoreOverride ?? current.score;
      if (!score) {
        finishProductTask(attempt, 'failure', { reason: 'invalid_score' });
        return;
      }
      if (current.parseErrors.some(error => error.message.includes('反复'))) {
        finishProductTask(attempt, 'failure', { reason: 'invalid_score' });
        set({ playbackError: '请先修正反复记号诊断，再播放曲谱。' });
        return;
      }
      if (score.secondaryVoice && current.parseErrors.length) {
        finishProductTask(attempt, 'failure', { reason: 'invalid_score' });
        set({ playbackError: '请先修正双声部曲谱中的语法或小节时值错误。' });
        return;
      }

      /** 实际开始音频播放 */
      const doPlay = async (preparedScore?: Score) => {
        if (request !== playbackRequest) return;
        try {
          set({ isLoading: true });
          const { score: stateScore, loopSelection: selection, tempo, practiceSpeed } = get();
          const latestScore = scoreOverride ?? stateScore;
          if (!latestScore) {
            finishProductTask(attempt, 'failure', { reason: 'invalid_score' });
            return;
          }
          // 暂停状态下直接恢复，不能调用 loadScore（其内部会 stop，导致状态重置为 idle 从头播放）；
          // 临时调号录音必须加载本次覆盖的曲谱。
          if (latestScore !== preparedScore && (scoreOverride !== undefined || player.status !== 'paused')) {
            player.loadScore(latestScore);
          }
          player.setLoopRange(selection?.endMeasure !== null && selection
            ? { startMeasure: selection.startMeasure, endMeasure: selection.endMeasure }
            : null);
          player.setTempo(Math.round(tempo * practiceSpeed));
          // 延迟已在预热节拍器期间完成，这里不再延迟
          await player.play(0);
          if (request === playbackRequest && player.status !== 'playing') {
            finishProductTask(attempt, 'failure', { reason: 'audio' });
          }
        } catch (error) {
          if (request === playbackRequest) {
            finishProductTask(attempt, 'failure', { reason: 'audio' });
            console.error('播放失败:', error);
            player.stop();
            set({ playbackError: '音频播放失败，请重试。' });
          }
        } finally {
          if (request === playbackRequest) set({ isLoading: false });
        }
      };

      // 延迟拍数 > 0 时，启动预热节拍器
      if (playDelay > 0 && player.status !== 'paused') {
        set({ countdownValue: playDelay, isMetronomeActive: true, isLoading: true });

        try {
          player.loadScore(score);
          player.setTempo(Math.round(current.tempo * current.practiceSpeed));
          await player.startMetronomeWarmup(playDelay, () => {
            if (request !== playbackRequest) return;
            set({ countdownValue: 0, isMetronomeActive: false });
            void doPlay(score);
          }, (remainingBeats) => {
            if (request === playbackRequest) set({ countdownValue: remainingBeats, isLoading: false });
          });
        } catch (error) {
          if (request === playbackRequest) {
            finishProductTask(attempt, 'failure', { reason: 'audio' });
            console.error('节拍器预热失败:', error);
            get().stop();
            set({ playbackError: '音频加载或节拍器启动失败，请重试。' });
          }
        }
        return;
      }

      await doPlay();
    },

    pause: () => {
      get().player.pause();
      // 暂停时清理倒计时状态（但不调用 stopMetronomeWarmup，它会清除 Transport 调度导致无法继续播放）
      set({ countdownValue: 0, isMetronomeActive: false });
      // 仅停止节拍器预热的定时器，不调用 get().player.stopMetronomeWarmup()
      // 因为后者会调用 Transport.cancel() 清除所有调度，导致恢复播放时无音符可播放
    },

    stop: () => {
      playbackRequest++;
      finishProductTask(playAttempt, 'cancel');
      playAttempt = undefined;
      // 同时取消倒计时
      set({ countdownValue: 0, isMetronomeActive: false, isLoading: false });
      get().player.stopMetronomeWarmup();
      get().player.stop();
      set({ playbackError: null });
    },

    loadSourceAsDraft: (source: string) => {
      if (!flushPendingEdit()) return false;
      const { score, parseErrors } = parseEditorSource(source);
      const tempo = score?.metadata?.tempo ?? get().tempo;
      // 先确认恢复状态可写；失败时保持当前文档、绑定和播放状态。
      if (!savePersistedState(buildPersistedState(source, tempo, get().playDelay, null))) {
        set({ saveStatus: 'error', saveError: '曲谱未加载：本地草稿保存失败，请重试或下载备份。' });
        return false;
      }
      get().stop();
      player.setLoopRange(null);
      editRevision++;
      parsedSource = source;
      player.setTempo(Math.round(tempo * get().practiceSpeed));
      set({
        currentScoreId: null,
        communityPracticeScoreId: null,
        communityPracticeSourceHash: null,
        source,
        score,
        parseErrors,
        tempo,
        loopSelection: null,
        loopModeActive: false,
        currentNoteIndex: -1,
        activeNoteIndices: [],
        isAutoSaving: false,
        saveStatus: 'idle',
        saveError: null,
        duplicateScore: null,
        lastSavedAt: null,
      });
      return true;
    },

    loadTemplate: (template: ScoreTemplate) => get().loadSourceAsDraft(template.source),

    loadLibraryScore: (categoryId: string, scoreId: string) => {
      const template = getLibraryScore(categoryId, scoreId);
      return template ? get().loadTemplate(template) : false;
    },

    applyOCRResult: (mode: ImportMode, reviewedSource?: string) => {
      const { ocrResult, ocrDraft, source } = get();
      const result = ocrResult ?? ocrDraft;
      if (!result) return;

      const recognized = reviewedSource ?? result.source;
      const importedSource = mode === 'replace' ? recognized : appendRecognizedScore(source, recognized);
      if (importedSource !== source) {
        queueSourceEdit(importedSource, true);
        recognitionState.recordOCRApplied();
      }

      // 应用后清除 OCR 状态
      get().clearOCRState();
    },

    // ============================================================
    // 我的谱子操作
    // ============================================================

    loadMyScore: (id: string) => {
      if (!flushPendingEdit()) return;
      get().stop();
      const found = findMyScore(id);
      if (!found) return;
      markScoreOpened(found.id);
      get().player.setLoopRange(null);
      set({ loopSelection: null, loopModeActive: false });
      const practiceLink = communityPracticeLinkForScore(found);
      set({
        currentScoreId: found.id,
        communityPracticeScoreId: practiceLink?.scoreId ?? null,
        communityPracticeSourceHash: practiceLink ? scoreSourceHash(found.source) : null,
        myScores: loadMyScores(),
      });
      get().setSourceImmediate(found.source);
      savePersistedState(buildPersistedState(found.source, get().tempo, get().playDelay, found.id));
    },

    deleteScore: (id: string, options) => {
      if (!flushPendingEdit()) return;
      const targetId = resolveScoreId(id);
      try {
        deleteMyScore(id, options);
      } catch {
        set({ saveStatus: 'error', saveError: '删除未保存，请重试或下载备份。' });
        return;
      }
      // 默认与曲谱同生命周期；用户也可以选择保留录音。
      if (options?.deleteRecordings !== false) {
        void deleteRecordingsForScore(targetId).catch(() => undefined);
      }
      const updated = loadMyScores();
      const activeScoreId = get().currentScoreId;
      const currentScoreId = activeScoreId ? resolveScoreId(activeScoreId) : null;
      const clearDeletedDuplicate = (get().duplicateScore?.id === targetId || currentScoreId === targetId)
        ? { duplicateScore: null, ...(get().saveStatus === 'duplicate' ? { saveStatus: 'idle' as const } : {}) }
        : {};
      if (currentScoreId === targetId) {
        set({ currentScoreId: null, myScores: updated, ...clearDeletedDuplicate });
        savePersistedState(buildPersistedState(get().source, get().tempo, get().playDelay, null));
      } else {
        set({ myScores: updated, ...clearDeletedDuplicate });
      }
    },

    renameScore: (id: string, title: string): RenameScoreResult => {
      if (!flushPendingEdit()) return { status: 'failed' };
      const existing = findMyScore(id);
      if (isCommunitySubscriberLocked(existing)) return { status: 'failed' };
      if (!existing) return { status: 'failed' };
      const titleHeader = /^(\s*(?:标题|title)\s*[:：]).*$/mi;
      const hasTitleHeader = titleHeader.test(existing.source);
      let source = existing.source.replace(titleHeader, (_match, prefix: string) => `${prefix}${title}`);
      if (source === existing.source && !hasTitleHeader) {
        source = source.startsWith('---')
          ? source.replace(/^---\s*\n/, (separator) => `${separator}标题：${title}\n`)
          : `标题：${title}\n${source}`;
      }
      // 标题和谱文都没有变化时不写库，也避免已有重复谱在空重命名时误报。
      if (title === existing.title && source === existing.source) return { status: 'saved' };
      const duplicate = findIdenticalScore(source, existing.id);
      if (duplicate) return { status: 'duplicate', duplicateTitle: duplicate.title };
      try {
        updateMyScore(existing.id, { title, source });
      } catch {
        set({ saveStatus: 'error', saveError: '重命名未保存，请重试或下载备份。' });
        return { status: 'failed' };
      }
      if (get().currentScoreId === existing.id) {
        get().setSourceImmediate(source);
      }
      set({ myScores: loadMyScores() });
      return { status: 'saved' };
    },

    recordPractice: (id: string) => {
      try {
        const updated = recordScorePractice(id);
        if (updated) set({ myScores: loadMyScores() });
      } catch {
        // 练习统计不影响录音本身，写入失败时静默保留录音。
      }
    },

    ensureCurrentScoreSaved: () => {
      const currentId = get().currentScoreId;
      if (currentId) return currentId;
      // 取消尚未落盘的防抖编辑，直接用当前源码建谱或绑定，避免稍后按旧 targetId 重复创建。
      if (debounceTimer) {
        clearTimeout(debounceTimer);
        debounceTimer = null;
      }
      if (parseDebounceTimer) {
        clearTimeout(parseDebounceTimer);
        parseDebounceTimer = null;
      }
      pendingEdit = null;
      editRevision++;
      const current = get();
      try {
        const { score, parseErrors } = parseEditorSource(current.source);
        parsedSource = current.source;
        let saved = findIdenticalScore(current.source, null);
        if (!saved) {
          const title = extractTitle(score, current.source);
          saved = createMyScore(current.source, title);
        }
        const scoreTempo = score?.metadata?.tempo;
        set({
          score,
          parseErrors,
          currentScoreId: saved.id,
          myScores: loadMyScores(),
          isAutoSaving: false,
          saveStatus: 'saved',
          saveError: null,
          duplicateScore: null,
          lastSavedAt: new Date(),
          ...(scoreTempo ? { tempo: scoreTempo } : {}),
        });
        if (!savePersistedState(buildPersistedState(current.source, scoreTempo ?? current.tempo, current.playDelay, saved.id, saved.updatedAt))) {
          set({ saveStatus: 'error', saveError: '曲谱已保存到我的谱子，恢复草稿写入失败，请重试。' });
        }
        return saved.id;
      } catch (error) {
        console.error('练习曲谱自动保存失败:', error);
        set({
          isAutoSaving: false,
          saveStatus: 'error',
          saveError: '练习曲谱自动保存失败，请重试或下载备份。',
          duplicateScore: null,
        });
        return null;
      }
    },

    newScore: () => {
      if (!flushPendingEdit()) return;
      player.setLoopRange(null);
      set({ loopSelection: null, loopModeActive: false });
      set({ currentScoreId: null, communityPracticeScoreId: null, communityPracticeSourceHash: null });
      const emptySource = `---
标题：未命名曲谱
调号：C
拍号：4/4
速度：98
---

Q 1 2 3 1 |`;
      get().setSourceImmediate(emptySource);
      savePersistedState(buildPersistedState(emptySource, get().tempo, get().playDelay, null));
    },

    refreshMyScores: () => {
      set({ myScores: loadMyScores() });
    },

    saveAsNewScore: (source: string, titleSuffix?: string) => {
      if (isSubscriberLocked(get().currentScoreId)) return;
      const attempt = beginProductTask('save');
      if (!flushPendingEdit()) {
        finishProductTask(attempt, 'failure', { reason: 'storage' });
        return;
      }
      const { score: parsedScore } = parseEditorSource(source);
      const baseTitle = extractTitle(parsedScore, source);
      let finalSource = source;
      let title = baseTitle;
      if (titleSuffix) {
        title = `${baseTitle}-${titleSuffix}`;
        // 同步更新源码中的标题字段
        finalSource = source.replace(
          /^(标题[：:])(.+)$/m,
          `$1${title}`
        );
      }
      const { score, parseErrors } = parseEditorSource(finalSource);
      get().stop();
      player.setLoopRange(null);
      parsedSource = finalSource;
      let created: MyScore;
      try {
        created = createMyScore(finalSource, title);
      } catch {
        finishProductTask(attempt, 'failure', { reason: 'storage' });
        set({ source: finalSource, score, parseErrors, currentScoreId: null, loopSelection: null, loopModeActive: false, saveStatus: 'error', saveError: '另存失败，已保留新稿，请重试或下载备份。', duplicateScore: null });
        savePersistedState(buildPersistedState(finalSource, get().tempo, get().playDelay, null));
        return;
      }
      const scoreTempo = score?.metadata?.tempo;
      if (scoreTempo) {
        get().player.setTempo(Math.round(scoreTempo * get().practiceSpeed));
      }
      set({
        loopSelection: null,
        loopModeActive: false,
        saveStatus: 'saved',
        saveError: null,
        duplicateScore: null,
        source: finalSource,
        score,
        parseErrors,
        currentScoreId: created.id,
        myScores: loadMyScores(),
        lastSavedAt: new Date(),
        ...(scoreTempo ? { tempo: scoreTempo } : {}),
      });
      if (!savePersistedState(buildPersistedState(finalSource, scoreTempo ?? get().tempo, get().playDelay, created.id, created.updatedAt))) {
        finishProductTask(attempt, 'failure', { reason: 'storage' });
        set({ saveStatus: 'error', saveError: '曲谱已保存，恢复草稿写入失败，请重试。' });
        return;
      }
      finishProductTask(attempt, 'success');
      void recordSiteUsageUse();
    },
  };
});
