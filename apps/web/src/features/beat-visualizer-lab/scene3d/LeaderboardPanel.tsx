import React, { useCallback, useEffect, useState } from 'react';
import { describeRankError, loadRankBoard } from './minitool';
import type { MyRank, RankEntry } from './minitool';
import {
  LEADERBOARD_BOARDS,
  LEADERBOARD_BOARD_MAP,
  LEADERBOARD_PERIODS,
  formatBeatCount,
} from './practice';
import type {
  LeaderboardAvailability,
  LeaderboardBoardId,
  LeaderboardPeriod,
  PracticeStorageStatus,
} from './practice';

interface LeaderboardPanelProps {
  readonly open: boolean;
  readonly onClose: () => void;
  readonly availability: LeaderboardAvailability;
  readonly totalBeats: number;
  readonly sessionBeats: number;
  readonly storageStatus: PracticeStorageStatus;
  readonly onResetSession: () => void;
}

type PanelLoadState =
  | { readonly phase: 'loading' }
  | { readonly phase: 'ready'; readonly list: readonly RankEntry[]; readonly mine: MyRank | null }
  | { readonly phase: 'error'; readonly message: string };

const storageNote = (status: PracticeStorageStatus): string | null => {
  if (status === 'unavailable') return '当前环境无法保存本地累计，关闭页面后会清零';
  if (status === 'failed') return '本地累计读取失败，本次不会覆盖已有存档';
  return null;
};

const myRankLabel = (mine: MyRank | null): string => {
  if (!mine) return '暂无排名数据';
  if (mine.status === 'EXACT' && mine.rank !== null) {
    return `第 ${mine.rank} 名${mine.score !== null ? ` · ${formatBeatCount(mine.score)} 拍` : ''}`;
  }
  if (mine.status === 'OVER_LIMIT') return '500 名以外';
  if (mine.status === 'NO_SCORE') return '本期暂无成绩';
  if (mine.status === 'NOT_PARTICIPATING') return '尚未上榜';
  return '暂无排名数据';
};

const rankTone = (rank: number): string => {
  if (rank === 1) return 'leaderboard-rank--gold';
  if (rank === 2) return 'leaderboard-rank--silver';
  if (rank === 3) return 'leaderboard-rank--bronze';
  return '';
};

