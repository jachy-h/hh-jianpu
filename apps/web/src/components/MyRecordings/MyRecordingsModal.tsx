import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { parse, type KeyName, type Score } from '@hh-jianpu/core';
import type { PitchSample } from '@hh-jianpu/score-view';
import Modal from '../ui/Modal';
import Tooltip from '../ui/Tooltip';
import { formatRecordingDuration, formatRecordingTime } from '../../services/recording';
import { deleteRecordingClip, loadAllRecordingClips } from '../../services/recordings';
import { scoreRecording, type RecordingScore } from '../../services/recordingScore';
import { withScoreKey } from '../../services/recordingKeyPrompt';
import { ensureScoresReconciled } from '../../services/myScores';
import { myScorePath } from '../../services/scoreRoutes';
import { useStore } from '../../store/useStore';
import { buildRecordingOrdinals } from './recordingPresentation';

interface MyRecordingsModalProps {
  readonly open: boolean;
  readonly onClose: () => void;
}

interface RecordingEntry {
  readonly id: string;
  readonly scoreId: string;
  readonly storageScoreId: string;
  readonly url: string;
  readonly durationSec: number;
  readonly createdAt: number;
  readonly pitchTrack: readonly PitchSample[];
  readonly scoreKey?: KeyName;
}

interface RecordingGroupItem {
  readonly entry: RecordingEntry;
  readonly orderNo: number;
  readonly rating: RecordingScore | null;
}

interface RecordingGroup {
  readonly scoreId: string;
  readonly scoreTitle: string | undefined;
  readonly items: readonly RecordingGroupItem[];
  readonly latestAt: number;
}

/** 每个曲谱分组默认只展示最新的几条录音，其余点「查看更多」展开。 */
const VISIBLE_RECORDINGS_PER_SCORE = 3;

const RATING_DOT_CLASS: Record<RecordingScore['grade'], string> = {
  perfect: 'bg-success-mark',
  great: 'bg-highlight',
  good: 'bg-countdown-mark',
  'keep-going': 'bg-divider',
};

