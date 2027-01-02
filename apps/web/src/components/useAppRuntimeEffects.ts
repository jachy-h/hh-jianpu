// ============================================================
// useAppRuntimeEffects.ts — 各 HTML 模块共用的启动副作用
// ============================================================
import { useEffect } from 'react';
import { useStore } from '../store/useStore';
import { sweepTimbreCache } from '../services/timbreCache';
import { reconcileStorageOnStartup } from '../services/myScores';
import { subscribeLocalScoresChanged } from '../services/scoreEvents';
import { scheduleIdleAfterPaint } from '../utils/scheduleAfterPaint';
import { useSiteUsageStartup } from './useSiteUsageStartup';

/** 应用启动副作用：站点统计、练习账号监听、本地数据同步与音色缓存清理。 */
export function useAppRuntimeEffects(): void {
  useSiteUsageStartup();

  useEffect(() => {
    const controller = new AbortController();
    const unsubscribeScores = subscribeLocalScoresChanged(() => {
      // 云端下发或目录扫描更新本机谱库后，保持界面曲谱列表同步。
      useStore.getState().refreshMyScores();
    });
    const practice = import('../services/practiceSharing');
    void practice.then(module => module.observeCommunityPracticeAccount(controller.signal)).catch(() => undefined);
    void import('../services/cloudScoreSync')
      .then(module => module.initializeCloudScoreSync())
      .catch(() => undefined);
    const handleOnline = () => {
      void import('../services/practiceSync')
        .then(module => module.syncPracticeCloud())
        .catch(() => undefined);
    };
    window.addEventListener('online', handleOnline);
    return () => {
      controller.abort();
      unsubscribeScores();
      window.removeEventListener('online', handleOnline);
    };
  }, []);

  useEffect(() => scheduleIdleAfterPaint(() => {
    void sweepTimbreCache(useStore.getState().instrumentId);
    // 共享目录是真相：启动后静默应用另一环境的合并、删除与练习记录。
    void reconcileStorageOnStartup()
      .then(() => {
        useStore.getState().refreshMyScores();
        return import('../services/practicePersonal')
          .then(module => module.refreshPersonalPracticeView())
          .then(() => import('../services/practiceSync'))
          .then(module => module.syncPracticeCloud())
          .then(() => import('../services/cloudScoreSync'))
          .then(module => module.syncCloudScoresNow())
          .catch(() => undefined);
      })
      .catch(() => undefined);
  }), []);
}
