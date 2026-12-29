import { EnhancementSwitch } from '../Player/EnhancementSwitch';
import { audioName, enhancedBlob, useEnhancement } from '../Player/RecordingOutput';
import { Button } from '../ui/shadcn';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { parse, type KeyName, type Score } from '@hh-jianpu/core';
import type { PitchSample } from '@hh-jianpu/score-view';
import Modal from '../ui/Modal';
import Tooltip from '../ui/Tooltip';
import { formatRecordingDuration, formatRecordingTime } from '../../services/recording';
import { deleteRecordingClip, loadAllRecordingClips } from '../../services/recordings';
import { scoreRecording, totalGrade, type RecordingGrade, type RecordingScore } from '../../services/recordingScore';
import { recordingScoreSummary } from '../../services/recordingScoreConfig';
import { RECORDING_DELETE_COPY } from '../../services/recordingDeleteConfig';
import { clearPracticeScoreForRecording, getDerivedPractice, loadPracticeSessions, type PracticeSession } from '../../services/practiceSessions';
import { withScoreKey } from '../../services/recordingKeyPrompt';
import { ensureScoresReconciled } from '../../services/myScores';
import { resolveScoreAlias } from '../../services/scoreAliases';
import { myScorePath } from '../../services/scoreRoutes';
import { PRACTICE_HISTORY_COPY, PRACTICE_HISTORY_TEXT } from '../../practiceHistoryConfig';
import { useStore } from '../../store/useStore';
import { RECORDING_GRADE_DOT_CLASS } from './recordingGradeStyle';
import PracticeScoreChart from './PracticeScoreChart';
import {
  buildPracticeTimelineGroups,
  formatPracticeTotalDuration,
  summarizePracticeTimeline,
} from './practiceTimeline';
import {
  buildScoreChartPoints,
  summarizeRecordingRatings,
} from './recordingPresentation';

interface MyRecordingsModalProps {
  readonly open: boolean;
  readonly onClose: () => void;
}

interface RecordingEntry {
  readonly id: string;
  readonly scoreId: string;
  readonly storageScoreId: string;
  readonly blob: Blob;
  readonly url: string;
  readonly durationSec: number;
  readonly createdAt: number;
  readonly pitchTrack: readonly PitchSample[];
  readonly scoreKey?: KeyName;
  readonly completeness?: number;
  readonly performanceCoverage?: number;
}

/** 每个曲谱默认只展示最新的几条练习记录，其余点「查看更多」展开。 */
const VISIBLE_PRACTICE_ITEMS_PER_SCORE = 3;

const PlayIcon: React.FC = () => (
  <svg aria-hidden="true" className="ml-0.5 h-4 w-4" viewBox="0 0 24 24" fill="currentColor">
    <polygon points="8,5 20,12 8,19" />
  </svg>
);

const HeadphonesIcon: React.FC = () => (
  <svg aria-hidden="true" className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
    <path d="M4 14v-2a8 8 0 0 1 16 0v2" />
    <rect x="3" y="14" width="4" height="6" rx="1.5" />
    <rect x="17" y="14" width="4" height="6" rx="1.5" />
  </svg>
);

const PauseIcon: React.FC = () => (
  <svg aria-hidden="true" className="h-4 w-4" viewBox="0 0 24 24" fill="currentColor">
    <rect x="6" y="5" width="4" height="14" rx="1" />
    <rect x="14" y="5" width="4" height="14" rx="1" />
  </svg>
);

const TrashIcon: React.FC = () => (
  <svg aria-hidden="true" className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
    <path d="M4 7h16" />
    <path d="M9 7V5.5A1.5 1.5 0 0 1 10.5 4h3A1.5 1.5 0 0 1 15 5.5V7" />
    <path d="M6.5 7l.7 12a2 2 0 0 0 2 1.9h5.6a2 2 0 0 0 2-1.9l.7-12" />
    <path d="M10 11v6M14 11v6" />
  </svg>
);

const ScoreIcon: React.FC = () => (
  <svg aria-hidden="true" className="h-3.5 w-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
    <path d="M9 18V5l10-2v13" />
    <circle cx="6" cy="18" r="3" />
    <circle cx="16" cy="16" r="3" />
  </svg>
);

const ArrowIcon: React.FC = () => (
  <svg aria-hidden="true" className="h-3 w-3" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <path d="M5 12h13M13 6l6 6-6 6" />
  </svg>
);

const ChevronIcon: React.FC<{ readonly rotated: boolean }> = ({ rotated }) => (
  <svg
    aria-hidden="true"
    className={`h-3 w-3 transition-transform ${rotated ? 'rotate-180' : ''}`}
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
  >
    <path d="M6 9l6 6 6-6" />
  </svg>
);

