// ============================================================
// practiceCloud.ts — M 站练习记录接入社区账号个人练习云同步
// ============================================================
import {
  assignPracticeSessionOwner,
  getPracticeAccount,
  getPracticeSessionOwner,
  subscribePracticeAccount,
} from '../services/practiceAccount';
import { queuePersonalPracticeSync } from '../services/practicePersonal';
import { recordPracticeSessionEntry } from '../services/practiceSessions';
import type { MPracticeRecord } from './types';

/** 把一次 M 站练习同时写入共享练习会话，按当前社区账号归属并排队云同步。 */
export function recordMPracticeCloudSession(record: MPracticeRecord): void {
  try {
    recordPracticeSessionEntry({
      id: record.id,
      scoreId: record.scoreId,
      at: record.at,
      durationSec: record.seconds,
    });
    queuePersonalPracticeSync();
  } catch {
    // 存储不可用时不阻塞练习结束与本地记录。
  }
}

/**
 * 把 M 站本地练习历史迁移到共享练习会话；当前已登录账号会认领尚未归属的 M 记录。
 * 返回是否产生了需要同步的变化。
 */
export function syncMPracticeHistoryToCloud(history: readonly MPracticeRecord[]): boolean {
  let changed = false;
  try {
    const account = getPracticeAccount();
    for (const record of history) {
      if (!record.id || !record.scoreId) continue;
      if (recordPracticeSessionEntry({
        id: record.id,
        scoreId: record.scoreId,
        at: record.at,
        durationSec: record.seconds,
      })) {
        changed = true;
      }
      if (account && getPracticeSessionOwner(record.id) === null
          && assignPracticeSessionOwner(record.id, account.id)) {
        changed = true;
      }
    }
    if (changed) queuePersonalPracticeSync();
  } catch {
    // 存储不可用时不阻塞页面运行。
  }
  return changed;
}

/** 启动 M 站练习账号监听、历史迁移与联网/回到前台同步。 */
export function initializeMPracticeCloudRuntime(
  getHistory: () => readonly MPracticeRecord[],
): () => void {
  const controller = new AbortController();
  const migrate = () => syncMPracticeHistoryToCloud(getHistory());
  const syncCloud = () => {
    migrate();
    void import('../services/practiceSync')
      .then(module => module.syncPracticeCloud())
      .catch(() => undefined);
  };

  const unsubscribeAccount = subscribePracticeAccount(() => {
    migrate();
  });

  migrate();
  void import('../services/practiceSharing')
    .then(module => module.observeCommunityPracticeAccount(controller.signal))
    .catch(() => undefined);

  const handleOnline = () => syncCloud();
  const handleVisibility = () => {
    if (document.visibilityState === 'visible') syncCloud();
  };
  window.addEventListener('online', handleOnline);
  document.addEventListener('visibilitychange', handleVisibility);

  return () => {
    controller.abort();
    unsubscribeAccount();
    window.removeEventListener('online', handleOnline);
    document.removeEventListener('visibilitychange', handleVisibility);
  };
}
