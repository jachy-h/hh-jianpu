import React, { useCallback, useEffect, useState } from 'react';
import { cloudScoresText as copy, type CloudScoreItemStatus } from '../../cloudScoresConfig';
import { useCloudScoreSync } from '../../hooks/useCloudScoreSync';
import {
  clearCloudScores,
  disableCloudScoreSync,
  releaseCloudScore,
  requestCloudScoreUpload,
  syncCloudScoresNow,
} from '../../services/cloudScoreSync';
import {
  M_CLOUD_SCORE_COPY,
  M_CLOUD_SCORE_STATUS_TONE,
  getMCloudSyncStatusText,
} from '../cloudScoreConfig';
import { useMStore } from '../store';
import { Button, Icon, Sheet } from '../ui';
import { TonePill } from './Chrome';
import { CloudScoreQuotaBar } from './CloudScoreQuotaBar';

interface CloudScoreManageSheetProps {
  readonly open: boolean;
  readonly onClose: () => void;
}

type BusyAction = { readonly type: 'release' | 'upload' | 'clear'; readonly id?: string } | null;

function itemHint(status: CloudScoreItemStatus, reason: string | null): string | null {
  if (status === 'invalid' && reason) return copy.manageInvalidHint(reason);
  if (status === 'local_only') return copy.manageLocalOnlyHint;
  if (status === 'quota') return copy.manageQuotaHint;
  if (status === 'pending') return copy.managePendingHint;
  return null;
}

function itemHintClass(status: CloudScoreItemStatus): string {
  if (status === 'invalid') return 'm-cloud-manage-hint m-cloud-manage-hint--error';
  if (status === 'quota') return 'm-cloud-manage-hint m-cloud-manage-hint--warning';
  return 'm-cloud-manage-hint';
}