interface StatCardProps {
  readonly label: string;
  readonly value: string;
  readonly unit?: string;
  readonly grade?: RecordingGrade | null;
}

const StatCard: React.FC<StatCardProps> = ({ label, value, unit, grade }) => (
  <div className="rounded-xl border border-divider bg-paper px-3 py-2">
    <p className="text-[10px] leading-4 text-secondary">{label}</p>
    <p className="mt-0.5 flex items-center gap-1.5 text-base font-semibold leading-6 tabular-nums text-ink">
      {grade && (
        <span aria-hidden="true" className={`h-1.5 w-1.5 shrink-0 rounded-full ${RECORDING_GRADE_DOT_CLASS[grade]}`} />
      )}
      <span>{value}</span>
      {unit && <span className="text-[10px] font-normal text-secondary">{unit}</span>}
    </p>
  </div>
);

/**
 * 「我的练习」弹窗：左侧按曲谱选择，右侧展示当前曲谱的统计概览、评分趋势图和统一练习记录时间线，
 * 同时包含播放跟练模式与录音的练习，支持试听录音、删除录音和跳回曲谱继续练习。
 */
const MyRecordingsModal: React.FC<MyRecordingsModalProps> = ({ open, onClose }) => {
  const navigate = useNavigate();
  const myScores = useStore(state => state.myScores);

  const [entries, setEntries] = useState<RecordingEntry[]>([]);
  const [sessions, setSessions] = useState<readonly PracticeSession[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [playingId, setPlayingId] = useState<string | null>(null);
  const [currentSec, setCurrentSec] = useState(0);
  const [pendingDelete, setPendingDelete] = useState<{ entry: RecordingEntry; label: string } | null>(null);
  const [deleteScoreChecked, setDeleteScoreChecked] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [expandedScoreIds, setExpandedScoreIds] = useState<ReadonlySet<string>>(() => new Set());
  const [selectedScoreId, setSelectedScoreId] = useState<string | null>(null);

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
      const rating = scoreRecording(parsed ? withScoreKey(parsed, entry.scoreKey) : null, entry.pitchTrack, entry.completeness, entry.performanceCoverage);
      if (rating) result.set(entry.id, rating);
    }
    return result;
  }, [entries, myScores]);

  // 练习会话与本地录音合成统一时间线；录音序号只统计本地可试听录音。
  const groups = useMemo(
    () => buildPracticeTimelineGroups(sessions, entries, ratings, scoreTitles),
    [sessions, entries, ratings, scoreTitles],
  );

  const allItems = useMemo(
    () => groups.flatMap(group => group.items),
    [groups],
  );

  const timelineSummary = useMemo(
    () => summarizePracticeTimeline(allItems),
    [allItems],
  );

  const activeGroup = useMemo(
    () => groups.find(group => group.scoreId === selectedScoreId) ?? groups[0] ?? null,
    [groups, selectedScoreId],
  );

  // 首次载入、切换曲谱或删除某曲谱最后一条录音后，保证选中项始终有效。
  useEffect(() => {
    if (!open) return;
    if (groups.length === 0) {
      if (selectedScoreId !== null) setSelectedScoreId(null);
      return;
    }
    if (selectedScoreId && groups.some(group => group.scoreId === selectedScoreId)) return;
    setSelectedScoreId(groups[0].scoreId);
  }, [open, groups, selectedScoreId]);

  const activeScoreExists = activeGroup ? scoreTitles.has(activeGroup.scoreId) : false;

  const activeSummary = useMemo(
    () => summarizePracticeTimeline(activeGroup?.items ?? []),
    [activeGroup],
  );

  const practice = useMemo(() => {
    if (!activeGroup || !myScores.some(score => resolveScoreAlias(score.id) === activeGroup.scoreId)) {
      return { practiceCount: 0, lastPracticedAt: 0 };
    }
    return getDerivedPractice(activeGroup.scoreId);
    // 刷新 myScores 后重新读取会话统计。
  }, [activeGroup, myScores]);

  const ratingSummary = useMemo(
    () => summarizeRecordingRatings(activeGroup?.items.map(item =>
      item.kind === 'recording' ? item.rating?.total ?? null : null,
    ) ?? []),
    [activeGroup],
  );

  const chartPoints = useMemo(
    () => buildScoreChartPoints(activeGroup?.items.flatMap(item =>
      item.kind === 'recording'
        ? [{
          id: item.recording.id,
          orderNo: item.orderNo,
          createdAt: item.recording.createdAt,
          total: item.rating?.total ?? null,
          grade: item.rating?.grade ?? null,
        }]
        : [],
    ) ?? []),
    [activeGroup],
  );

  const toggleGroup = useCallback((scoreId: string) => {
    setExpandedScoreIds(previous => {
      const next = new Set(previous);
      if (next.has(scoreId)) next.delete(scoreId);
      else next.add(scoreId);
      return next;
    });
  }, []);

  const revokeUrls = useCallback(() => {
    for (const url of urlsRef.current) URL.revokeObjectURL(url);
    urlsRef.current = [];
  }, []);

  const loadEntries = useCallback(async () => {
    const request = ++loadRequestRef.current;
    setLoading(true);
    setError(null);
    try {
      // 先把另一环境的合并、删除与别名补齐，再按 canonical ID 分组。
      await ensureScoresReconciled().catch(() => undefined);
      useStore.getState().refreshMyScores();
      if (request !== loadRequestRef.current) return;
      setSessions(loadPracticeSessions().sessions);
      const records = await loadAllRecordingClips();
      if (request !== loadRequestRef.current) return;
      revokeUrls();
      const next = records.map(record => ({
        id: record.id,
        scoreId: record.scoreId,
        storageScoreId: record.storageScoreId,
        blob: record.blob,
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
      if (request === loadRequestRef.current) setLoading(false);
    }
  }, [revokeUrls]);

  // 离开页面时释放音频地址，避免内存泄漏。
  useEffect(() => () => {
    audioRef.current?.pause();
    loadRequestRef.current += 1;
    revokeUrls();
  }, [revokeUrls]);

  // 打开弹窗时读取全部录音；浏览器副本优先，已授权目录作为补充。
  useEffect(() => {
    if (!open) {
      loadRequestRef.current += 1;
      audioRef.current?.pause();
      setPlayingId(null);
      setCurrentSec(0);
      setPendingDelete(null);
      setDeleteScoreChecked(false);
      setExpandedScoreIds(new Set());
      setSelectedScoreId(null);
      revokeUrls();
      setEntries([]);
      setSessions([]);
      return;
    }
    void loadEntries();
  }, [open, loadEntries, revokeUrls]);

  const enabled = useEnhancement(state => state.enabled);
  const request = useRef({ token: 0 });
  const [pending, setPending] = useState<string | null>(null);
  const enhancedUrl = useRef<string | null>(null);
  useEffect(() => {
    setPending(null);
    setPlayingId(null);
    setCurrentSec(0);
    const audio = audioRef.current;
    const pendingRequest = request.current;
    return () => {
      pendingRequest.token++;
      requestedPlayIdRef.current = null;
      audio?.pause();
      if (enhancedUrl.current) URL.revokeObjectURL(enhancedUrl.current);
      enhancedUrl.current = null;
    };
  }, [enabled, open]);

  const handleTogglePlay = async (entry: RecordingEntry, download = false) => {
    const audio = audioRef.current;
    if (!audio) return;
    const token = ++request.current.token;
    setPending(null);
    let url = entry.url;
    if (enabled && (download || playingId !== entry.id || audio.paused)) {
      setPending(entry.id);
      try {
        const blob = await enhancedBlob(entry.blob);
        if (token !== request.current.token) return;
        url = URL.createObjectURL(blob);
      } catch {
        if (token !== request.current.token) return;
        setError('美化失败，请关闭美化录音后使用原声');
        return;
      } finally {
        if (token === request.current.token) setPending(null);
      }
    }
    if (download) {
      const link = document.createElement('a');
      link.href = url;
      link.download = audioName(entry, enabled);
      link.click();
      if (enabled) window.setTimeout(() => URL.revokeObjectURL(url), 30000);
      return;
    }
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
    if (enhancedUrl.current) URL.revokeObjectURL(enhancedUrl.current);
    enhancedUrl.current = enabled ? url : null;
    audio.src = url;
    audio.currentTime = 0;
    void audio.play().catch(() => {
      if (request.current.token !== token) return;
      requestedPlayIdRef.current = null;
      setPlayingId(null);
      setError('这条录音暂时无法播放，请稍后重试');
    });
  };

  const handleDelete = async (entry: RecordingEntry) => {
    if (deletingId || pendingDelete?.entry !== entry) return;
    request.current.token++;
    setPending(null);
    const deleteScore = deleteScoreChecked;
    setDeletingId(entry.id);
    setError(null);
    try {
      await deleteRecordingClip(entry.storageScoreId, entry.id);
      if (deleteScore) clearPracticeScoreForRecording(entry.scoreId, entry.createdAt, entry.id);
      setSessions(loadPracticeSessions().sessions);
      if (playingId === entry.id) {
        requestedPlayIdRef.current = null;
        audioRef.current?.pause();
        setPlayingId(null);
        setCurrentSec(0);
      }
      URL.revokeObjectURL(entry.url);
      urlsRef.current = urlsRef.current.filter(url => url !== entry.url);
      setEntries(previous => previous.filter(item => item.id !== entry.id));
      setPendingDelete(null);
      setDeleteScoreChecked(false);
    } catch (error) {
      setError(error instanceof Error ? error.message : '删除失败，请稍后重试');
    } finally {
      setDeletingId(null);
    }
  };

  const handleOpenScore = (scoreId: string) => {
    onClose();
    navigate(myScorePath(scoreId));
  };

  return (
    <Modal open={open} onClose={onClose} labelledBy="my-practice-title" className="max-w-5xl !max-h-[min(88dvh,56rem)]">
      {/* 标题栏 */}
      <div className="flex shrink-0 items-start justify-between gap-4 border-b border-barline bg-paper px-5 py-4 sm:px-6">
        <div className="flex min-w-0 items-start gap-3">
          <span className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-paper text-highlight shadow-sm ring-1 ring-link">
            <svg aria-hidden="true" className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
              <rect x="9" y="3" width="6" height="11" rx="3" />
              <path d="M5 11a7 7 0 0 0 14 0" />
              <path d="M12 18v3" />
            </svg>
          </span>
          <div className="min-w-0">
            <h2 id="my-practice-title" className="truncate text-lg font-semibold tracking-tight text-ink">{PRACTICE_HISTORY_COPY.title}</h2>
            <p className="mt-1 text-xs leading-5 text-secondary">
              {timelineSummary.totalCount > 0 ? (
                <>
                  <span className="font-medium text-secondary">
                    {PRACTICE_HISTORY_TEXT.subtitleWithItems(groups.length, timelineSummary.totalCount, timelineSummary.recordingCount)}
                  </span>
                  <span aria-hidden="true" className="mx-1.5 text-secondary">·</span>
                  <span>{PRACTICE_HISTORY_COPY.keepCountNote}</span>
                </>
              ) : PRACTICE_HISTORY_COPY.subtitleEmpty}
            </p>
          </div>
        </div>
        <div className="flex shrink-0 flex-wrap items-center justify-end gap-2">
          <Button variant="unstyled" size={null}
            type="button"
            onClick={onClose}
            aria-label="关闭我的练习"
            className="grid h-8 w-8 shrink-0 place-items-center rounded-full text-secondary transition-colors hover:bg-paper hover:text-ink focus-visible:outline focus-visible:outline-2 focus-visible:outline-focus"
          >
            <svg aria-hidden="true" className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
              <path d="M6 6l12 12M18 6L6 18" />
            </svg>
          </Button>
        </div>
      </div>

      <div className="flex items-center gap-3 px-4 py-1"><EnhancementSwitch />{pending && <span role="status" className="text-xs text-secondary">美化中…</span>}</div>
      {loading ? (
        <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto p-4 md:flex-row" aria-label={PRACTICE_HISTORY_COPY.loadingLabel} role="status">
          <div className="hidden w-44 shrink-0 space-y-1.5 md:block">
            {[0, 1, 2, 3].map(index => (
              <div key={index} className="h-9 animate-pulse rounded-xl bg-canvas" />
            ))}
          </div>
          <div className="min-w-0 flex-1 space-y-2.5">
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              {[0, 1, 2, 3].map(index => (
                <div key={index} className="h-14 animate-pulse rounded-xl bg-canvas" />
              ))}
            </div>
            <div className="h-40 animate-pulse rounded-xl bg-canvas" />
            <div className="overflow-hidden rounded-xl border border-barline/60 bg-paper">
              {[0, 1, 2].map(index => (
                <div key={index} className="flex items-center gap-3 px-3 py-2.5 sm:px-4">
                  <div className="h-9 w-9 shrink-0 animate-pulse rounded-full bg-canvas" />
                  <div className="min-w-0 flex-1 space-y-2">
                    <div className="h-3 w-1/2 animate-pulse rounded-full bg-canvas" />
                    <div className="h-2 w-2/3 animate-pulse rounded-full bg-canvas" />
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      ) : error && groups.length === 0 ? (
        <div className="flex min-h-0 flex-1 flex-col items-center justify-center gap-3 px-6 py-16 text-center">
          <span className="grid h-14 w-14 place-items-center rounded-full bg-error-soft text-error">
            <svg aria-hidden="true" className="h-6 w-6" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
              <circle cx="12" cy="12" r="9" />
              <path d="M12 8v5M12 16h.01" />
            </svg>
          </span>
          <p className="text-sm font-medium text-ink">练习记录没有加载出来</p>
          <p className="max-w-xs text-xs leading-5 text-secondary">{error}</p>
          <Button variant="unstyled" size={null}
            type="button"
            onClick={() => void loadEntries()}
            className="mt-1 rounded-full border border-barline bg-paper px-3 py-1.5 text-xs font-medium text-secondary transition-colors hover:border-select-border hover:text-link"
          >
            重试
          </Button>
        </div>
      ) : groups.length === 0 ? (
        <div className="flex min-h-0 flex-1 flex-col items-center justify-center gap-3 px-6 py-16 text-center">
          <span className="relative grid h-16 w-16 place-items-center rounded-full bg-selection text-highlight">
            <span className="absolute inset-0 rounded-full border border-divider" />
            <svg aria-hidden="true" className="h-7 w-7" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round">
              <rect x="9" y="3" width="6" height="11" rx="3" />
              <path d="M5 11a7 7 0 0 0 14 0" />
              <path d="M12 18v3" />
            </svg>
          </span>
          <p className="text-sm font-medium text-ink">{PRACTICE_HISTORY_COPY.emptyTitle}</p>
          <p className="max-w-xs text-xs leading-5 text-secondary">
            {PRACTICE_HISTORY_COPY.emptyDetail}
          </p>
        </div>
      ) : activeGroup ? (
        <div className="flex min-h-0 flex-1 flex-col md:flex-row">
          {/* 左侧：曲谱名列表（移动端为顶部横向标签条） */}
          <aside
            aria-label="曲谱"
            className="shrink-0 border-b border-divider bg-canvas/50 md:w-56 md:overflow-y-auto md:border-b-0 md:border-r"
          >
            <div className="flex gap-1 overflow-x-auto px-2 py-2 md:flex-col md:gap-1 md:overflow-x-visible md:px-2 md:py-3">
              {groups.map(group => {
                const scoreLabel = group.scoreTitle ? `《${group.scoreTitle}》` : '已删除的曲谱';
                const isActive = activeGroup.scoreId === group.scoreId;
                return (
                  <Button variant="unstyled" size={null}
                    key={group.scoreId}
                    type="button"
                    onClick={() => setSelectedScoreId(group.scoreId)}
                    aria-pressed={isActive}
                    className={`flex w-auto shrink-0 items-center gap-2 rounded-xl px-2.5 py-2 text-left transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-focus md:w-full ${
                      isActive
                        ? 'bg-selection text-link'
                        : 'text-ink hover:bg-paper'
                    }`}
                  >
                    <span
                      className={`grid h-6 w-6 shrink-0 place-items-center rounded-full bg-paper ring-1 ${
                        isActive ? 'text-highlight ring-link' : 'text-secondary ring-divider'
                      }`}
                    >
                      <ScoreIcon />
                    </span>
                    <span className="min-w-0 max-w-36 flex-1 md:max-w-none">
                      <Tooltip content={group.scoreTitle ?? ''} placement="right" disabled={!group.scoreTitle}>
                        <span className="block truncate text-xs font-medium">{scoreLabel}</span>
                      </Tooltip>
                    </span>
                    <span
                      className={`shrink-0 rounded-full bg-paper px-1.5 py-0.5 text-[10px] leading-none tabular-nums ${
                        isActive ? 'text-link' : 'text-secondary'
                      }`}
                    >
                      {group.items.length}
                    </span>
                  </Button>
                );
              })}
            </div>
          </aside>

          {/* 右侧：选中曲谱的统计图表与录音 */}
          <div key={activeGroup.scoreId} className="hh-panel-enter min-h-0 min-w-0 flex-1 overflow-y-auto overscroll-contain px-3 py-3 sm:px-4 sm:py-4">
            <div className="mb-3 flex items-start justify-between gap-3">
              <div className="min-w-0">
                <Tooltip content={activeGroup.scoreTitle ?? ''} placement="top" disabled={!activeGroup.scoreTitle}>
                  <h3 className="truncate text-base font-semibold text-ink">
                    {activeGroup.scoreTitle ? `《${activeGroup.scoreTitle}》` : '已删除的曲谱'}
                  </h3>
                </Tooltip>
                <p className="mt-1 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[11px] leading-5 text-secondary">
                  {activeScoreExists ? (
                    <>
                      <span>
                        练习 {practice.practiceCount} 遍
                        {activeSummary.playbackCount > 0 && PRACTICE_HISTORY_TEXT.playbackCountSuffix(activeSummary.playbackCount)}
                      </span>
                      {activeSummary.durationSec > 0 && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span>{PRACTICE_HISTORY_TEXT.durationPrefix} {formatPracticeTotalDuration(activeSummary.durationSec)}</span>
                        </>
                      )}
                      {practice.lastPracticedAt > 0 && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span>最近练习 {formatRecordingTime(practice.lastPracticedAt)}</span>
                        </>
                      )}
                      <span aria-hidden="true">·</span>
                      <span>{activeSummary.recordingCount} 条录音</span>
                    </>
                  ) : (
                    <span>{PRACTICE_HISTORY_TEXT.deletedScoreSummary(activeSummary.totalCount, activeSummary.recordingCount)}</span>
                  )}
                </p>
              </div>
              {activeGroup.scoreTitle && (
                <Button variant="unstyled" size={null}
                  type="button"
                  onClick={() => handleOpenScore(activeGroup.scoreId)}
                  className="flex shrink-0 items-center gap-1 rounded-full px-2 py-1 text-[11px] font-medium text-secondary transition-colors hover:bg-selection hover:text-highlight focus-visible:outline focus-visible:outline-2 focus-visible:outline-focus"
                >
                  回到曲谱
                  <ArrowIcon />
                </Button>
              )}
            </div>

            {/* 统计概览 */}
            <div className="mb-2.5 grid grid-cols-2 gap-2 sm:grid-cols-4">
              <StatCard
                label="练习次数"
                value={activeScoreExists ? String(practice.practiceCount) : '—'}
                unit={activeScoreExists ? '遍' : undefined}
              />
              <StatCard
                label="最高分"
                value={ratingSummary.bestTotal !== null ? String(ratingSummary.bestTotal) : '—'}
                unit={ratingSummary.bestTotal !== null ? '分' : undefined}
                grade={ratingSummary.bestTotal !== null ? totalGrade(ratingSummary.bestTotal) : null}
              />
              <StatCard
                label="平均分"
                value={ratingSummary.averageTotal !== null ? String(ratingSummary.averageTotal) : '—'}
                unit={ratingSummary.averageTotal !== null ? '分' : undefined}
              />
              <StatCard
                label="最近评分"
                value={ratingSummary.latestTotal !== null ? String(ratingSummary.latestTotal) : '—'}
                unit={ratingSummary.latestTotal !== null ? '分' : undefined}
                grade={ratingSummary.latestTotal !== null ? totalGrade(ratingSummary.latestTotal) : null}
              />
            </div>

            <PracticeScoreChart points={chartPoints} />

            {/* 练习记录列表 */}
            <div className="mb-1.5 mt-3 flex items-baseline justify-between gap-2">
              <h4 className="text-xs font-semibold text-ink">{PRACTICE_HISTORY_COPY.listTitle}</h4>
              <span className="text-[10px] text-secondary">{PRACTICE_HISTORY_COPY.listHint}</span>
            </div>
            {(() => {
              const scoreLabel = activeGroup.scoreTitle ? `《${activeGroup.scoreTitle}》` : '已删除的曲谱';
              const expanded = expandedScoreIds.has(activeGroup.scoreId);
              const canCollapse = activeGroup.items.length > VISIBLE_PRACTICE_ITEMS_PER_SCORE;
              const visibleItems = expanded
                ? activeGroup.items
                : activeGroup.items.slice(0, VISIBLE_PRACTICE_ITEMS_PER_SCORE);
              const hiddenCount = activeGroup.items.length - VISIBLE_PRACTICE_ITEMS_PER_SCORE;
              const listId = `my-practice-list-${activeGroup.scoreId}`;

              return (
                <>
                  <ul id={listId} className="divide-y divide-divider overflow-hidden rounded-xl border border-divider bg-paper">
                    {visibleItems.map(item => {
                      if (item.kind === 'recording') {
                        const entry = item.recording;
                        const isPlaying = playingId === entry.id;
                        const orderLabel = PRACTICE_HISTORY_TEXT.recordingOrderLabel(item.orderNo);
                        const progress = isPlaying && entry.durationSec > 0
                          ? Math.min(1, currentSec / entry.durationSec)
                          : 0;

                        return (
                          <li
                            key={item.key}
                            className={`relative overflow-hidden px-2.5 py-1.5 transition-colors sm:px-3 ${
                              isPlaying ? 'bg-selection/60' : 'hover:bg-canvas/70'
                            }`}
                          >
                            {isPlaying && (
                              <span aria-hidden="true" className="absolute inset-x-0 bottom-0 h-0.5 bg-selection">
                                <span
                                  className="block h-full bg-beat-active transition-[width] duration-150"
                                  style={{ width: `${progress * 100}%` }}
                                />
                              </span>
                            )}

                            <div className="flex items-center gap-2">
                              <Button variant="unstyled" size={null} type="button" className="shrink-0 text-xs text-link"
                                disabled={pending === entry.id} aria-label={`下载录音${scoreLabel}${orderLabel}`}
                                onClick={() => void handleTogglePlay(entry, true)}>下载</Button>
                              <Tooltip content={isPlaying ? '暂停试听' : '试听录音'} placement="top">
                                <Button variant="unstyled" size={null}
                                  type="button"
                                  onClick={() => handleTogglePlay(entry)}
                                  aria-label={isPlaying ? `暂停试听${scoreLabel}${orderLabel}` : `试听${scoreLabel}${orderLabel}，时长 ${formatRecordingDuration(entry.durationSec)}`}
                                  className={`grid h-8 w-8 shrink-0 place-items-center rounded-full shadow-sm transition-colors ${
                                    isPlaying
                                      ? 'playback-button-active'
                                      : 'playback-button'
                                  }`}
                                >
                                  {isPlaying ? <PauseIcon /> : <PlayIcon />}
                                </Button>
                              </Tooltip>

                              <div className="flex min-w-0 flex-1 items-center gap-1.5 text-[11px] leading-4">
                                <span className="shrink-0 font-medium tabular-nums text-highlight">{orderLabel}</span>
                                <span aria-hidden="true" className="h-0.5 w-0.5 shrink-0 rounded-full bg-divider" />
                                <span className="min-w-0 truncate tabular-nums text-secondary">
                                  {formatRecordingTime(entry.createdAt)}
                                </span>
                                <span aria-hidden="true" className="h-0.5 w-0.5 shrink-0 rounded-full bg-divider" />
                                <span className="shrink-0 tabular-nums text-secondary">
                                  {formatRecordingDuration(entry.durationSec)}
                                </span>
                              </div>

                              {item.rating ? (
                                <Tooltip
                                  content={recordingScoreSummary(item.rating)}
                                  placement="top"
                                >
                                  <span className="flex shrink-0 items-center gap-1 text-[11px] leading-4">
                                    <span aria-hidden="true" className={`h-1.5 w-1.5 rounded-full ${RECORDING_GRADE_DOT_CLASS[item.rating.grade]}`} />
                                    <span className="font-medium tabular-nums text-secondary">{item.rating.total} 分</span>
                                    <span className="hidden text-secondary sm:inline">{item.rating.gradeLabel}</span>
                                  </span>
                                </Tooltip>
                              ) : (
                                <span className="shrink-0 text-[11px] leading-4 text-secondary">{PRACTICE_HISTORY_COPY.noScore}</span>
                              )}

                              <div className="flex shrink-0 items-center gap-0.5">
                                <Tooltip content="删除录音" placement="top">
                                  <Button variant="unstyled" size={null}
                                    type="button"
                                    onClick={() => {
                                      setDeleteScoreChecked(false);
                                      setError(null);
                                      setPendingDelete({ entry, label: scoreLabel + orderLabel });
                                    }}
                                    aria-label={`删除${scoreLabel}${orderLabel}`}
                                    className="grid h-7 w-7 place-items-center rounded-full text-secondary opacity-70 transition-colors hover:bg-error-soft hover:text-error hover:opacity-100 focus-visible:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-error"
                                  >
                                    <TrashIcon />
                                  </Button>
                                </Tooltip>
                              </div>
                            </div>
                          </li>
                        );
                      }

                      if (item.kind === 'playback') {
                        const durationLabel = item.durationSec !== undefined
                          ? formatRecordingDuration(item.durationSec)
                          : PRACTICE_HISTORY_COPY.durationUnknown;
                        return (
                          <li
                            key={item.key}
                            className="relative overflow-hidden px-2.5 py-1.5 transition-colors hover:bg-canvas/70 sm:px-3"
                          >
                            <div className="flex items-center gap-2">
                              <span aria-hidden="true" className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-canvas text-secondary">
                                <HeadphonesIcon />
                              </span>

                              <div className="flex min-w-0 flex-1 items-center gap-1.5 text-[11px] leading-4">
                                <span className="shrink-0 rounded-full bg-selection px-1.5 py-0.5 text-[10px] font-medium leading-none text-highlight">
                                  {PRACTICE_HISTORY_COPY.playbackTag}
                                </span>
                                <span aria-hidden="true" className="h-0.5 w-0.5 shrink-0 rounded-full bg-divider" />
                                <span className="min-w-0 truncate tabular-nums text-secondary">
                                  {formatRecordingTime(item.at)}
                                </span>
                                <span aria-hidden="true" className="h-0.5 w-0.5 shrink-0 rounded-full bg-divider" />
                                <span className="shrink-0 tabular-nums text-secondary">
                                  {durationLabel}
                                </span>
                              </div>

                              <span className="shrink-0 text-[11px] leading-4 text-secondary">{PRACTICE_HISTORY_COPY.playbackStatus}</span>
                            </div>
                          </li>
                        );
                      }

                      const durationLabel = item.durationSec !== undefined
                        ? formatRecordingDuration(item.durationSec)
                        : PRACTICE_HISTORY_COPY.durationUnknown;
                      return (
                        <li
                          key={item.key}
                          className="relative overflow-hidden px-2.5 py-1.5 transition-colors hover:bg-canvas/70 sm:px-3"
                        >
                          <div className="flex items-center gap-2">
                            <span aria-hidden="true" className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-canvas text-secondary">
                              <ScoreIcon />
                            </span>

                            <div className="flex min-w-0 flex-1 items-center gap-1.5 text-[11px] leading-4">
                              <span className="shrink-0 rounded-full bg-canvas px-1.5 py-0.5 text-[10px] font-medium leading-none text-secondary">
                                {PRACTICE_HISTORY_COPY.missingRecordingTag}
                              </span>
                              <span aria-hidden="true" className="h-0.5 w-0.5 shrink-0 rounded-full bg-divider" />
                              <span className="min-w-0 truncate tabular-nums text-secondary">
                                {formatRecordingTime(item.at)}
                              </span>
                              <span aria-hidden="true" className="h-0.5 w-0.5 shrink-0 rounded-full bg-divider" />
                              <span className="shrink-0 tabular-nums text-secondary">
                                {durationLabel}
                              </span>
                            </div>

                            <Tooltip content={PRACTICE_HISTORY_COPY.missingRecordingStatus} placement="top">
                              <span className="shrink-0 text-[11px] leading-4 text-secondary">
                                {item.total !== undefined && (
                                  <span className="font-medium tabular-nums text-secondary">{item.total} 分 · </span>
                                )}
                                {PRACTICE_HISTORY_COPY.missingRecordingStatus}
                              </span>
                            </Tooltip>
                          </div>
                        </li>
                      );
                    })}
                  </ul>

                  {canCollapse && (
                    <Button variant="unstyled" size={null}
                      type="button"
                      onClick={() => toggleGroup(activeGroup.scoreId)}
                      aria-expanded={expanded}
                      aria-controls={listId}
                      className="mt-1.5 flex w-full items-center justify-center gap-1 rounded-lg border border-divider bg-paper px-3 py-2 text-[11px] font-medium text-secondary transition-colors hover:bg-canvas hover:text-highlight focus-visible:outline focus-visible:outline-2 focus-visible:outline-focus"
                    >
                      {expanded ? '收起' : `查看更多（还有 ${hiddenCount} 条）`}
                      <ChevronIcon rotated={expanded} />
                    </Button>
                  )}
                </>
              );
            })()}

            {error && groups.length > 0 && (
              <p role="alert" className="mx-1 mt-2 rounded-lg bg-error-soft px-3 py-2 text-xs text-error">{error}</p>
            )}
          </div>
        </div>
      ) : null}

      {/* 底部说明 */}
      <div className="shrink-0 border-t border-barline/80 bg-canvas/80 px-5 py-3 sm:px-6">
        <p className="text-[11px] leading-5 text-secondary">
          {PRACTICE_HISTORY_COPY.footer}
        </p>
      </div>

      <audio
        ref={audioRef}
        preload="metadata"
        onPlay={() => setPlayingId(requestedPlayIdRef.current)}
        onTimeUpdate={event => setCurrentSec(event.currentTarget.currentTime)}
        onEnded={() => {
          requestedPlayIdRef.current = null;
          setPlayingId(null);
          setCurrentSec(0);
        }}
        className="hidden"
      />
      <Modal open={open && !!pendingDelete} onClose={() => { if (!deletingId) setPendingDelete(null); }}
        labelledBy="delete-recording-title" describedBy="delete-recording-desc" className="max-w-sm">
        {pendingDelete && <div className="overflow-y-auto p-5">
          <h3 id="delete-recording-title" className="text-lg font-semibold">{RECORDING_DELETE_COPY.prompt}</h3>
          <p className="mt-3 break-words text-sm font-medium">{pendingDelete.label}</p>
          <p className="mt-1 text-xs text-secondary">
            {formatRecordingTime(pendingDelete.entry.createdAt)} · {formatRecordingDuration(pendingDelete.entry.durationSec)}
          </p>
          <p id="delete-recording-desc" className="mt-4 text-sm text-secondary">录音删除后无法恢复，练习次数会保留。</p>
          <label className="mt-3 flex items-center gap-2 text-sm">
            <input type="checkbox" checked={deleteScoreChecked} disabled={!!deletingId}
              onChange={event => setDeleteScoreChecked(event.target.checked)} />
            {RECORDING_DELETE_COPY.deleteScoreLabel}
          </label>
          {error && <p role="alert" className="mt-2 text-sm text-error">{error}</p>}
          <div className="mt-5 flex justify-end gap-2">
            <Button type="button" variant="outline" data-modal-autofocus disabled={!!deletingId}
              onClick={() => setPendingDelete(null)}>取消</Button>
            <Button type="button" variant="destructive" className="danger-action" disabled={!!deletingId}
              onClick={() => void handleDelete(pendingDelete.entry)}>{deletingId ? '删除中…' : '删除录音'}</Button>
          </div>
        </div>}
      </Modal>
    </Modal>
  );
};

export default MyRecordingsModal;
