import type { KeyName, Score } from '@hh-jianpu/core';
import type { PitchSample } from '@hh-jianpu/score-view';
import { parse } from '@hh-jianpu/core';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { deleteRecordingClip, loadAllRecordingClips, loadRecordingClips } from '../../services/recordings';
import { scoreRecording, type RecordingScore } from '../../services/recordingScore';
import { ensureScoresReconciled, type MyScore } from '../../services/myScores';
import { resolveScoreAlias } from '../../services/scoreAliases';
import { withScoreKey } from '../../services/recordingKeyPrompt';
import { subscribePracticeRecordsChanged } from '../../services/practiceRecordsEvents';
import {
  clearPracticeScoreForRecording,
  loadPracticeSessions,
  type PracticeSessionsSnapshot,
} from '../../services/practiceSessions';
import { useStore } from '../../store/useStore';
import {
  buildPracticeTimelineGroups,
  summarizePracticeTimeline,
  type PracticeTimelineGroup,
  type PracticeTimelineItem,
  type PracticeTimelineSummary,
} from './practiceTimeline';

export interface PracticeHistoryRecordingEntry {
  readonly id: string;
  readonly scoreId: string;
  readonly storageScoreId: string;
  readonly url: string;
  readonly durationSec: number;
  readonly createdAt: number;
  readonly pitchTrack: readonly PitchSample[];
  readonly scoreKey?: KeyName;
  readonly completeness?: number;
  readonly performanceCoverage?: number;
}

export type PracticeHistoryTimelineItem = PracticeTimelineItem<PracticeHistoryRecordingEntry, RecordingScore>;
export type PracticeHistoryTimelineGroup = PracticeTimelineGroup<PracticeHistoryRecordingEntry, RecordingScore>;

export interface PracticeHistoryDeleteTarget {
  readonly entry: PracticeHistoryRecordingEntry;
  readonly label: string;
}

interface UsePracticeHistoryOptions {
  readonly active: boolean;
  /** undefined 表示读取全部曲谱；null 表示当前没有曲谱；字符串限定到该曲谱。 */
  readonly scoreId?: string | null;
  readonly myScores: readonly MyScore[];
}

interface UsePracticeHistoryResult {
  readonly entries: readonly PracticeHistoryRecordingEntry[];
  readonly practiceSnapshot: PracticeSessionsSnapshot;
  readonly loading: boolean;
  readonly error: string | null;
  readonly reload: () => Promise<void>;
  readonly groups: readonly PracticeHistoryTimelineGroup[];
  readonly scoreTitles: ReadonlyMap<string, string>;
  readonly ratings: ReadonlyMap<string, RecordingScore>;
  readonly timelineSummary: PracticeTimelineSummary;
  readonly playingId: string | null;
  readonly currentSec: number;
  readonly togglePlay: (entry: PracticeHistoryRecordingEntry) => void;
  readonly audioRef: React.RefObject<HTMLAudioElement>;
  readonly handleAudioPlay: () => void;
  readonly handleAudioTimeUpdate: (currentSec: number) => void;
  readonly handleAudioEnded: () => void;
  readonly pendingDelete: PracticeHistoryDeleteTarget | null;
  readonly deleteScoreChecked: boolean;
  readonly setDeleteScoreChecked: (checked: boolean) => void;
  readonly deletingId: string | null;
  readonly requestDelete: (entry: PracticeHistoryRecordingEntry, label: string) => void;
  readonly cancelDelete: () => void;
  readonly confirmDelete: () => Promise<void>;
}

const EMPTY_RATINGS = new Map<string, RecordingScore>();
const EMPTY_GROUPS: readonly PracticeHistoryTimelineGroup[] = [];
const EMPTY_PRACTICE_SNAPSHOT: PracticeSessionsSnapshot = { sessions: [], baselines: {}, deleted: {} };
const EMPTY_ENTRIES: readonly PracticeHistoryRecordingEntry[] = [];
const EMPTY_TIMELINE_SUMMARY: PracticeTimelineSummary = {
  totalCount: 0,
  playbackCount: 0,
  recordingCount: 0,
  missingRecordingCount: 0,
  durationSec: 0,
};

/** 录音重载后保留的短暂防抖窗口，避免一次录音收尾触发多次连续读取。 */
const RELOAD_DEBOUNCE_MS = 120;

/**
 * 读取练习会话与本地录音，并生成统一练习时间线和当前试听 / 删除状态。
 * 「我的练习」弹窗与播放页悬浮面板共用同一套数据加载、评分与删除逻辑。
 */
