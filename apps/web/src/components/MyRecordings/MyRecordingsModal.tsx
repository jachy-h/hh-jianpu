import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import Modal from '../ui/Modal';
import { formatRecordingDuration } from '../../services/recording';
import { deleteRecordingClip, loadAllRecordingClips } from '../../services/recordings';
import { useStore } from '../../store/useStore';

interface MyRecordingsModalProps {
  readonly open: boolean;
  readonly onClose: () => void;
}

interface RecordingEntry {
  readonly id: string;
  readonly scoreId: string;
  readonly url: string;
  readonly durationSec: number;
  readonly createdAt: number;
}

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

/** 列表里的时间：当天显示「今天」，昨天显示「昨天」，其余显示日期。 */
function formatRecordingTime(timestamp: number): string {
  const date = new Date(timestamp);
  const now = new Date();
  const pad = (value: number) => String(value).padStart(2, '0');
  const time = `${pad(date.getHours())}:${pad(date.getMinutes())}`;
  const startOfDay = (value: Date) => new Date(value.getFullYear(), value.getMonth(), value.getDate()).getTime();
  const dayDiff = Math.round((startOfDay(now) - startOfDay(date)) / 86_400_000);

  if (dayDiff === 0) return `今天 ${time}`;
  if (dayDiff === 1) return `昨天 ${time}`;
  if (date.getFullYear() === now.getFullYear()) return `${date.getMonth() + 1}月${date.getDate()}日 ${time}`;
  return `${date.getFullYear()}年${date.getMonth() + 1}月${date.getDate()}日`;
}