const PlayIcon: React.FC = () => (
  <svg aria-hidden="true" className="ml-0.5 h-4 w-4" viewBox="0 0 24 24" fill="currentColor">
    <polygon points="8,5 20,12 8,19" />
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

/**
 * 「我的录音」聚合弹窗：读取所有曲谱的录音，按曲谱分组，标注同一曲谱内的第几条，
 * 展示评分，支持试听、删除和跳回曲谱。
 */
const MyRecordingsModal: React.FC<MyRecordingsModalProps> = ({ open, onClose }) => {
  const navigate = useNavigate();
  const myScores = useStore(state => state.myScores);

  const [entries, setEntries] = useState<RecordingEntry[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [playingId, setPlayingId] = useState<string | null>(null);
  const [currentSec, setCurrentSec] = useState(0);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [expandedScoreIds, setExpandedScoreIds] = useState<ReadonlySet<string>>(() => new Set());

  const audioRef = useRef<HTMLAudioElement>(null);
  const urlsRef = useRef<string[]>([]);
  const loadRequestRef = useRef(0);
  const requestedPlayIdRef = useRef<string | null>(null);

  const scoreTitles = useMemo(() => {
    const map = new Map<string, string>();
    for (const score of myScores) map.set(score.id, score.title);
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
      const rating = scoreRecording(parsed ? withScoreKey(parsed, entry.scoreKey) : null, entry.pitchTrack);
      if (rating) result.set(entry.id, rating);
    }
    return result;
  }, [entries, myScores]);

  // 序号只依赖当前录音集合，不写入存储；删除后按剩余录音重新连续编号。
  const groups = useMemo<RecordingGroup[]>(() => {
    const ordinals = buildRecordingOrdinals(entries);
    const byScore = new Map<string, RecordingEntry[]>();
    for (const entry of entries) {
      const list = byScore.get(entry.scoreId);
      if (list) list.push(entry);
      else byScore.set(entry.scoreId, [entry]);
    }

    return [...byScore.entries()]
      .map(([scoreId, list]) => {
        const sorted = [...list].sort((a, b) => b.createdAt - a.createdAt);
        return {
          scoreId,
          scoreTitle: scoreTitles.get(scoreId),
          items: sorted.map(entry => ({
            entry,
            orderNo: ordinals.get(entry.id) ?? 1,
            rating: ratings.get(entry.id) ?? null,
          })),
          latestAt: sorted[0]?.createdAt ?? 0,
        };
      })
      .sort((a, b) => b.latestAt - a.latestAt);
  }, [entries, ratings, scoreTitles]);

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
      const records = await loadAllRecordingClips();
      if (request !== loadRequestRef.current) return;
      revokeUrls();
      const next = records.map(record => ({
        id: record.id,
        scoreId: record.scoreId,
        storageScoreId: record.storageScoreId,
        url: URL.createObjectURL(record.blob),
        durationSec: record.durationSec,
        createdAt: record.createdAt,
        pitchTrack: record.pitchTrack,
        ...(record.scoreKey ? { scoreKey: record.scoreKey } : {}),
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
      setConfirmDeleteId(null);
      setExpandedScoreIds(new Set());
      revokeUrls();
      setEntries([]);
      return;
    }
    void loadEntries();
  }, [open, loadEntries, revokeUrls]);

  const handleTogglePlay = (entry: RecordingEntry) => {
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
  };

  const handleDelete = async (entry: RecordingEntry) => {
    if (confirmDeleteId !== entry.id) {
      setConfirmDeleteId(entry.id);
      return;
    }
    if (deletingId === entry.id) return;
    setDeletingId(entry.id);
    setError(null);
    try {
      await deleteRecordingClip(entry.storageScoreId, entry.id);
      if (playingId === entry.id) {
        requestedPlayIdRef.current = null;
        audioRef.current?.pause();
        setPlayingId(null);
        setCurrentSec(0);
      }
      URL.revokeObjectURL(entry.url);
      urlsRef.current = urlsRef.current.filter(url => url !== entry.url);
      setEntries(previous => previous.filter(item => item.id !== entry.id));
      setConfirmDeleteId(null);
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
    <Modal open={open} onClose={onClose} labelledBy="my-recordings-title" className="max-w-3xl !max-h-[min(88dvh,54rem)]">
      {/* 标题栏 */}
      <div className="flex shrink-0 items-start justify-between gap-4 border-b border-barline bg-paper px-5 py-4 sm:px-6">
        <div className="flex min-w-0 items-start gap-3">
          <span className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-paper text-highlight shadow-sm ring-1 ring-focus">
            <svg aria-hidden="true" className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
              <rect x="9" y="3" width="6" height="11" rx="3" />
              <path d="M5 11a7 7 0 0 0 14 0" />
              <path d="M12 18v3" />
            </svg>
          </span>
          <div className="min-w-0">
            <h2 id="my-recordings-title" className="truncate text-lg font-semibold tracking-tight text-ink">我的录音</h2>
            <p className="mt-1 text-xs leading-5 text-secondary">
              {entries.length > 0 ? (
                <>
                  <span className="font-medium text-secondary">共 {entries.length} 条录音</span>
                  <span aria-hidden="true" className="mx-1.5 text-secondary">·</span>
                  <span>删除录音不会影响练习次数</span>
                </>
              ) : '所有曲谱的练习录音'}
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="关闭我的录音"
          className="grid h-8 w-8 shrink-0 place-items-center rounded-full text-secondary transition-colors hover:bg-paper hover:text-ink focus-visible:outline focus-visible:outline-2 focus-visible:outline-focus"
        >
          <svg aria-hidden="true" className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
            <path d="M6 6l12 12M18 6L6 18" />
          </svg>
        </button>
      </div>

      {/* 列表 */}
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-3 py-3 sm:px-4">
        {loading ? (
          <div className="space-y-2.5" aria-label="正在读取录音" role="status">
            {[0, 1].map(groupIndex => (
              <div key={groupIndex} className="overflow-hidden rounded-2xl border border-barline/60 bg-paper">
                <div className="flex items-center gap-2 border-b border-divider bg-canvas/70 px-3 py-2.5 sm:px-4">
                  <div className="h-6 w-6 shrink-0 animate-pulse rounded-full bg-canvas" />
                  <div className="h-3 w-1/3 animate-pulse rounded-full bg-canvas" />
                  <div className="ml-auto h-2.5 w-10 animate-pulse rounded-full bg-canvas" />
                </div>
                {[0, 1].map(rowIndex => (
                  <div key={rowIndex} className="flex items-center gap-3 px-3 py-2.5 sm:px-4">
                    <div className="h-9 w-9 shrink-0 animate-pulse rounded-full bg-canvas" />
                    <div className="min-w-0 flex-1 space-y-2">
                      <div className="h-3 w-1/2 animate-pulse rounded-full bg-canvas" />
                      <div className="h-2 w-2/3 animate-pulse rounded-full bg-canvas" />
                    </div>
                  </div>
                ))}
              </div>
            ))}
          </div>
        ) : error && entries.length === 0 ? (
          <div className="flex flex-col items-center justify-center gap-3 px-6 py-16 text-center">
            <span className="grid h-14 w-14 place-items-center rounded-full bg-error-soft text-error">
              <svg aria-hidden="true" className="h-6 w-6" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
                <circle cx="12" cy="12" r="9" />
                <path d="M12 8v5M12 16h.01" />
              </svg>
            </span>
            <p className="text-sm font-medium text-ink">录音没有加载出来</p>
            <p className="max-w-xs text-xs leading-5 text-secondary">{error}</p>
            <button
              type="button"
              onClick={() => void loadEntries()}
              className="mt-1 rounded-full border border-barline bg-paper px-3 py-1.5 text-xs font-medium text-secondary transition-colors hover:border-select-border hover:text-link"
            >
              重试
            </button>
          </div>
        ) : entries.length === 0 ? (
          <div className="flex flex-col items-center justify-center gap-3 px-6 py-16 text-center">
            <span className="relative grid h-16 w-16 place-items-center rounded-full bg-selection text-highlight">
              <span className="absolute inset-0 rounded-full border border-divider" />
              <svg aria-hidden="true" className="h-7 w-7" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round">
                <rect x="9" y="3" width="6" height="11" rx="3" />
                <path d="M5 11a7 7 0 0 0 14 0" />
                <path d="M12 18v3" />
              </svg>
            </span>
            <p className="text-sm font-medium text-ink">还没有录音</p>
            <p className="max-w-xs text-xs leading-5 text-secondary">
              在编辑器的播放栏点击「录音」，跟着谱子练习，录音会自动出现在这里。
            </p>
          </div>
        ) : (
          <div className={groups.length > 1 ? 'md:columns-2 md:gap-x-2.5' : ''}>
            {groups.map(group => {
              const scoreLabel = group.scoreTitle ? `《${group.scoreTitle}》` : '已删除的曲谱';
              const expanded = expandedScoreIds.has(group.scoreId);
              const canCollapse = group.items.length > VISIBLE_RECORDINGS_PER_SCORE;
              const visibleItems = expanded ? group.items : group.items.slice(0, VISIBLE_RECORDINGS_PER_SCORE);
              const hiddenCount = group.items.length - VISIBLE_RECORDINGS_PER_SCORE;
              const listId = `my-recordings-list-${group.scoreId}`;

              return (
                <section
                  key={group.scoreId}
                  aria-label={`${scoreLabel}的录音`}
                  className="mb-2.5 break-inside-avoid overflow-hidden rounded-2xl border border-barline/60 bg-paper"
                >
                  <header className="flex items-center gap-2 border-b border-divider bg-canvas/70 px-3 py-2 sm:px-4">
                    <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-paper text-highlight ring-1 ring-focus">
                      <ScoreIcon />
                    </span>
                    <Tooltip content={group.scoreTitle ?? ''} placement="bottom" disabled={!group.scoreTitle}>
                      <h3 className="min-w-0 flex-1 truncate text-[13px] font-semibold text-ink">
                        {scoreLabel}
                      </h3>
                    </Tooltip>
                    <span className="shrink-0 text-[11px] tabular-nums text-secondary">
                      {group.items.length} 条{group.scoreTitle ? '' : ' · 录音仍在本地'}
                    </span>
                    {group.scoreTitle && (
                      <button
                        type="button"
                        onClick={() => handleOpenScore(group.scoreId)}
                        className="flex shrink-0 items-center gap-1 rounded-full px-2 py-1 text-[11px] font-medium text-secondary transition-colors hover:bg-paper hover:text-highlight focus-visible:outline focus-visible:outline-2 focus-visible:outline-focus"
                      >
                        回到曲谱
                        <ArrowIcon />
                      </button>
                    )}
                  </header>

                  <ul id={listId} className="divide-y divide-divider">
                    {visibleItems.map(({ entry, orderNo, rating }) => {
                      const isPlaying = playingId === entry.id;
                      const isConfirming = confirmDeleteId === entry.id;
                      const orderLabel = `第 ${orderNo} 条`;
                      const progress = isPlaying && entry.durationSec > 0
                        ? Math.min(1, currentSec / entry.durationSec)
                        : 0;

                      return (
                        <li
                          key={entry.id}
                          className={`relative flex items-center gap-2 overflow-hidden px-2.5 py-1.5 transition-colors sm:px-3 ${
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

                          <Tooltip content={isPlaying ? '暂停试听' : '试听录音'} placement="top">
                            <button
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
                            </button>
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

                          {rating ? (
                            <Tooltip
                              content={`音准 ${rating.total} 分 · ${rating.gradeLabel} · 优秀 ${rating.excellentPercent}% · 良好 ${rating.goodPercent}% · 偏差 ${rating.wrongPercent}% · 覆盖 ${rating.practicedNoteCount}/${rating.totalNoteCount} 个音`}
                              placement="top"
                            >
                              <span className="flex shrink-0 items-center gap-1 text-[11px] leading-4">
                                <span aria-hidden="true" className={`h-1.5 w-1.5 rounded-full ${RATING_DOT_CLASS[rating.grade]}`} />
                                <span className="font-medium tabular-nums text-secondary">{rating.total} 分</span>
                                <span className="hidden text-secondary sm:inline">{rating.gradeLabel}</span>
                              </span>
                            </Tooltip>
                          ) : (
                            <span className="shrink-0 text-[11px] leading-4 text-secondary">无评分</span>
                          )}

                          <div className="flex shrink-0 items-center gap-0.5">
                            {isConfirming ? (
                              <>
                                <button
                                  type="button"
                                  onClick={() => void handleDelete(entry)}
                                  disabled={deletingId === entry.id}
                                  className="rounded-full bg-error-soft px-2 py-1 text-[11px] font-medium text-error transition-colors hover:bg-error-soft disabled:opacity-50"
                                >
                                  {deletingId === entry.id ? '删除中…' : '删除'}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteId(null)}
                                  className="rounded-full px-2 py-1 text-[11px] text-secondary transition-colors hover:bg-canvas"
                                >
                                  取消
                                </button>
                              </>
                            ) : (
                              <Tooltip content="删除录音" placement="top">
                                <button
                                  type="button"
                                  onClick={() => void handleDelete(entry)}
                                  aria-label={`删除${scoreLabel}${orderLabel}录音`}
                                  className="grid h-7 w-7 place-items-center rounded-full text-secondary opacity-70 transition-colors hover:bg-error-soft hover:text-error hover:opacity-100 focus-visible:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-error"
                                >
                                  <TrashIcon />
                                </button>
                              </Tooltip>
                            )}
                          </div>
                        </li>
                      );
                    })}
                  </ul>

                  {canCollapse && (
                    <button
                      type="button"
                      onClick={() => toggleGroup(group.scoreId)}
                      aria-expanded={expanded}
                      aria-controls={listId}
                      className="flex w-full items-center justify-center gap-1 border-t border-divider px-3 py-2 text-[11px] font-medium text-secondary transition-colors hover:bg-canvas hover:text-highlight focus-visible:outline focus-visible:outline-2 focus-visible:outline-focus"
                    >
                      {expanded ? '收起' : `查看更多（还有 ${hiddenCount} 条）`}
                      <ChevronIcon rotated={expanded} />
                    </button>
                  )}
                </section>
              );
            })}
          </div>
        )}

        {error && entries.length > 0 && (
          <p role="alert" className="mx-1 mt-2 rounded-lg bg-error-soft px-3 py-2 text-xs text-error">{error}</p>
        )}
      </div>

      {/* 底部说明 */}
      <div className="shrink-0 border-t border-barline/80 bg-canvas/80 px-5 py-3 sm:px-6">
        <p className="text-[11px] leading-5 text-secondary">
          按曲谱分组，最早的一条算第 1 条。录音优先保存在浏览器；选择本地目录后会同步到文件夹里的「录音」子目录。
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
    </Modal>
  );
};

export default MyRecordingsModal;
