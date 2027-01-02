import React, { useCallback, useState } from 'react';
import { Button } from '../ui/shadcn';
import { Progress } from '../ui/Progress';
import Tooltip from '../ui/Tooltip';
import Switch from '../ui/Switch';
import CloudScoreSyncConfirmDialog from './CloudScoreSyncConfirmDialog';
import CloudScoreManageDialog from './CloudScoreManageDialog';
import { cloudScoresText as copy } from '../../cloudScoresConfig';
import { useCloudScoreSync } from '../../hooks/useCloudScoreSync';
import { communityConfigured } from '../../services/communityScores';
import {
  disableCloudScoreSync,
  syncCloudScoresNow,
} from '../../services/cloudScoreSync';

interface CloudScoreSyncPanelProps {
  readonly onOpenLogin: () => void;
}

/** 「我的谱子」内的云同步状态条与管理入口。 */
const CloudScoreSyncPanel: React.FC<CloudScoreSyncPanelProps> = ({ onOpenLogin }) => {
  const cloud = useCloudScoreSync();
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [manageOpen, setManageOpen] = useState(false);

  const handleSyncNow = useCallback(() => {
    void syncCloudScoresNow().catch(() => undefined);
  }, []);

  if (!communityConfigured) return null;

  const overLimit = cloud.overLimit || cloud.used > cloud.limit;
  const overCount = Math.max(0, cloud.used - cloud.limit);
  const quotaPercent = cloud.limit > 0
    ? Math.min(100, (cloud.used / cloud.limit) * 100)
    : cloud.used > 0 ? 100 : 0;

  return (
    <section
      aria-labelledby="cloud-score-sync-title"
      className="mb-3 rounded-lg border border-divider bg-paper px-3 py-2.5 sm:px-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2">
          <span aria-hidden="true" className="grid size-7 shrink-0 place-items-center rounded-md bg-selection text-link">
            <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
              <path strokeLinecap="round" strokeLinejoin="round" d="M7 18a4 4 0 0 1-.7-7.94 5.5 5.5 0 0 1 10.6-1.3A4.5 4.5 0 0 1 17.5 18H7Z" />
            </svg>
          </span>
          <h3 id="cloud-score-sync-title" className="text-sm font-semibold text-ink">{copy.sectionTitle}</h3>
          {cloud.accountId && cloud.enabled && (
            <>
              <span
                role="status"
                className="truncate text-xs text-secondary"
              >
                {cloud.syncing
                  ? copy.syncing
                  : cloud.error
                    ? copy.statusSyncError
                    : cloud.lastSyncedAt
                      ? copy.syncedAt(copy.formatTime(cloud.lastSyncedAt))
                      : copy.syncedNever}
              </span>
              {cloud.pendingCount > 0 && !cloud.syncing && (
                <span className="shrink-0 text-xs text-secondary">{copy.pendingCount(cloud.pendingCount)}</span>
              )}
            </>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {!cloud.accountId ? (
            <>
              <span className="text-xs leading-5 text-secondary">{copy.loginHint}</span>
              <Button type="button" variant="default" size="sm" onClick={onOpenLogin}>
                {copy.loginAction}
              </Button>
            </>
          ) : !cloud.enabled ? (
            <>
              <span className="hidden text-xs leading-5 text-secondary sm:inline">{copy.disabledHint}</span>
              <Button type="button" variant="default" size="sm" onClick={() => setConfirmOpen(true)}>
                {copy.enableAction}
              </Button>
            </>
          ) : (
            <>
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={cloud.syncing}
                aria-busy={cloud.syncing}
                onClick={handleSyncNow}
              >
                {cloud.syncing ? copy.syncingNow : copy.syncNow}
              </Button>
              <Button type="button" variant="outline" size="sm" onClick={() => setManageOpen(true)}>
                {copy.manage}
              </Button>
              <Tooltip content={copy.disableAction}>
                <Switch
                  checked={cloud.enabled}
                  aria-label={copy.sectionAriaLabel}
                  onCheckedChange={(checked) => {
                    if (!checked) disableCloudScoreSync();
                  }}
                />
              </Tooltip>
            </>
          )}
        </div>
      </div>

      {cloud.accountId && !cloud.enabled && (
        <p className="mt-1 text-xs leading-5 text-secondary sm:hidden">{copy.disabledHint}</p>
      )}

      {cloud.accountId && cloud.enabled && (
        <div className="mt-2 space-y-2">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <span className="shrink-0 text-xs tabular-nums text-secondary">
              {copy.quota(cloud.used, cloud.limit)}
            </span>
            <Progress
              aria-label={copy.quotaAriaLabel}
              value={quotaPercent}
              className={`min-w-24 flex-1 ${overLimit ? '[&>div]:bg-warning' : ''}`}
            />
          </div>
          {overLimit && (
            <p role="status" className="rounded-md bg-warning-soft px-2.5 py-2 text-xs leading-5 text-warning">
              {copy.overLimitBanner(cloud.used, cloud.limit, overCount)}
            </p>
          )}
          {cloud.error && (
            <div role="alert" className="flex flex-wrap items-center justify-between gap-2 rounded-md bg-error-soft px-2.5 py-2 text-xs leading-5 text-error">
              <span>{cloud.error}</span>
              <Button type="button" variant="outline" size="sm" disabled={cloud.syncing} onClick={handleSyncNow}>
                {copy.retry}
              </Button>
            </div>
          )}
        </div>
      )}

      <CloudScoreSyncConfirmDialog open={confirmOpen} onClose={() => setConfirmOpen(false)} />
      <CloudScoreManageDialog open={manageOpen} onClose={() => setManageOpen(false)} />
    </section>
  );
};

export default CloudScoreSyncPanel;