/**
 * 「我的录音」聚合弹窗：读取所有曲谱的录音，支持试听、删除和跳回曲谱。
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

  const audioRef = useRef<HTMLAudioElement>(null);
  const urlsRef = useRef<string[]>([]);
  const loadRequestRef = useRef(0);
  const requestedPlayIdRef = useRef<string | null>(null);

  const scoreTitles = useMemo(() => {
    const map = new Map<string, string>();
    for (const score of myScores) map.set(score.id, score.title);
    return map;
  }, [myScores]);

  const revokeUrls = useCallback(() => {
    for (const url of urlsRef.current) URL.revokeObjectURL(url);
    urlsRef.current = [];
  }, []);

  const loadEntries = useCallback(async () => {
    const request = ++loadRequestRef.current;
    setLoading(true);
    setError(null);
    try {
      const records = await loadAllRecordingClips();
      if (request !== loadRequestRef.current) return;
      revokeUrls();
      const next = records.map(record => ({
        id: record.id,
        scoreId: record.scoreId,
        url: URL.createObjectURL(record.blob),
        durationSec: record.durationSec,
        createdAt: record.createdAt,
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
      await deleteRecordingClip(entry.scoreId, entry.id);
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
    } catch {
      setError('删除失败，请稍后重试');
    } finally {
      setDeletingId(null);
    }
  };

  const handleOpenScore = (scoreId: string) => {
    onClose();
    navigate(`/edit/${scoreId}`);
  };

  const countLabel = entries.length > 0 ? `共 ${entries.length} 条录音` : '所有曲谱的练习录音';

  return (
    <Modal open={open} onClose={onClose} labelledBy="my-recordings-title" className="max-w-2xl">
      {/* 标题栏 */}
      <div className="flex shrink-0 items-center justify-between gap-4 border-b border-barline bg-gradient-to-br from-blue-50/80 via-paper to-paper px-5 py-4 sm:px-6">
        <div className="flex min-w-0 items-center gap-3">
          <span className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-white text-highlight shadow-sm ring-1 ring-blue-100">
            <svg aria-hidden="true" className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
              <rect x="9" y="3" width="6" height="11" rx="3" />
              <path d="M5 11a7 7 0 0 0 14 0" />
              <path d="M12 18v3" />
            </svg>
          </span>
          <div className="min-w-0">
            <h2 id="my-recordings-title" className="truncate text-lg font-semibold tracking-tight text-ink">我的录音</h2>
            <p className="mt-0.5 truncate text-xs text-stone-500">{countLabel}</p>
          </div>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="关闭我的录音"
          className="grid h-8 w-8 shrink-0 place-items-center rounded-full text-stone-400 transition-colors hover:bg-white hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-highlight/35"
        >
          <svg aria-hidden="true" className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
            <path d="M6 6l12 12M18 6L6 18" />
          </svg>
        </button>
      </div>

      {/* 列表 */}
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-3 py-3 sm:px-4">
        {loading ? (
          <div className="space-y-2" aria-label="正在读取录音" role="status">
            {[0, 1, 2].map(index => (
              <div key={index} className="flex animate-pulse items-center gap-3 rounded-2xl border border-barline/50 bg-white px-3 py-3">
                <div className="h-10 w-10 shrink-0 rounded-full bg-stone-100" />
                <div className="min-w-0 flex-1 space-y-2">
                  <div className="h-3 w-1/2 rounded-full bg-stone-100" />
                  <div className="h-2.5 w-1/3 rounded-full bg-stone-100" />
                </div>
              </div>
            ))}
          </div>
        ) : error && entries.length === 0 ? (
          <div className="flex flex-col items-center justify-center gap-3 px-6 py-16 text-center">
            <span className="grid h-14 w-14 place-items-center rounded-full bg-red-50 text-error">
              <svg aria-hidden="true" className="h-6 w-6" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
                <circle cx="12" cy="12" r="9" />
                <path d="M12 8v5M12 16h.01" />
              </svg>
            </span>
            <p className="text-sm font-medium text-ink">录音没有加载出来</p>
            <p className="max-w-xs text-xs leading-5 text-stone-500">{error}</p>
            <button
              type="button"
              onClick={() => void loadEntries()}
              className="mt-1 rounded-full border border-barline bg-white px-3 py-1.5 text-xs font-medium text-stone-600 transition-colors hover:border-blue-300 hover:text-blue-700"
            >
              重试
            </button>
          </div>
        ) : entries.length === 0 ? (
          <div className="flex flex-col items-center justify-center gap-3 px-6 py-16 text-center">
            <span className="relative grid h-16 w-16 place-items-center rounded-full bg-blue-50 text-highlight">
              <span className="absolute inset-0 rounded-full border border-blue-100" />
              <svg aria-hidden="true" className="h-7 w-7" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round">
                <rect x="9" y="3" width="6" height="11" rx="3" />
                <path d="M5 11a7 7 0 0 0 14 0" />
                <path d="M12 18v3" />
              </svg>
            </span>
            <p className="text-sm font-medium text-ink">还没有录音</p>
            <p className="max-w-xs text-xs leading-5 text-stone-500">
              在编辑器的播放栏点击「录音」，跟着谱子练习，录音会自动出现在这里。
            </p>
          </div>
        ) : (
          <ul className="space-y-1.5">
            {entries.map(entry => {
              const isPlaying = playingId === entry.id;
              const isConfirming = confirmDeleteId === entry.id;
              const scoreTitle = scoreTitles.get(entry.scoreId);
              const progress = isPlaying && entry.durationSec > 0
                ? Math.min(1, currentSec / entry.durationSec)
                : 0;

              return (
                <li
                  key={entry.id}
                  className={`group flex items-center gap-3 rounded-2xl border px-3 py-2.5 transition-colors sm:px-3.5 ${
                    isPlaying
                      ? 'border-blue-200 bg-blue-50/60'
                      : 'border-barline/60 bg-white hover:border-barline hover:bg-stone-50/60'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => handleTogglePlay(entry)}
                    aria-label={isPlaying ? '暂停试听录音' : `试听录音，时长 ${formatRecordingDuration(entry.durationSec)}`}
                    title={isPlaying ? '暂停试听' : '试听录音'}
                    className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-highlight text-white shadow-sm transition-transform hover:scale-105 hover:bg-blue-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-highlight/40 focus-visible:ring-offset-2"
                  >
                    {isPlaying ? <PauseIcon /> : <PlayIcon />}
                  </button>

                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      {scoreTitle ? (
                        <button
                          type="button"
                          onClick={() => handleOpenScore(entry.scoreId)}
                          className="min-w-0 truncate text-left text-sm font-medium text-ink transition-colors hover:text-highlight focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-highlight/35"
                          title={`打开曲谱：${scoreTitle}`}
                        >
                          {scoreTitle}
                        </button>
                      ) : (
                        <span className="min-w-0 truncate text-sm font-medium text-stone-500">曲谱已删除</span>
                      )}
                      <span className="shrink-0 text-[11px] tabular-nums text-stone-400">{formatRecordingTime(entry.createdAt)}</span>
                    </div>

                    <div className="mt-1 flex items-center gap-2 text-[11px] leading-none text-stone-400">
                      <span className="tabular-nums">{formatRecordingDuration(entry.durationSec)}</span>
                      <span aria-hidden="true" className="h-0.5 w-0.5 rounded-full bg-stone-300" />
                      {scoreTitle ? (
                        <button
                          type="button"
                          onClick={() => handleOpenScore(entry.scoreId)}
                          className="truncate text-left transition-colors hover:text-highlight"
                        >
                          回到曲谱练习
                        </button>
                      ) : (
                        <span>录音仍在本地保留</span>
                      )}
                    </div>

                    <div className="mt-2 h-1 w-full overflow-hidden rounded-full bg-stone-100">
                      <div
                        className="h-full rounded-full bg-highlight transition-[width] duration-150"
                        style={{ width: `${progress * 100}%` }}
                      />
                    </div>
                  </div>

                  <div className="flex shrink-0 items-center gap-0.5">
                    {isConfirming ? (
                      <>
                        <button
                          type="button"
                          onClick={() => void handleDelete(entry)}
                          disabled={deletingId === entry.id}
                          className="rounded-full bg-red-50 px-2 py-1 text-[11px] font-medium text-error transition-colors hover:bg-red-100 disabled:opacity-50"
                        >
                          {deletingId === entry.id ? '删除中…' : '删除'}
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(null)}
                          className="rounded-full px-2 py-1 text-[11px] text-stone-500 transition-colors hover:bg-stone-100"
                        >
                          取消
                        </button>
                      </>
                    ) : (
                      <button
                        type="button"
                        onClick={() => void handleDelete(entry)}
                        aria-label="删除这条录音"
                        title="删除录音"
                        className="grid h-8 w-8 place-items-center rounded-full text-stone-300 opacity-70 transition-colors hover:bg-red-50 hover:text-error hover:opacity-100 focus-visible:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-300"
                      >
                        <TrashIcon />
                      </button>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        )}

        {error && entries.length > 0 && (
          <p role="alert" className="mx-2 mt-2 rounded-lg bg-red-50 px-3 py-2 text-xs text-error">{error}</p>
        )}
      </div>

      {/* 底部说明 */}
      <div className="shrink-0 border-t border-barline/80 bg-stone-50/80 px-5 py-3 sm:px-6">
        <p className="text-[11px] leading-5 text-stone-400">
          录音优先保存在浏览器；选择本地目录后会同步到文件夹里的「录音」子目录。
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