export function usePracticeHistory({
  active, scoreId, myScores,
}: UsePracticeHistoryOptions): UsePracticeHistoryResult {
  const [entries, setEntries] = useState<readonly PracticeHistoryRecordingEntry[]>([]);
  const [practiceSnapshot, setPracticeSnapshot] = useState<PracticeSessionsSnapshot>(EMPTY_PRACTICE_SNAPSHOT);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [playingId, setPlayingId] = useState<string | null>(null);
  const [currentSec, setCurrentSec] = useState(0);
  const [pendingDelete, setPendingDelete] = useState<PracticeHistoryDeleteTarget | null>(null);
  const [deleteScoreChecked, setDeleteScoreChecked] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const audioRef = useRef<HTMLAudioElement>(null);
  const urlsRef = useRef<string[]>([]);
  const loadRequestRef = useRef(0);
  const requestedPlayIdRef = useRef<string | null>(null);

  const scoreTitles = useMemo(() => {
    const map = new Map<string, string>();
    for (const score of myScores) map.set(resolveScoreAlias(score.id), score.title);
    return map;
  }, [myScores]);

  // 评分依赖曲谱内容与录音音高轨迹。曲谱已删除、旧录音没有音高轨迹或双声部时不评分。
  const ratings = useMemo(() => {
    if (entries.length === 0) return EMPTY_RATINGS;
    const result = new Map<string, RecordingScore>();
    const scoresById = new Map(myScores.map(score => [score.id, score]));
    const parsedScores = new Map<string, Score | null>();
    for (const entry of entries) {
      if (entry.pitchTrack.length === 0) continue;
      const scoreRecord = scoresById.get(entry.scoreId);
      if (!scoreRecord) continue;
      let parsed: Score | null;
      if (parsedScores.has(entry.scoreId)) {
        parsed = parsedScores.get(entry.scoreId) ?? null;
      } else {
        parsed = parse(scoreRecord.source).score;
        parsedScores.set(entry.scoreId, parsed);
      }
      const rating = scoreRecording(
        parsed ? withScoreKey(parsed, entry.scoreKey) : null,
        entry.pitchTrack,
        entry.completeness,
        entry.performanceCoverage,
      );
      if (rating) result.set(entry.id, rating);
    }
    return result;
  }, [entries, myScores]);

  const allGroups = useMemo(
    () => buildPracticeTimelineGroups(practiceSnapshot.sessions, entries, ratings, scoreTitles),
    [practiceSnapshot.sessions, entries, ratings, scoreTitles],
  );

  const groups = useMemo(() => {
    if (scoreId === undefined) return allGroups;
    if (scoreId === null) return EMPTY_GROUPS;
    const canonical = resolveScoreAlias(scoreId);
    return allGroups.filter(group => group.scoreId === canonical);
  }, [allGroups, scoreId]);

  const timelineSummary = useMemo(
    () => (groups.length === 0
      ? EMPTY_TIMELINE_SUMMARY
      : summarizePracticeTimeline(groups.flatMap(group => group.items))),
    [groups],
  );

  const revokeUrls = useCallback(() => {
    for (const url of urlsRef.current) URL.revokeObjectURL(url);
    urlsRef.current = [];
  }, []);

  const stopPlayback = useCallback(() => {
    requestedPlayIdRef.current = null;
    audioRef.current?.pause();
    setPlayingId(null);
    setCurrentSec(0);
  }, []);

  const loadEntries = useCallback(async (quiet = false) => {
    const request = ++loadRequestRef.current;
    if (scoreId === null) {
      stopPlayback();
      revokeUrls();
      setEntries(EMPTY_ENTRIES);
      setPracticeSnapshot(EMPTY_PRACTICE_SNAPSHOT);
      setError(null);
      setLoading(false);
      return;
    }
    if (!quiet) setLoading(true);
    setError(null);
    try {
      // 先把另一环境的合并、删除与别名补齐，再按 canonical ID 分组。
      await ensureScoresReconciled().catch(() => undefined);
      useStore.getState().refreshMyScores();
      if (request !== loadRequestRef.current) return;
      setPracticeSnapshot(loadPracticeSessions());
      const records = scoreId === undefined
        ? await loadAllRecordingClips()
        : await loadRecordingClips(scoreId);
      if (request !== loadRequestRef.current) return;
      stopPlayback();
      revokeUrls();
      const next = records.map(record => ({
        id: record.id,
        scoreId: resolveScoreAlias(record.scoreId),
        storageScoreId: record.storageScoreId,
        url: URL.createObjectURL(record.blob),
        durationSec: record.durationSec,
        createdAt: record.createdAt,
        pitchTrack: record.pitchTrack,
        ...(record.scoreKey ? { scoreKey: record.scoreKey } : {}),
        ...(record.completeness !== undefined ? { completeness: record.completeness } : {}),
        ...(record.performanceCoverage !== undefined ? { performanceCoverage: record.performanceCoverage } : {}),
      }));
      urlsRef.current = next.map(entry => entry.url);
      setEntries(next);
    } catch {
      if (request === loadRequestRef.current) setError('读取录音失败，请稍后重试');
    } finally {
      if (request === loadRequestRef.current && !quiet) setLoading(false);
    }
  }, [revokeUrls, scoreId, stopPlayback]);

  // 离开页面时释放音频地址，避免内存泄漏。
  useEffect(() => () => {
    audioRef.current?.pause();
    loadRequestRef.current += 1;
    revokeUrls();
  }, [revokeUrls]);

  useEffect(() => {
    if (!active) {
      loadRequestRef.current += 1;
      stopPlayback();
      setPendingDelete(null);
      setDeleteScoreChecked(false);
      revokeUrls();
      setEntries(EMPTY_ENTRIES);
      setPracticeSnapshot(EMPTY_PRACTICE_SNAPSHOT);
      setLoading(false);
      setError(null);
      return;
    }
    if (scoreId !== undefined) {
      stopPlayback();
      setPendingDelete(null);
      setDeleteScoreChecked(false);
    }
    void loadEntries();
    let reloadTimer: number | null = null;
    const unsubscribe = subscribePracticeRecordsChanged(() => {
      if (reloadTimer !== null) window.clearTimeout(reloadTimer);
      reloadTimer = window.setTimeout(() => {
        reloadTimer = null;
        void loadEntries(true);
      }, RELOAD_DEBOUNCE_MS);
    });
    return () => {
      unsubscribe();
      if (reloadTimer !== null) window.clearTimeout(reloadTimer);
    };
  }, [active, scoreId, loadEntries, revokeUrls, stopPlayback]);

  const handleTogglePlay = useCallback((entry: PracticeHistoryRecordingEntry) => {
    const audio = audioRef.current;
    if (!audio) return;
    if (playingId === entry.id && !audio.paused) {
      requestedPlayIdRef.current = null;
      audio.pause();
      setPlayingId(null);
      setCurrentSec(0);
      return;
    }
    requestedPlayIdRef.current = entry.id;
    setCurrentSec(0);
    setPlayingId(entry.id);
    audio.src = entry.url;
    audio.currentTime = 0;
    void audio.play().catch(() => {
      requestedPlayIdRef.current = null;
      setPlayingId(null);
      setError('这条录音暂时无法播放，请稍后重试');
    });
  }, [playingId]);

  const handleAudioPlay = useCallback(() => {
    setPlayingId(requestedPlayIdRef.current);
  }, []);

  const handleAudioTimeUpdate = useCallback((nextCurrentSec: number) => {
    setCurrentSec(nextCurrentSec);
  }, []);

  const handleAudioEnded = useCallback(() => {
    requestedPlayIdRef.current = null;
    setPlayingId(null);
    setCurrentSec(0);
  }, []);

  const requestDelete = useCallback((entry: PracticeHistoryRecordingEntry, label: string) => {
    setDeleteScoreChecked(false);
    setError(null);
    setPendingDelete({ entry, label });
  }, []);

  const cancelDelete = useCallback(() => {
    if (!deletingId) setPendingDelete(null);
  }, [deletingId]);

  const confirmDelete = useCallback(async () => {
    if (deletingId || !pendingDelete) return;
    const { entry } = pendingDelete;
    const deleteScore = deleteScoreChecked;
    setDeletingId(entry.id);
    setError(null);
    try {
      await deleteRecordingClip(entry.storageScoreId, entry.id);
      if (deleteScore) clearPracticeScoreForRecording(entry.scoreId, entry.createdAt, entry.id);
      setPracticeSnapshot(loadPracticeSessions());
      if (playingId === entry.id) stopPlayback();
      URL.revokeObjectURL(entry.url);
      urlsRef.current = urlsRef.current.filter(url => url !== entry.url);
      setEntries(previous => previous.filter(item => item.id !== entry.id));
      setPendingDelete(null);
      setDeleteScoreChecked(false);
    } catch (deleteError) {
      setError(deleteError instanceof Error ? deleteError.message : '删除失败，请稍后重试');
    } finally {
      setDeletingId(null);
    }
  }, [deleteScoreChecked, deletingId, pendingDelete, playingId, stopPlayback]);

  const reload = useCallback(() => loadEntries(), [loadEntries]);

  return {
    entries,
    practiceSnapshot,
    loading,
    error,
    reload,
    groups,
    scoreTitles,
    ratings,
    timelineSummary,
    playingId,
    currentSec,
    togglePlay: handleTogglePlay,
    audioRef,
    handleAudioPlay,
    handleAudioTimeUpdate,
    handleAudioEnded,
    pendingDelete,
    deleteScoreChecked,
    setDeleteScoreChecked,
    deletingId,
    requestDelete,
    cancelDelete,
    confirmDelete,
  };
}
