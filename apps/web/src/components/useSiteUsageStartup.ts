import { useEffect } from 'react';
import { recordSiteUsageVisit, retryPendingSiteUsage } from '../services/communityUsageStats';
import { retryPendingSiteAnalytics } from '../services/siteAnalytics';

/** 站点累计使用与访问明细的启动上报与离线补报；主站、实验室与 M 站共用。 */
export function useSiteUsageStartup(): void {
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
}
