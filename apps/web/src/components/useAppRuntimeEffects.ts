// ============================================================
// useAppRuntimeEffects.ts — 各 HTML 模块共用的启动副作用
// ============================================================
import { useEffect } from 'react';
import { useStore } from '../store/useStore';
import { sweepTimbreCache } from '../services/timbreCache';
import { reconcileStorageOnStartup } from '../services/myScores';
import { scheduleIdleAfterPaint } from '../utils/scheduleAfterPaint';
import { recordSiteUsageVisit, retryPendingSiteUsage } from '../services/communityUsageStats';
import { retryPendingSiteAnalytics } from '../services/siteAnalytics';

/** 应用启动副作用：站点统计、练习账号监听、本地数据同步与音色缓存清理。 */
export function useAppRuntimeEffects(): void {
  // 首次成功打开站点只记一次访客统计；离线时下次联网再试，不阻塞页面。
  useEffect(() => {
    void recordSiteUsageVisit();
    retryPendingSiteUsage();
    retryPendingSiteAnalytics();
    const handleOnline = () => {
      retryPendingSiteUsage();
      retryPendingSiteAnalytics();
    };
    window.addEventListener('online', handleOnline);
    return () => window.removeEventListener('online', handleOnline);
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    const practice = import('../services/practiceSharing');
    void practice.then(module => module.observeCommunityPracticeAccount(controller.signal)).catch(() => undefined);
    const handleOnline = () => {
      void import('../services/practiceSync')
        .then(module => module.syncPracticeCloud())
        .catch(() => undefined);
    };
    window.addEventListener('online', handleOnline);
    return () => {
      controller.abort();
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
          .then(module => module.syncPracticeCloud());
      })
      .catch(() => undefined);
  }), []);
}