/** 练习排行榜浮层：两个榜位 × 四个周期，游戏面板式排版。 */
export const LeaderboardPanel: React.FC<LeaderboardPanelProps> = ({
  open,
  onClose,
  availability,
  totalBeats,
  sessionBeats,
  storageStatus,
  onResetSession,
}) => {
  const [boardId, setBoardId] = useState<LeaderboardBoardId>('total');
  const [period, setPeriod] = useState<LeaderboardPeriod>('all');
  const [state, setState] = useState<PanelLoadState>({ phase: 'loading' });
  const [reloadToken, setReloadToken] = useState(0);

  useEffect(() => {
    if (!open || availability !== 'available') return;
    let cancelled = false;
    setState({ phase: 'loading' });
    const board = LEADERBOARD_BOARD_MAP[boardId].board;
    void loadRankBoard(board, period, reloadToken > 0)
      .then((page) => {
        if (cancelled) return;
        setState({ phase: 'ready', list: page.list, mine: page.mine });
      })
      .catch((error: unknown) => {
        if (cancelled) return;
        setState({ phase: 'error', message: describeRankError(error) });
      });
    return () => {
      cancelled = true;
    };
  }, [open, availability, boardId, period, reloadToken]);

  const handleReload = useCallback((): void => {
    setReloadToken((current) => current + 1);
  }, []);

  const handleBackdrop = useCallback(
    (event: React.MouseEvent<HTMLDivElement>): void => {
      if (event.target === event.currentTarget) onClose();
    },
    [onClose],
  );

  if (!open) return null;

  const boardDefinition = LEADERBOARD_BOARD_MAP[boardId];
  const note = storageNote(storageStatus);
  const blockedMessage = availability === 'available'
    ? null
    : availability === 'checking'
      ? '正在检查排行榜能力…'
      : '当前环境暂不支持排行榜，请在 9.51 及以上版本的小红书客户端中打开';
  const mineLabel = blockedMessage !== null
    ? '—'
    : state.phase === 'ready'
      ? myRankLabel(state.mine)
      : state.phase === 'loading'
        ? '读取中…'
        : '—';
  const mineRank = state.phase === 'ready' && state.mine && state.mine.status === 'EXACT'
    ? state.mine.rank
    : null;

  return (
    <div
      className="absolute inset-0 z-40 flex items-center justify-center bg-stone-900/35 p-2 sm:p-4"
      onMouseDown={handleBackdrop}
    >
      <section
        role="dialog"
        aria-modal="true"
        aria-label="练习排行榜"
        className="leaderboard-panel flex h-full max-h-[560px] w-full max-w-xl flex-col"
      >
        <header className="leaderboard-header flex items-center justify-between px-3 py-2 sm:px-4">
          <div className="flex items-center">
            <svg className="leaderboard-island" viewBox="0 0 32 32" aria-hidden="true">
              <polygon points="16,5 28,11 22,16 10,16 4,11" fill="#9fbd7b" />
              <polygon points="16,5 22,16 10,16" fill="#afc98d" />
              <polygon points="10,16 22,16 19.5,19.5 12.5,19.5" fill="#7fa066" />
              <polygon points="12.5,19.5 19.5,19.5 16,28" fill="#b79b76" />
              <polygon points="16,19.5 19.5,19.5 16,28" fill="#a98d6a" />
            </svg>
            <div className="ml-2">
              <h2 className="leaderboard-title">练习排行榜</h2>
              <p className="leaderboard-subtitle">Practice Ranking</p>
            </div>
            <span className="leaderboard-beta ml-2">BETA</span>
          </div>
          <div className="flex items-center">
            <button
              type="button"
              onClick={handleReload}
              aria-label="刷新榜单"
              className="leaderboard-text-button mr-1.5"
            >
              刷新
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="关闭排行榜"
              className="leaderboard-close"
            >
              ✕
            </button>
          </div>
        </header>

        <div className="leaderboard-stats flex items-center justify-between px-3 py-2 sm:px-4">
          <div className="flex items-center">
            <div className="mr-3">
              <p className="leaderboard-stat-label">本次</p>
              <p className="leaderboard-stat-value">
                {formatBeatCount(sessionBeats)}
                <span className="leaderboard-stat-unit">拍</span>
              </p>
            </div>
            <span aria-hidden="true" className="leaderboard-stat-divider mr-3" />
            <div>
              <p className="leaderboard-stat-label">累计</p>
              <p className="leaderboard-stat-value">
                {formatBeatCount(totalBeats)}
                <span className="leaderboard-stat-unit">拍</span>
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onResetSession}
            disabled={sessionBeats <= 0}
            className="leaderboard-end-button"
          >
            结束本次
          </button>
        </div>

        <div className="px-3 pt-2 sm:px-4">
          <div className="flex">
            {LEADERBOARD_BOARDS.map((item) => {
              const active = item.id === boardId;
              return (
                <button
                  key={item.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setBoardId(item.id)}
                  className={`leaderboard-tab ${active ? 'leaderboard-tab--active' : ''}`}
                >
                  {item.label}
                </button>
              );
            })}
          </div>
          <div className="mt-1.5 flex flex-wrap items-center">
            {LEADERBOARD_PERIODS.map((item) => {
              const active = item.id === period;
              return (
                <button
                  key={item.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setPeriod(item.id)}
                  className={`leaderboard-period ${active ? 'leaderboard-period--active' : ''}`}
                >
                  {item.label}
                </button>
              );
            })}
          </div>
        </div>

        <div className="leaderboard-list metronome-leaderboard-list min-h-0 flex-1 overflow-y-auto">
          {blockedMessage !== null && (
            <p className="leaderboard-note">{blockedMessage}</p>
          )}
          {blockedMessage === null && state.phase === 'loading' && (
            <p className="leaderboard-note leaderboard-note--loading">正在读取榜单…</p>
          )}
          {blockedMessage === null && state.phase === 'error' && (
            <div className="leaderboard-note-block">
              <p className="leaderboard-note leaderboard-note--error">{state.message}</p>
              <button
                type="button"
                onClick={handleReload}
                className="leaderboard-retry-button"
              >
                重新读取
              </button>
            </div>
          )}
          {blockedMessage === null && state.phase === 'ready' && state.list.length === 0 && (
            <p className="leaderboard-note">还没有人上榜，练几拍来当第一名。</p>
          )}
          {blockedMessage === null && state.phase === 'ready' && state.list.length > 0 && (
            <ol>
              {state.list.map((entry) => {
                const isMine = mineRank !== null && entry.rank === mineRank;
                return (
                  <li
                    key={`${entry.rank}-${entry.nickname ?? 'anonymous'}`}
                    className={`leaderboard-row ${isMine ? 'leaderboard-row--mine' : ''}`}
                  >
                    <span className={`leaderboard-rank ${rankTone(entry.rank)}`}>
                      {entry.rank}
                    </span>
                    <span className="leaderboard-name">
                      {entry.nickname ?? '匿名演奏者'}
                      {isMine && <span className="leaderboard-me">我</span>}
                    </span>
                    <span className="leaderboard-score">
                      {formatBeatCount(entry.score)}
                      <span className="leaderboard-score-unit">{boardDefinition.unit}</span>
                    </span>
                  </li>
                );
              })}
            </ol>
          )}
        </div>

        <footer className="leaderboard-footer px-3 py-1.5 sm:px-4">
          <div className="flex items-center justify-between">
            <p className="flex min-w-0 items-baseline">
              <span className="leaderboard-footer-label shrink-0">我的名次</span>
              <span className="leaderboard-footer-value ml-1.5 min-w-0 truncate">{mineLabel}</span>
            </p>
            <p className="leaderboard-footer-hint ml-2 shrink-0">{boardDefinition.hint}</p>
          </div>
          <p className="leaderboard-warn">{note ?? ''}</p>
        </footer>
      </section>
    </div>
  );
};

export default LeaderboardPanel;
