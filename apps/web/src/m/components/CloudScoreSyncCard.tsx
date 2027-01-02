import React, { useCallback, useState } from 'react';
import { cloudScoresText as copy } from '../../cloudScoresConfig';
import { useCloudScoreSync } from '../../hooks/useCloudScoreSync';
import { communityConfigured } from '../../services/communityScores';
import {
  getCloudScoreSyncState,
  syncCloudScoresNow,
} from '../../services/cloudScoreSync';
import {
  getCloudSyncPrimaryAction,
  getCloudSyncQuota,
  getCloudSyncStatus,
  hasCloudQuotaBlockedItems,
} from '../../services/cloudScoreSyncPresentation';
import {
  M_CLOUD_SCORE_COPY,
  isMCloudSyncSettled,
} from '../cloudScoreConfig';
import { useMStore } from '../store';
import { Button, Icon } from '../ui';
import { CloudScoreQuotaBar } from './CloudScoreQuotaBar';
import { CloudScoreSyncConfirmSheet } from './CloudScoreSyncConfirmSheet';

interface CloudScoreSyncCardProps {
  readonly onOpenLogin: () => void;
  readonly onOpenManage: () => void;
}

/** M 站「我的曲谱」云同步引导与异常状态卡；健康同步后由谱夹顶栏入口接管。 */
export const CloudScoreSyncCard: React.FC<CloudScoreSyncCardProps> = ({ onOpenLogin, onOpenManage }) => {
  const cloud = useCloudScoreSync();
  const notify = useMStore(state => state.notify);
  const [confirmOpen, setConfirmOpen] = useState(false);

  const handleSyncNow = useCallback(() => {
    void (async () => {
      try {
        await syncCloudScoresNow();
        if (isMCloudSyncSettled(getCloudScoreSyncState())) {
          notify(M_CLOUD_SCORE_COPY.completedToast);
        }
      } catch {
        // 错误状态由卡片与自动重试处理。
      }
    })();
  }, [notify]);

  if (!communityConfigured) return null;

  const loggedIn = Boolean(cloud.accountId);
  const quota = getCloudSyncQuota(cloud);
  const status = getCloudSyncStatus(cloud);
  const action = getCloudSyncPrimaryAction(cloud);
  const quotaBlockedNotice = cloud.enabled
    && quota.full
    && !quota.overLimit
    && hasCloudQuotaBlockedItems(cloud);

  return (
    <section className="m-section m-cloud-section" aria-labelledby="m-cloud-sync-title">
      <div className="m-cloud-card">
        <div className="m-cloud-card-head">
          <span className="m-cloud-card-icon" aria-hidden="true"><Icon name="cloud" /></span>
          <div className="m-cloud-card-title-wrap">
            <h2 id="m-cloud-sync-title" className="m-cloud-card-title">{copy.sectionTitle}</h2>
            {loggedIn && cloud.enabled && (
              <span className="m-cloud-card-status" role="status">{status.text}</span>
            )}
          </div>
        </div>

        {!loggedIn ? (
          <div className="m-cloud-card-body">
            <div className="m-cloud-card-inline">
              <p className="m-cloud-card-hint">{M_CLOUD_SCORE_COPY.loginHint}</p>
              <Button variant="primary" size="md" onClick={onOpenLogin}>
                {copy.loginAction}
              </Button>
            </div>
          </div>
        ) : !cloud.enabled ? (
          <div className="m-cloud-card-body">
            <div className="m-cloud-card-inline">
              <p className="m-cloud-card-hint">{M_CLOUD_SCORE_COPY.disabledHint}</p>
              <Button variant="primary" size="md" onClick={() => setConfirmOpen(true)}>
                {copy.enableAction}
              </Button>
            </div>
          </div>
        ) : (
          <div className="m-cloud-card-body">
            <div className="m-cloud-quota">
              <div className="m-cloud-quota-head">
                <span>{copy.quota(quota.used, quota.limit)}</span>
                {cloud.pendingCount > 0 && !cloud.syncing && (
                  <span>{copy.pendingCount(cloud.pendingCount)}</span>
                )}
              </div>
              <CloudScoreQuotaBar
                used={quota.used}
                limit={quota.limit}
                overLimit={quota.overLimit || quota.full}
              />
            </div>
            {quota.overLimit && (
              <div role="status" className="m-cloud-banner m-cloud-banner--warning m-cloud-banner--with-action">
                <span>{copy.overLimitBanner(quota.used, quota.limit, quota.overCount)}</span>
                <Button variant="secondary" size="sm" onClick={onOpenManage}>
                  {copy.overLimitManageAction}
                </Button>
              </div>
            )}
            {quotaBlockedNotice && (
              <div role="status" className="m-cloud-banner m-cloud-banner--warning m-cloud-banner--with-action">
                <span>{copy.manageFullQuota(quota.limit)}</span>
                <Button variant="secondary" size="sm" onClick={onOpenManage}>
                  {copy.overLimitManageAction}
                </Button>
              </div>
            )}
            {cloud.error && (
              <p role="alert" className="m-cloud-banner m-cloud-banner--error">{cloud.error}</p>
            )}
            <div className="m-cloud-card-actions">
              <Button
                variant="secondary"
                disabled={cloud.syncing}
                aria-busy={cloud.syncing}
                onClick={handleSyncNow}
              >
                <Icon name="refresh" />
                {action.label}
              </Button>
              <Button variant="secondary" onClick={onOpenManage}>
                <Icon name="tune" />
                {copy.manage}
              </Button>
            </div>
          </div>
        )}
      </div>

      <CloudScoreSyncConfirmSheet open={confirmOpen} onClose={() => setConfirmOpen(false)} />
    </section>
  );
};

export default CloudScoreSyncCard;
