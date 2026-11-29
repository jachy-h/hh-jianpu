import { useCallback, useEffect, useRef, useState } from 'react';
import { getRankingApi, submitBoardScore } from './minitool';
import { LEADERBOARD_BOARD_IDS, LEADERBOARD_BOARD_MAP } from './practice';
import type { LeaderboardAvailability, LeaderboardBoardId } from './practice';

/**
 * 两次提交之间的最小间隔，避免暂停 / 切后台 / 定时上报重叠。
 * 榜单只保留每个周期的最好成绩，重复提交低分没有意义。
 */
const SUBMIT_INTERVAL_MS = 15_000;

export interface PracticeLeaderboard {
  readonly availability: LeaderboardAvailability;
  /** 上报最新成绩；内部按 15 秒节流，并跳过没有变大的分数。 */
  readonly reportProgress: (totalBeats: number, sessionBeats: number) => void;
}

/** 探测排行榜能力并节流上报累计 / 单次成绩。 */
export function usePracticeLeaderboard(): PracticeLeaderboard {
  const [availability, setAvailability] = useState<LeaderboardAvailability>('checking');
  const lastSubmittedRef = useRef<Record<LeaderboardBoardId, number>>({
    total: -1,
    session: -1,
  });
  const lastSubmitAtRef = useRef(0);
  const submittingRef = useRef(false);

  useEffect(() => {
    let cancelled = false;
    void getRankingApi().then((miniTool) => {
      if (!cancelled) setAvailability(miniTool ? 'available' : 'unavailable');
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const reportProgress = useCallback(
    (totalBeats: number, sessionBeats: number): void => {
      if (availability !== 'available') return;
      const now = Date.now();
      if (submittingRef.current || now - lastSubmitAtRef.current < SUBMIT_INTERVAL_MS) return;

      const scores: Record<LeaderboardBoardId, number> = {
        total: Math.max(0, Math.floor(totalBeats)),
        session: Math.max(0, Math.floor(sessionBeats)),
      };
      const pending = LEADERBOARD_BOARD_IDS.filter(
        (id) => scores[id] > 0 && scores[id] > lastSubmittedRef.current[id],
      );
      if (pending.length === 0) return;

      lastSubmitAtRef.current = now;
      submittingRef.current = true;
      const requests = pending.map(async (id) => {
        const result = await submitBoardScore(LEADERBOARD_BOARD_MAP[id].board, scores[id]);
        return { id, score: scores[id], result };
      });

      void Promise.all(requests).then(
        (results) => {
          for (const { id, score, result } of results) {
            if (result.ok) lastSubmittedRef.current[id] = score;
            // 提交失败（含 1005 未授权）只保留入口，由面板显示具体错误；
            // 不在这里切换 availability，避免暂停一次后排行榜按钮消失。
          }
          submittingRef.current = false;
        },
        () => {
          submittingRef.current = false;
        },
      );
    },
    [availability],
  );

  return { availability, reportProgress };
}
