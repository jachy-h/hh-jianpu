import React, { useCallback } from 'react';
import { Button } from '../ui/shadcn';
import { Progress } from '../ui/Progress';
import { cloudScoresText as copy } from '../../cloudScoresConfig';
import { useCloudScoreSync } from '../../hooks/useCloudScoreSync';
import { communityConfigured } from '../../services/communityScores';
import { syncCloudScoresNow } from '../../services/cloudScoreSync';
import {
  getCloudSyncPrimaryAction,
  getCloudSyncQuota,
  getCloudSyncStatus,
  getCloudSyncVisibility,
  hasCloudQuotaBlockedItems,
} from '../../services/cloudScoreSyncPresentation';

interface CloudScoreSyncPanelProps {
  readonly onOpenLogin: () => void;
  readonly onOpenConfirm: () => void;
  readonly onOpenManage: () => void;
}

/** 「我的谱子」内的云同步引导与异常状态卡；健康同步后收起，由操作栏入口接管。 */
const CloudScoreSyncPanel: React.FC<CloudScoreSyncPanelProps> = ({
  onOpenLogin, onOpenConfirm, onOpenManage,
}) => {
  const cloud = useCloudScoreSync();

  const handleSyncNow = useCallback(() => {
    void syncCloudScoresNow().catch(() => undefined);
  }, []);

  if (!communityConfigured) return null;
  const visibility = getCloudSyncVisibility(cloud);
  if (!visibility.showCard) return null;

  const loggedIn = Boolean(cloud.accountId);
  const status = getCloudSyncStatus(cloud);
  const action = getCloudSyncPrimaryAction(cloud);
  const quota = getCloudSyncQuota(cloud);
  const quotaBlockedNotice = cloud.enabled
    && quota.full
    && !quota.overLimit
    && hasCloudQuotaBlockedItems(cloud);

  return (
    <section
      aria-labelledby="cloud-score-sync-title"
      className="mb-3 rounded-lg border border-divider bg-paper px-3 py-2.5 sm:px-4"
    >
      <div className="flex min-w-0 items-center gap-2">
        <span aria-hidden="true" className="grid size-7 shrink-0 place-items-center rounded-md bg-selection text-link">
          <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
            <path strokeLinecap="round" strokeLinejoin="round" d="M7 18a4 4 0 0 1-.7-7.94 5.5 5.5 0 0 1 10.6-1.3A4.5 4.5 0 0 1 17.5 18H7Z" />
          </svg>
        </span>
        <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-2 gap-y-1">
          <h3 id="cloud-score-sync-title" className="text-sm font-semibold text-ink">{copy.sectionTitle}</h3>
          {loggedIn && cloud.enabled && (
            <span role="status" className="min-w-0 truncate text-xs text-secondary">{status.text}</span>
          )}
          {loggedIn && cloud.enabled && cloud.pendingCount > 0 && !cloud.syncing && (
            <span className="shrink-0 text-xs text-secondary">{copy.pendingCount(cloud.pendingCount)}</span>
          )}
        </div>
      </div>

      {!loggedIn ? (
        <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
          <p className="min-w-0 flex-1 text-xs leading-5 text-secondary">{copy.loginHint}</p>
          <Button type="button" variant="default" size="sm" onClick={onOpenLogin}>
            {copy.loginAction}
          </Button>
        </div>
      ) : !cloud.enabled ? (
        <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
          <p className="min-w-0 flex-1 text-xs leading-5 text-secondary">{copy.disabledHint}</p>
          <Button type="button" variant="default" size="sm" onClick={onOpenConfirm}>
            {copy.enableAction}
          </Button>
        </div>
      ) : (
        <div className="mt-2 space-y-2">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <span className="shrink-0 text-xs tabular-nums text-secondary">
              {copy.quota(quota.used, quota.limit)}
            </span>
            <Progress
              aria-label={copy.quotaAriaLabel}
              value={quota.percent}
              valueText={copy.quota(quota.used, quota.limit)}
              className={`min-w-24 flex-1 ${quota.overLimit || quota.full ? '[&>div]:bg-warning' : ''}`}
            />
          </div>

          {quota.overLimit && (
            <div
              role="status"
              className="flex flex-wrap items-center justify-between gap-2 rounded-md bg-warning-soft px-2.5 py-2 text-xs leading-5 text-warning"
            >
              <span className="min-w-0 flex-1">{copy.overLimitBanner(quota.used, quota.limit, quota.overCount)}</span>
              <Button type="button" variant="outline" size="sm" onClick={onOpenManage}>
                {copy.overLimitManageAction}
              </Button>
            </div>
          )}

          {quotaBlockedNotice && (
            <div
              role="status"
              className="flex flex-wrap items-center justify-between gap-2 rounded-md bg-warning-soft px-2.5 py-2 text-xs leading-5 text-warning"
            >
              <span className="min-w-0 flex-1">{copy.manageFullQuota(quota.limit)}</span>
              <Button type="button" variant="outline" size="sm" onClick={onOpenManage}>
                {copy.overLimitManageAction}
              </Button>
            </div>
          )}

          {cloud.error && (
            <p role="alert" className="rounded-md bg-error-soft px-2.5 py-2 text-xs leading-5 text-error">
              {cloud.error}
            </p>
          )}

          <div className="flex flex-wrap items-center justify-end gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={cloud.syncing}
              aria-busy={cloud.syncing}
              onClick={handleSyncNow}
            >
              {action.label}
            </Button>
            <Button type="button" variant="outline" size="sm" onClick={onOpenManage}>
              {copy.manage}
            </Button>
          </div>
        </div>
      )}
    </section>
  );
};

export default CloudScoreSyncPanel;
