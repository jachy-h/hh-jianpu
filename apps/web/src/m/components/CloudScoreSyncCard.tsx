import React, { useCallback, useState } from 'react';
import { cloudScoresText as copy } from '../../cloudScoresConfig';
import { useCloudScoreSync } from '../../hooks/useCloudScoreSync';
import { communityConfigured } from '../../services/communityScores';
import { disableCloudScoreSync, syncCloudScoresNow } from '../../services/cloudScoreSync';
import { M_CLOUD_SCORE_COPY } from '../cloudScoreConfig';
import { useMStore } from '../store';
import { Button, Icon, Switch } from '../ui';
import { CloudScoreManageSheet } from './CloudScoreManageSheet';
import { CloudScoreQuotaBar } from './CloudScoreQuotaBar';
import { CloudScoreSyncConfirmSheet } from './CloudScoreSyncConfirmSheet';

interface CloudScoreSyncCardProps {
  readonly onOpenLogin: () => void;
}

/** M 站「我的曲谱」云同步状态卡与管理入口。 */
export const CloudScoreSyncCard: React.FC<CloudScoreSyncCardProps> = ({ onOpenLogin }) => {
  const cloud = useCloudScoreSync();
  const notify = useMStore(state => state.notify);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [manageOpen, setManageOpen] = useState(false);

  const handleSyncNow = useCallback(() => {
    void syncCloudScoresNow().catch(() => undefined);
  }, []);

  const handleToggle = useCallback((checked: boolean) => {
    if (checked) {
      setConfirmOpen(true);
      return;
    }
    disableCloudScoreSync();
    notify(copy.manageDisableDone);
  }, [notify]);

  if (!communityConfigured) return null;

  const loggedIn = Boolean(cloud.accountId);
  const overLimit = cloud.overLimit || cloud.used > cloud.limit;
  const overCount = Math.max(0, cloud.used - cloud.limit);
  const statusText = cloud.syncing
    ? copy.syncing
    : cloud.error
      ? copy.statusSyncError
      : cloud.lastSyncedAt
        ? copy.syncedAt(copy.formatTime(cloud.lastSyncedAt))
        : copy.syncedNever;

  return (
    <section className="m-section m-cloud-section" aria-labelledby="m-cloud-sync-title">
      <div className="m-cloud-card">
        <div className="m-cloud-card-head">
          <span className="m-cloud-card-icon" aria-hidden="true"><Icon name="cloud" /></span>
          <div className="m-cloud-card-title-wrap">
            <h2 id="m-cloud-sync-title" className="m-cloud-card-title">{copy.sectionTitle}</h2>
            {loggedIn && cloud.enabled && (
              <span className="m-cloud-card-status" role="status">{statusText}</span>
            )}
          </div>
          {loggedIn && cloud.enabled && (
            <Switch
              checked={cloud.enabled}
              label={M_CLOUD_SCORE_COPY.switchAriaLabel}
              onChange={handleToggle}
            />
          )}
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
                <span>{copy.quota(cloud.used, cloud.limit)}</span>
                {cloud.pendingCount > 0 && !cloud.syncing && (
                  <span>{copy.pendingCount(cloud.pendingCount)}</span>
                )}
              </div>
              <CloudScoreQuotaBar used={cloud.used} limit={cloud.limit} overLimit={overLimit} />
            </div>
            {overLimit && (
              <p role="status" className="m-cloud-banner m-cloud-banner--warning">
                {copy.overLimitBanner(cloud.used, cloud.limit, overCount)}
              </p>
            )}
            {cloud.error && (
              <div role="alert" className="m-cloud-banner m-cloud-banner--error">
                <span>{cloud.error}</span>
                <Button
                  variant="secondary"
                  size="sm"
                  disabled={cloud.syncing}
                  onClick={handleSyncNow}
                >
                  {copy.retry}
                </Button>
              </div>
            )}
            <div className="m-cloud-card-actions">
              <Button
                variant="secondary"
                disabled={cloud.syncing}
                aria-busy={cloud.syncing}
                onClick={handleSyncNow}
              >
                <Icon name="refresh" />
                {cloud.syncing ? copy.syncingNow : copy.syncNow}
              </Button>
              <Button variant="secondary" onClick={() => setManageOpen(true)}>
                <Icon name="tune" />
                {copy.manage}
              </Button>
            </div>
          </div>
        )}
      </div>

      <CloudScoreSyncConfirmSheet open={confirmOpen} onClose={() => setConfirmOpen(false)} />
      <CloudScoreManageSheet open={manageOpen} onClose={() => setManageOpen(false)} />
    </section>
  );
};

export default CloudScoreSyncCard;
