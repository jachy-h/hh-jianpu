import { useCallback, useEffect, useRef, useState } from 'react';
import { useStore } from '../../store/useStore';
import { migrateScoresToFileSystem, resolveScoreId } from '../../services/myScores';
import {
  getActiveDirectoryHandle,
  getSavedDirectoryHandle,
  getStorageLocation,
  pickStorageDirectory,
  requestDirectoryPermission,
} from '../../services/storageLocation';
import {
  RecordingStorageError,
  deleteRecordingClip,
  ensureRecordingStorage,
  loadRecordingClips,
  migrateRecordingsToFileSystem,
  prepareRecordingDirectory,
  saveRecordingClip,
} from '../../services/recordings';
import {
  describeMicrophoneError,
  selectRecordingMimeType,
  shouldDiscardRecordingWithoutPitch,
} from '../../services/recording';
import { createPitchSampler, type PitchSampler } from '../../services/pitch';
import { getPitchOverlayStore } from '../../services/pitchOverlay';
import { measurePerformanceCoverage, scoreRecording, type RecordingScore } from '../../services/recordingScore';
import { isRecordingTooShort, RECORDING_INSUFFICIENT_COVERAGE } from '../../services/recordingScoreConfig';
import { type RecordingInput, recordingConstraints, relativePitch } from '../../services/recordingInput';
import { withScoreKey } from '../../services/recordingKeyPrompt';
import { attachPracticeScore, clearPracticeScoreForRecording } from '../../services/practiceSessions';
import type { PitchOverlaySource, PitchSample } from '@hh-jianpu/score-view';
import type { KeyName, Player, Score } from '@hh-jianpu/core';
import { trackProductFeature } from '../../services/productAnalytics';

export interface RecordingClip {
  readonly id: string;
  /** 归组用的 canonical 曲谱 ID。 */
  readonly scoreId: string;
  /** 实际存放目录/浏览器索引使用的原始曲谱 ID，删除时用。 */
  readonly storageScoreId: string;
  readonly url: string;
  readonly durationSec: number;
  readonly createdAt: number;
  readonly pitchTrack: readonly PitchSample[];
  /** 录制时实际使用的调号；旧录音没有此字段时按当前曲谱调号解释。 */
  readonly scoreKey?: KeyName;
  readonly completeness?: number;
  readonly performanceCoverage?: number;
}

export type RecordingPhase = 'idle' | 'arming' | 'recording' | 'paused';

interface RecordingSession {
  readonly recorder: MediaRecorder;
  readonly stream: MediaStream;
  readonly scoreId: string;
  /** 录制开始时的曲谱快照，用于把音高采样对应回正确音符。 */
  readonly score: Score | null;
  /** 本次录音实际使用的调号，随录音保存以便回看时还原评分。 */
  readonly scoreKey: KeyName | null;
  /** 演奏中音 1 相对谱面的八度偏移。 */
  readonly octave: number;
  readonly chunks: Blob[];
  /** 录制过程中的音高轨迹。 */
  readonly pitchTrack: PitchSample[];
  sampler: PitchSampler | null;
  /** 当前录音段的起始时间；暂停时为 null。 */
  startedAt: number | null;
  /** 已累计的有效录音时长（毫秒），不含暂停时间。 */
  accumulatedMs: number;
  completeness: number | undefined;
  timeline?: ReturnType<Player['getRecordingTimeline']>;
  canceled: boolean;
  /** 已调用 stop，等待 onstop 完成收尾。 */
  stopping: boolean;
  finalized: boolean;
}

export interface RecordingResultState {
  readonly clipId: string;
  readonly scoreId: string;
  readonly scoreSnapshot: Score;
  readonly firstPracticedNote?: number;
  readonly score: RecordingScore;
  readonly createdAt: number;
}