/** M 站云同步管理抽屉：查看额度、管理单首曲谱、关闭同步或清空云端。 */
export const CloudScoreManageSheet: React.FC<CloudScoreManageSheetProps> = ({ open, onClose }) => {
  const cloud = useCloudScoreSync();
  const myScores = useMStore(state => state.myScores);
  const notify = useMStore(state => state.notify);
  const [busy, setBusy] = useState<BusyAction>(null);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const [clearingConfirm, setClearingConfirm] = useState(false);

  useEffect(() => {
    if (!open) return;
    setBusy(null);
    setError(null);
    setDone(null);
    setClearingConfirm(false);
  }, [open]);

  const handleSyncNow = useCallback(() => {
    void syncCloudScoresNow().catch(() => undefined);
  }, []);

  const handleRelease = useCallback(async (id: string) => {
    if (busy) return;
    setBusy({ type: 'release', id });
    setError(null);
    setDone(null);
    try {
      await releaseCloudScore(id);
      setDone(copy.manageReleaseDone);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : copy.releaseError);
    } finally {
      setBusy(null);
    }
  }, [busy]);

  const handleUpload = useCallback(async (id: string) => {
    if (busy) return;
    setBusy({ type: 'upload', id });
    setError(null);
    setDone(null);
    try {
      await requestCloudScoreUpload(id);
      setDone(M_CLOUD_SCORE_COPY.uploadDone);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : copy.uploadError);
    } finally {
      setBusy(null);
    }
  }, [busy]);

  const handleDisable = useCallback(() => {
    if (busy) return;
    disableCloudScoreSync();
    notify(copy.manageDisableDone);
    onClose();
  }, [busy, notify, onClose]);

  const handleClear = useCallback(async () => {
    if (busy) return;
    setBusy({ type: 'clear' });
    setError(null);
    setDone(null);
    try {
      await clearCloudScores();
      setClearingConfirm(false);
      notify(copy.manageClearCloudDone);
      onClose();
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : copy.clearError);
    } finally {
      setBusy(null);
    }
  }, [busy, notify, onClose]);

  const overLimit = cloud.overLimit || cloud.used > cloud.limit;
  const overCount = Math.max(0, cloud.used - cloud.limit);
  const clearBusy = busy?.type === 'clear';
  const noSlotAvailable = overLimit || cloud.used >= cloud.limit;
  const statusText = getMCloudSyncStatusText(cloud);
  const syncDisabled = cloud.syncing || busy !== null;

  const footer = !cloud.enabled ? (
    <Button variant="secondary" block onClick={onClose}>{copy.close}</Button>
  ) : clearingConfirm ? (
    <div className="m-cloud-clear-confirm">
      <p className="m-cloud-clear-title">{copy.manageClearCloudConfirmTitle}</p>
      <p className="m-cloud-clear-body">{copy.manageClearCloudConfirmBody}</p>
      <div className="m-sheet-actions m-cloud-sheet-actions">
        <Button
          variant="secondary"
          block
          disabled={busy !== null}
          onClick={() => setClearingConfirm(false)}
        >
          {copy.cancel}
        </Button>
        <Button
          variant="danger"
          block
          disabled={busy !== null}
          aria-busy={clearBusy}
          onClick={() => { void handleClear(); }}
        >
          {clearBusy ? copy.manageClearCloudBusy : copy.manageClearCloudAction}
        </Button>
      </div>
    </div>
  ) : (
    <div className="m-cloud-manage-footer">
      <Button
        variant="secondary"
        size="sm"
        disabled={busy !== null}
        onClick={handleDisable}
      >
        {copy.disableAction}
      </Button>
      <Button
        variant="ghost"
        size="sm"
        className="m-cloud-danger-link"
        disabled={busy !== null}
        onClick={() => setClearingConfirm(true)}
      >
        {copy.manageClearCloudTitle}
      </Button>
    </div>
  );

  return (
    <Sheet
      open={open}
      onOpenChange={next => { if (!next && busy) return; if (!next) onClose(); }}
      title={copy.manageTitle}
      footer={footer}
    >
      <div className="m-cloud-sheet" aria-busy={busy !== null}>
        <p className="m-cloud-sheet-desc">{copy.manageDescription}</p>
        {!cloud.enabled ? (
          <p className="m-cloud-banner m-cloud-banner--warning">{M_CLOUD_SCORE_COPY.manageEnableHint}</p>
        ) : (
          <div className="m-cloud-manage">
            <div className="m-cloud-manage-status">
              <div className="m-cloud-manage-status-copy">
                <span role="status" className="m-cloud-manage-status-text">{statusText}</span>
                {cloud.pendingCount > 0 && !cloud.syncing && (
                  <span className="m-cloud-manage-status-pending">
                    {copy.pendingCount(cloud.pendingCount)}
                  </span>
                )}
              </div>
              <Button
                variant="secondary"
                size="sm"
                disabled={syncDisabled}
                aria-busy={cloud.syncing}
                onClick={handleSyncNow}
              >
                <Icon name="refresh" />
                {cloud.syncing ? copy.syncingNow : copy.syncNow}
              </Button>
            </div>
            {cloud.error && (
              <p role="alert" className="m-cloud-banner m-cloud-banner--error">{cloud.error}</p>
            )}
            <div className="m-cloud-quota">
              <div className="m-cloud-quota-head">
                <span>{copy.quota(cloud.used, cloud.limit)}</span>
                <span>{copy.manageQuota(cloud.used, cloud.limit)}</span>
              </div>
              <CloudScoreQuotaBar used={cloud.used} limit={cloud.limit} overLimit={overLimit} />
            </div>
            {overLimit && (
              <p role="status" className="m-cloud-banner m-cloud-banner--warning">
                {copy.overLimitBanner(cloud.used, cloud.limit, overCount)}
              </p>
            )}
            {error && (
              <p role="alert" className="m-cloud-banner m-cloud-banner--error">{error}</p>
            )}
            {done && (
              <p role="status" className="m-cloud-banner m-cloud-banner--success">{done}</p>
            )}
            {myScores.length === 0 ? (
              <p className="m-cloud-empty">{copy.manageEmpty}</p>
            ) : (
              <ul className="m-cloud-manage-list">
                {myScores.map((score) => {
                  const item = cloud.itemStates[score.id] ?? {
                    status: 'pending' as CloudScoreItemStatus,
                    reason: null,
                  };
                  const releaseBusy = busy?.type === 'release' && busy.id === score.id;
                  const uploadBusy = busy?.type === 'upload' && busy.id === score.id;
                  const hint = itemHint(item.status, item.reason);
                  return (
                    <li
                      key={score.id}
                      data-cloud-manage-item=""
                      data-cloud-item-status={item.status}
                      className="m-cloud-manage-item"
                    >
                      <div className="m-cloud-manage-main">
                        <div className="m-cloud-manage-copy">
                          <p className="m-cloud-manage-title">{score.title || '未命名曲谱'}</p>
                          {hint && <p className={itemHintClass(item.status)}>{hint}</p>}
                        </div>
                        <TonePill tone={M_CLOUD_SCORE_STATUS_TONE[item.status]}>
                          {copy.itemStatus[item.status]}
                        </TonePill>
                      </div>
                      {(item.status === 'synced' || item.status === 'local_only' || item.status === 'quota') && (
                        <div className="m-cloud-manage-actions">
                          {item.status === 'synced' && (
                            <Button
                              variant="secondary"
                              size="sm"
                              disabled={busy !== null}
                              aria-busy={releaseBusy}
                              onClick={() => { void handleRelease(score.id); }}
                            >
                              {releaseBusy ? copy.manageReleaseBusy : copy.manageActionRelease}
                            </Button>
                          )}
                          {item.status === 'local_only' && (
                            noSlotAvailable ? (
                              <Button variant="secondary" size="sm" disabled title={copy.quotaFullHint}>
                                {copy.manageActionSync}
                              </Button>
                            ) : (
                              <Button
                                variant="secondary"
                                size="sm"
                                disabled={busy !== null}
                                aria-busy={uploadBusy}
                                onClick={() => { void handleUpload(score.id); }}
                              >
                                {uploadBusy ? copy.manageSyncBusy : copy.manageActionSync}
                              </Button>
                            )
                          )}
                          {item.status === 'quota' && (
                            <Button variant="secondary" size="sm" disabled title={copy.quotaFullHint}>
                              {copy.manageActionSync}
                            </Button>
                          )}
                        </div>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        )}
      </div>
    </Sheet>
  );
};

export default CloudScoreManageSheet;
