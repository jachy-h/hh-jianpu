import { refreshAfterSessionDurationUpdate } from './practicePersonal';

/** 一次播放的计时，暂停间隔不计入练习时长。 */
export function createPlaybackPracticeClock() {
  let session: { readonly id: string; activeSince: number | null; accumulatedMs: number } | null = null;
  const pause = () => {
    if (!session || session.activeSince === null) return;
    session.accumulatedMs += Math.max(0, Date.now() - session.activeSince);
    session.activeSince = null;
    const seconds = Math.floor(session.accumulatedMs / 1000);
    if (!seconds) return;
    try {
      refreshAfterSessionDurationUpdate(session.id, seconds);
    } catch {
      // 时长存储失败不会打断播放或录音。
    }
  };
  return {
    start(id: string, startedAt: number) {
      session = { id, activeSince: startedAt, accumulatedMs: 0 };
    },
    pause,
    resume() {
      if (session && session.activeSince === null) session.activeSince = Date.now();
    },
    finish() {
      pause();
      session = null;
    },
  };
}