export interface RecordingController {
  readonly phase: RecordingPhase;
  readonly clips: RecordingClip[];
  /** 当前在谱面显示目标音高与偏差竖线、并在列表中高亮的录音。 */
  readonly activeClipId: string | null;
  readonly elapsedSec: number;
  /** 最近一次录音的评分结果，用于评分动效。 */
  readonly lastResult: RecordingResultState | null;
  /** 完成度低于最低线时本次录音的完成度，用于提示弹窗。 */
  readonly tooShortCompleteness: number | null;
  readonly error: string | null;
  /** 需要先选择本地存储位置时弹出引导。 */
  readonly storagePromptOpen: boolean;
  /** 已选目录但浏览器尚未授权，录音需要重新授权才能读取/写入。 */
  readonly needsDirectoryPermission: boolean;
  /** 谱面音高叠加层数据源。 */
  readonly pitchOverlay: PitchOverlaySource;
  /** 开始录音时可指定本次临时调号；结束录音时忽略该参数。 */
  toggleRecording: (recordingKey?: KeyName, input?: RecordingInput) => void;
  selectStorageDirectory: () => void;
  authorizeDirectory: () => void;
  dismissStoragePrompt: () => void;
  showClipPitch: (clip: RecordingClip, playing: boolean, currentTime: number) => void;
  selectClip: (clip: RecordingClip) => void;
  /** 删除录音；`deleteScore` 为 true 时在录音删除成功后清除对应练习分数。 */
  deleteClip: (id: string, deleteScore?: boolean) => void;
  dismissError: () => void;
  dismissResult: () => void;
  dismissTooShort: () => void;
}

const RECORD_TIMESLICE_MS = 250;
const ARMING_TIMEOUT_MS = 30_000;
const MIN_CLIP_SECONDS = 0.3;
/** play() 异步启动时，status 可能短暂停留在 idle；留出宽限期再判定失败。 */
const PLAYBACK_IDLE_GRACE_MS = 500;

const createClipId = (): string => (
  typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
    ? `clip-${crypto.randomUUID()}`
    : `clip-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
);

/**
 * 录音控制：静音播放动画的同时录制麦克风。
 *
 * - 首次录音前确认本地存储位置（曲谱/录音子目录）；
 * - 录音按曲谱 ID 持久化，切换曲谱时加载对应片段；
 * - 播放暂停时同步暂停录音，恢复时继续；
 * - 播放自然结束、按停止或再次点击录音时收尾，生成可试听片段。
 */
export function useRecording(): RecordingController {
  const status = useStore(state => state.playbackStatus);
  const isLoading = useStore(state => state.isLoading);
  const countdownValue = useStore(state => state.countdownValue);
  const isMetronomeActive = useStore(state => state.isMetronomeActive);
  const scoreId = useStore(state => state.currentScoreId);

  const [phase, setPhaseState] = useState<RecordingPhase>('idle');
  const phaseRef = useRef<RecordingPhase>('idle');
  const readPhase = useCallback((): RecordingPhase => phaseRef.current, []);
  const setPhase = useCallback((next: RecordingPhase) => {
    phaseRef.current = next;
    setPhaseState(next);
  }, []);

  const [clips, setClips] = useState<RecordingClip[]>([]);
  const clipsRef = useRef<RecordingClip[]>([]);
  const [activeClipId, setActiveClipId] = useState<string | null>(null);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [lastResult, setLastResult] = useState<RecordingResultState | null>(null);
  const [tooShortCompleteness, setTooShortCompleteness] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [storagePrompt, setStoragePrompt] = useState<{ recordingKey?: KeyName; input?: RecordingInput } | null>(null);
  const [savedDirectory, setSavedDirectory] = useState<FileSystemDirectoryHandle | null>(null);
  const [needsDirectoryPermission, setNeedsDirectoryPermission] = useState(false);

  const sessionRef = useRef<RecordingSession | null>(null);
  /** 让仍在等待麦克风授权的请求失效。 */
  const requestRef = useRef(0);
  const tickerRef = useRef<number | null>(null);
  /** 尚未落盘的录音；删除前先等它写完，避免片段被后台写入复活。 */
  const pendingSavesRef = useRef(new Map<string, Promise<unknown>>());

  const pitchOverlay = getPitchOverlayStore();
  const activePitchClipIdRef = useRef<string | null>(null);
  /** 同步高亮状态和叠加层归属，避免旧音频的暂停事件把选中改回去。 */
  const setActiveClip = useCallback((id: string | null) => {
    activePitchClipIdRef.current = id;
    setActiveClipId(id);
  }, []);
  /** 是否已经经历过预备拍，用于在倒计时结束时静音。 */
  const warmupSeenRef = useRef(false);

  const stopTicker = useCallback(() => {
    if (tickerRef.current !== null) {
      window.clearInterval(tickerRef.current);
      tickerRef.current = null;
    }
  }, []);

  const measureElapsed = useCallback(() => {
    const session = sessionRef.current;
    if (!session) return;
    const activeMs = session.startedAt === null ? 0 : performance.now() - session.startedAt;
    setElapsedSec((session.accumulatedMs + activeMs) / 1000);
  }, []);

  const startTicker = useCallback(() => {
    stopTicker();
    measureElapsed();
    tickerRef.current = window.setInterval(measureElapsed, 200);
  }, [measureElapsed, stopTicker]);

  const replaceClips = useCallback((next: RecordingClip[]) => {
    const keep = new Set(next.map(clip => clip.id));
    for (const clip of clipsRef.current) {
      if (!keep.has(clip.id)) URL.revokeObjectURL(clip.url);
    }
    clipsRef.current = next;
    setClips(next);
  }, []);

  /** 重新读取当前曲谱的录音（切换或授权目录后使用），保留尚未落盘的片段。 */
  const reloadClips = useCallback(async () => {
    const targetScoreId = useStore.getState().currentScoreId;
    if (!targetScoreId) return;
    const records = await loadRecordingClips(targetScoreId).catch(() => null);
    if (!records || useStore.getState().currentScoreId !== targetScoreId) return;
    const loaded = records.map(record => ({
      id: record.id,
      scoreId: record.scoreId,
      storageScoreId: record.storageScoreId,
      url: URL.createObjectURL(record.blob),
      durationSec: record.durationSec,
      createdAt: record.createdAt,
      pitchTrack: record.pitchTrack,
      ...(record.scoreKey ? { scoreKey: record.scoreKey } : {}),
      ...(record.completeness !== undefined ? { completeness: record.completeness } : {}),
      ...(record.performanceCoverage !== undefined ? { performanceCoverage: record.performanceCoverage } : {}),
    }));
    replaceClips([
      ...loaded,
      ...clipsRef.current.filter(clip => clip.scoreId === targetScoreId && !loaded.some(item => item.id === clip.id)),
    ]);
  }, [replaceClips]);

  const finalizeSession = useCallback((session: RecordingSession) => {
    if (session.finalized) return;
    session.finalized = true;
    session.stream.getTracks().forEach(track => track.stop());
    if (sessionRef.current === session) sessionRef.current = null;
    if (session.canceled) return;

    const durationSec = session.accumulatedMs / 1000;
    const blob = new Blob(session.chunks, { type: session.recorder.mimeType || 'audio/webm' });
    if (blob.size === 0 || durationSec < MIN_CLIP_SECONDS) {
      setError('没有录到声音，请检查麦克风后重试');
      return;
    }
    if (isRecordingTooShort(session.completeness)) {
      setTooShortCompleteness(session.completeness ?? null);
      return;
    }
    if (shouldDiscardRecordingWithoutPitch(session.score, session.pitchTrack)) {
      setError('没有检测到音高，本次录音未保存。请检查麦克风或环境噪音后重试');
      return;
    }

    const id = createClipId();
    const createdAt = Date.now();
    const canonicalScoreId = resolveScoreId(session.scoreId);
    const coverage = session.score && !session.score.secondaryVoice
      ? session.timeline && session.completeness !== undefined
        ? measurePerformanceCoverage(session.timeline.events, session.pitchTrack, session.completeness * session.timeline.totalBeats)
        : 0
      : undefined;
    const result = scoreRecording(session.score, session.pitchTrack, session.completeness, coverage);
    if (!result && coverage !== undefined) setError(RECORDING_INSUFFICIENT_COVERAGE);
    const progress = {
      ...(session.completeness !== undefined ? { completeness: session.completeness } : {}),
      ...(coverage !== undefined ? { performanceCoverage: coverage } : {}),
    };
    // 一次录音的播放会话已在开始时计作练习，这里不再重复计数。
    // 若录制期间已切换到别的曲谱，只保存文件，不把片段塞进当前曲谱列表。
    if (useStore.getState().currentScoreId === canonicalScoreId) {
      replaceClips([{
        id,
        scoreId: canonicalScoreId,
        storageScoreId: canonicalScoreId,
        url: URL.createObjectURL(blob),
        durationSec,
        createdAt,
        pitchTrack: session.pitchTrack,
        ...(session.scoreKey ? { scoreKey: session.scoreKey } : {}),
        ...progress,
      }, ...clipsRef.current]);
      if (session.pitchTrack.length > 0) {
        setActiveClip(id);
        pitchOverlay.set({
          active: true,
          samples: session.pitchTrack,
          revealTime: null,
          ...(session.scoreKey ? { key: session.scoreKey } : {}),
        });
      }
      if (result && session.score) {
        const firstPracticedNote = session.pitchTrack.find(sample => sample.n !== undefined && Number.isFinite(sample.m))?.n;
        setLastResult({ clipId: id, scoreId: canonicalScoreId, scoreSnapshot: session.score, firstPracticedNote, score: result, createdAt });
      }
    }
    // 起播时已经记过一次练习，这里只把本次录音的评分补到那次会话上。
    if (result) {
      trackProductFeature('scoring');
      attachPracticeScore(canonicalScoreId, result.total, createdAt, id);
    }

    const saveTask = saveRecordingClip({
      id,
      scoreId: canonicalScoreId,
      mimeType: blob.type || session.recorder.mimeType || 'audio/webm',
      durationSec,
      createdAt,
      blob,
      pitchTrack: session.pitchTrack,
      ...(session.scoreKey ? { scoreKey: session.scoreKey } : {}),
      ...progress,
    }).then(result => {
      if (result.warning) setError(result.warning);
    }).catch(saveError => {
      setError(saveError instanceof Error ? `录音保存失败：${saveError.message}` : '录音保存失败');
    }).finally(() => {
      pendingSavesRef.current.delete(id);
    });
    pendingSavesRef.current.set(id, saveTask);
  }, [pitchOverlay, replaceClips, setActiveClip]);

  const finishRecording = useCallback((canceled: boolean) => {
    const session = sessionRef.current;
    if (!session) {
      // 可能还在等待麦克风授权，作废这次请求。
      requestRef.current++;
      setPhase('idle');
      setElapsedSec(0);
      useStore.getState().player.setOutputMuted(false);
      return;
    }
    if (session.stopping) return;
    session.stopping = true;
    session.canceled = canceled;
    if (!canceled) session.completeness = useStore.getState().player.getPlaybackProgress();
    session.sampler?.stop();
    session.sampler = null;
    if (canceled) {
      setActiveClip(null);
      pitchOverlay.reset();
    }
    if (session.startedAt !== null) {
      session.accumulatedMs += performance.now() - session.startedAt;
      session.startedAt = null;
    }
    stopTicker();
    setPhase('idle');
    setElapsedSec(0);
    useStore.getState().player.setOutputMuted(false);
    try {
      if (session.recorder.state === 'inactive') finalizeSession(session);
      else session.recorder.stop();
    } catch {
      finalizeSession(session);
    }
  }, [finalizeSession, pitchOverlay, setActiveClip, setPhase, stopTicker]);

  const startPitchSampling = useCallback((session: RecordingSession) => {
    // 双声部暂不支持音高可视化，避免把单条旋律线误配到两个声部。
    if (useStore.getState().score?.secondaryVoice) return;
    try {
      const sampler = createPitchSampler(session.stream, midi => {
        if (session.startedAt === null || session.stopping) return;
        const elapsed = (session.accumulatedMs + performance.now() - session.startedAt) / 1000;
        const state = useStore.getState();
        const beat = state.player.playbackBeat;
        const noteIndex = state.currentNoteIndex;
        if (!Number.isFinite(beat) || beat < 0) return;
        session.pitchTrack.push({
          t: Number(elapsed.toFixed(2)),
          m: relativePitch(midi, session.octave),
          b: Number(beat.toFixed(2)),
          ...(noteIndex >= 0 ? { n: noteIndex } : {}),
        });
      }, { maxFrequency: 2400 });
      session.sampler = sampler;
      sampler?.start();
    } catch {
      session.sampler = null;
    }
  }, []);

  const openStoragePrompt = useCallback((recordingKey?: KeyName, input?: RecordingInput) => {
    setStoragePrompt({ recordingKey, input });
    void getSavedDirectoryHandle().then(handle => setSavedDirectory(handle)).catch(() => setSavedDirectory(null));
  }, []);

  const checkDirectoryPermission = useCallback(async () => {
    try {
      if ((await getStorageLocation()).type !== 'fileSystem') {
        setNeedsDirectoryPermission(false);
        return;
      }
      if (await getActiveDirectoryHandle()) {
        setNeedsDirectoryPermission(false);
        return;
      }
      setNeedsDirectoryPermission(Boolean(await getSavedDirectoryHandle()));
    } catch {
      setNeedsDirectoryPermission(false);
    }
  }, []);

  const authorizeDirectory = useCallback(async () => {
    const handle = savedDirectory ?? await getSavedDirectoryHandle().catch(() => null);
    setSavedDirectory(handle);
    if (!handle) {
      openStoragePrompt();
      return;
    }
    if (!await requestDirectoryPermission(handle)) {
      setError('未获得本地目录权限，请重新选择存储位置');
      openStoragePrompt();
      return;
    }
    setNeedsDirectoryPermission(false);
    await reloadClips();
  }, [openStoragePrompt, reloadClips, savedDirectory]);

  const beginRecording = useCallback(async (recordingKey?: KeyName, input?: RecordingInput) => {
    if (phaseRef.current !== 'idle') return;
    const existing = sessionRef.current;
    if (existing && !existing.stopping) return;

    const store = useStore.getState();
    if (store.playbackStatus !== 'idle' || store.isMetronomeActive) store.stop();
    setError(null);
    setLastResult(null);
    setTooShortCompleteness(null);
    setActiveClip(null);
    pitchOverlay.reset();
    setPhase('arming');

    try {
      await ensureRecordingStorage();
    } catch (storageError) {
      setPhase('idle');
      if (storageError instanceof RecordingStorageError && storageError.code === 'needs-directory') {
        openStoragePrompt(recordingKey, input);
      } else {
        setError(storageError instanceof Error ? storageError.message : '录音存储位置不可用');
      }
      return;
    }
    // 等待授权期间可能已被取消（超时或再次点击录音）。
    if (readPhase() !== 'arming') return;

    let state = useStore.getState();
    const recordingScoreId = state.currentScoreId ?? state.ensureCurrentScoreSaved();
    if (!recordingScoreId) {
      setPhase('idle');
      setError('曲谱尚未保存，无法关联录音');
      return;
    }
    state = useStore.getState();
    if (readPhase() !== 'arming') return;

    if (typeof MediaRecorder === 'undefined' || !navigator.mediaDevices
      || typeof navigator.mediaDevices.getUserMedia !== 'function') {
      setPhase('idle');
      setError('当前浏览器不支持录音');
      return;
    }

    const request = ++requestRef.current;
    let stream: MediaStream | null = null;
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        audio: recordingConstraints(input),
      });
      if (request !== requestRef.current || readPhase() !== 'arming') {
        stream.getTracks().forEach(track => track.stop());
        return;
      }

      const mimeType = selectRecordingMimeType(
        type => typeof MediaRecorder.isTypeSupported === 'function' && MediaRecorder.isTypeSupported(type),
      );
      let recorder: MediaRecorder;
      try {
        recorder = new MediaRecorder(stream, mimeType ? { mimeType } : undefined);
      } catch {
        recorder = new MediaRecorder(stream);
      }

      const sessionScore = state.score ? withScoreKey(state.score, recordingKey) : null;
      const session: RecordingSession = {
        recorder,
        stream,
        scoreId: recordingScoreId,
        score: sessionScore,
        octave: input?.octave ?? 0,
        scoreKey: sessionScore?.metadata.key ?? null,
        chunks: [],
        pitchTrack: [],
        sampler: null,
        startedAt: null,
        accumulatedMs: 0,
        completeness: undefined,
        canceled: false,
        stopping: false,
        finalized: false,
      };
      sessionRef.current = session;
      recorder.ondataavailable = event => { if (event.data.size > 0) session.chunks.push(event.data); };
      recorder.onstop = () => finalizeSession(session);
      recorder.onerror = () => {
        setError('录音中断，请重试');
        finishRecording(true);
        useStore.getState().stop();
      };

      // 有预备拍时先让节拍器出声；倒计时结束、真正开始播放时再静音。
      if (useStore.getState().playDelay === 0) useStore.getState().player.setOutputMuted(true);
      // 录音器在 status 变为 playing 时才真正开始，避免录入倒计时空白。
      void useStore.getState().play(sessionScore ?? undefined);
    } catch (err) {
      stream?.getTracks().forEach(track => track.stop());
      useStore.getState().player.setOutputMuted(false);
      if (request !== requestRef.current) return;
      setPhase('idle');
      setError(describeMicrophoneError(err));
    }
  }, [finalizeSession, finishRecording, openStoragePrompt, pitchOverlay, readPhase, setActiveClip, setPhase]);

  const selectStorageDirectory = useCallback(async () => {
    try {
      // 必须在本函数内直接调用 picker，才能保留用户手势。
      await pickStorageDirectory(savedDirectory);
      setNeedsDirectoryPermission(false);
      await migrateScoresToFileSystem().catch(() => undefined);
      await prepareRecordingDirectory().catch(() => undefined);
      await migrateRecordingsToFileSystem().catch(() => undefined);
      await reloadClips();
      setStoragePrompt(null);
      await beginRecording(storagePrompt?.recordingKey, storagePrompt?.input);
    } catch (storageError) {
      setStoragePrompt(null);
      if ((storageError as Error)?.name === 'AbortError') return;
      setError('选择存储位置失败，请重试');
    }
  }, [beginRecording, reloadClips, savedDirectory, storagePrompt]);

  const dismissStoragePrompt = useCallback(() => setStoragePrompt(null), []);

  const toggleRecording = useCallback((recordingKey?: KeyName, input?: RecordingInput) => {
    if (phaseRef.current === 'idle') {
      void beginRecording(recordingKey, input);
      return;
    }
    const captured = phaseRef.current === 'recording' || phaseRef.current === 'paused';
    if (captured) {
      // 先停播放再解除静音，避免收尾瞬间漏出声音。
      useStore.getState().stop();
      finishRecording(false);
    } else {
      // 仍在等待麦克风或播放启动，直接放弃本次录音。
      finishRecording(true);
      useStore.getState().stop();
    }
  }, [beginRecording, finishRecording]);

  const deleteClip = useCallback((id: string, deleteScore = false) => {
    const target = clipsRef.current.find(clip => clip.id === id);
    if (!target) return;
    const pendingSave = pendingSavesRef.current.get(id);
    void (pendingSave ? pendingSave.catch(() => undefined) : Promise.resolve())
      .then(() => deleteRecordingClip(target.storageScoreId, id))
      .then(() => {
        if (deleteScore) clearPracticeScoreForRecording(target.scoreId, target.createdAt, id);
        replaceClips(clipsRef.current.filter(clip => clip.id !== id));
        if (activePitchClipIdRef.current === id) {
          setActiveClip(null);
          pitchOverlay.reset();
        }
      })
      .catch(error => setError(error instanceof Error ? error.message : '删除录音失败，请重试'));
  }, [pitchOverlay, replaceClips, setActiveClip]);

  const showClipPitch = useCallback((clip: RecordingClip, playing: boolean, currentTime: number) => {
    // 录音/准备录音时让实时轨迹独占谱面，试听事件不抢占。
    if (phaseRef.current !== 'idle') return;
    if (playing) {
      if (clip.pitchTrack.length === 0) {
        // 试听没有音高数据的录音时，不要让其他录音的线继续停在谱面上。
        if (activePitchClipIdRef.current !== null) {
          setActiveClip(null);
          pitchOverlay.reset();
        }
        return;
      }
      setActiveClip(clip.id);
      pitchOverlay.set({
        active: true,
        samples: clip.pitchTrack,
        revealTime: Math.max(0, currentTime),
        ...(clip.scoreKey ? { key: clip.scoreKey } : {}),
      });
      return;
    }
    // 暂停或播完只更新当前录音；切换选中后，旧音频的事件不应把线条切回去。
    if (activePitchClipIdRef.current !== clip.id || clip.pitchTrack.length === 0) return;
    pitchOverlay.set({
      active: true,
      samples: clip.pitchTrack,
      revealTime: null,
      ...(clip.scoreKey ? { key: clip.scoreKey } : {}),
    });
  }, [pitchOverlay, setActiveClip]);

  /** 不试听，只切换谱面上的音高叠加层；没有音高轨迹的旧录音无法显示。 */
  const selectClip = useCallback((clip: RecordingClip) => {
    if (phaseRef.current !== 'idle' || clip.pitchTrack.length === 0) return;
    setActiveClip(clip.id);
    pitchOverlay.set({
      active: true,
      samples: clip.pitchTrack,
      revealTime: null,
      ...(clip.scoreKey ? { key: clip.scoreKey } : {}),
    });
  }, [pitchOverlay, setActiveClip]);

  const dismissError = useCallback(() => setError(null), []);
  const dismissResult = useCallback(() => setLastResult(null), []);
  const dismissTooShort = useCallback(() => setTooShortCompleteness(null), []);

  // 切换曲谱时加载对应录音；离开页面时释放试听地址。
  useEffect(() => {
    replaceClips([]);
    pitchOverlay.reset();
    setActiveClip(null);
    if (!scoreId) return;
    let cancelled = false;
    void loadRecordingClips(scoreId).then(records => {
      if (cancelled) return;
      const loaded = records.map(record => ({
        id: record.id,
        scoreId: record.scoreId,
        storageScoreId: record.storageScoreId,
        url: URL.createObjectURL(record.blob),
        durationSec: record.durationSec,
        createdAt: record.createdAt,
        pitchTrack: record.pitchTrack,
        ...(record.scoreKey ? { scoreKey: record.scoreKey } : {}),
        ...(record.completeness !== undefined ? { completeness: record.completeness } : {}),
        ...(record.performanceCoverage !== undefined ? { performanceCoverage: record.performanceCoverage } : {}),
      }));
      replaceClips([...loaded, ...clipsRef.current.filter(clip => !loaded.some(item => item.id === clip.id))]);
    }).catch(() => undefined);
    return () => { cancelled = true; };
  }, [scoreId, pitchOverlay, replaceClips, setActiveClip]);

  // 已选目录但权限缺失时，给按钮上方一个重新授权入口。
  useEffect(() => { void checkDirectoryPermission(); }, [checkDirectoryPermission, scoreId]);

  // 底部常规播放一开始（含预备拍倒计时和音频准备）就退出录音选中：隐藏音高叠加层并取消高亮。
  useEffect(() => {
    if (phaseRef.current !== 'idle') return;
    if (status !== 'playing' && countdownValue === 0 && !isLoading) return;
    if (activePitchClipIdRef.current === null) return;
    setActiveClip(null);
    pitchOverlay.reset();
  }, [countdownValue, isLoading, status, pitchOverlay, setActiveClip]);

  // 播放状态驱动录音启停：playing 开始/继续，paused 暂停，idle 收尾。
  useEffect(() => {
    const session = sessionRef.current;
    const current = phaseRef.current;

    if (current === 'arming') {
      if (status !== 'playing' || !session) return;
      // 记录实播时序。停止时播放器会清空当前调度。
      const player = useStore.getState().player;
      session.timeline = player.getRecordingTimeline();
      player.setOutputMuted(true);
      try {
        session.recorder.start(RECORD_TIMESLICE_MS);
      } catch {
        setError('录音启动失败，请重试');
        finishRecording(true);
        useStore.getState().stop();
        return;
      }
      session.startedAt = performance.now();
      setPhase('recording');
      startTicker();
      startPitchSampling(session);
      return;
    }

    if (!session || session.stopping) return;
    if (status === 'playing' && current === 'paused') {
      if (typeof session.recorder.resume === 'function' && session.recorder.state === 'paused') {
        session.recorder.resume();
      }
      session.sampler?.resume();
      session.startedAt = performance.now();
      setPhase('recording');
      startTicker();
    } else if (status === 'paused' && current === 'recording') {
      if (typeof session.recorder.pause === 'function' && session.recorder.state === 'recording') {
        session.recorder.pause();
      }
      session.sampler?.pause();
      if (session.startedAt !== null) {
        session.accumulatedMs += performance.now() - session.startedAt;
        session.startedAt = null;
      }
      stopTicker();
      measureElapsed();
      setPhase('paused');
    } else if (status === 'idle') {
      finishRecording(false);
    }
  }, [status, finishRecording, measureElapsed, setPhase, startTicker, startPitchSampling, stopTicker]);

  // 预备拍结束时静音；刚开始录音时还不能静音，否则节拍器预备拍会没声音。
  useEffect(() => {
    if (phase !== 'arming') {
      warmupSeenRef.current = false;
      return;
    }
    if (isMetronomeActive) {
      warmupSeenRef.current = true;
      return;
    }
    if (!warmupSeenRef.current) return;
    warmupSeenRef.current = false;
    useStore.getState().player.setOutputMuted(true);
  }, [phase, isMetronomeActive]);

  // 播放没有成功启动（曲谱错误、用户取消倒计时等）时放弃本次录音。
  // 只在录音器已创建后启用，避免等待麦克风授权时被误判。
  useEffect(() => {
    if (phase !== 'arming' || !sessionRef.current) return;
    if (status !== 'idle' || isLoading || isMetronomeActive) return;
    const timer = window.setTimeout(() => {
      if (phaseRef.current !== 'arming') return;
      const store = useStore.getState();
      if (store.playbackStatus === 'idle' && !store.isLoading && !store.isMetronomeActive) {
        finishRecording(true);
      }
    }, PLAYBACK_IDLE_GRACE_MS);
    return () => window.clearTimeout(timer);
  }, [phase, status, isLoading, isMetronomeActive, finishRecording]);

  // 长时间等不到 playing（例如音色加载卡住）时兜底退出。
  useEffect(() => {
    if (phase !== 'arming') return;
    const timer = window.setTimeout(() => {
      if (phaseRef.current !== 'arming') return;
      setError('录音准备超时，请重试');
      finishRecording(true);
      useStore.getState().stop();
    }, ARMING_TIMEOUT_MS);
    return () => window.clearTimeout(timer);
  }, [phase, finishRecording]);

  // 离开页面时放弃未完成的录音并释放试听地址。
  useEffect(() => () => {
    requestRef.current++;
    finishRecording(true);
    pitchOverlay.reset();
    activePitchClipIdRef.current = null;
    for (const clip of clipsRef.current) URL.revokeObjectURL(clip.url);
    clipsRef.current = [];
  }, [finishRecording, pitchOverlay]);

  return {
    phase,
    clips,
    activeClipId,
    elapsedSec,
    lastResult,
    tooShortCompleteness,
    error,
    storagePromptOpen: storagePrompt !== null,
    needsDirectoryPermission,
    pitchOverlay,
    toggleRecording,
    selectStorageDirectory,
    authorizeDirectory,
    dismissStoragePrompt,
    showClipPitch,
    selectClip,
    deleteClip,
    dismissError,
    dismissResult,
    dismissTooShort,
  };
}
