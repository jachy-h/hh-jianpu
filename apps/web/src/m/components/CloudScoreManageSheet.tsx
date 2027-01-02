import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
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
  filterCloudManageScores,
  getCloudManageFilters,
  getCloudManageItemState,
  getCloudSyncPrimaryAction,
  getCloudSyncQuota,
  getCloudSyncStatus,
  type CloudManageFilterId,
} from '../../services/cloudScoreSyncPresentation';
import {
  M_CLOUD_SCORE_COPY,
  M_CLOUD_SCORE_STATUS_TONE,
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
type ConfirmAction = 'none' | 'close' | 'clear';

function itemHint(status: CloudScoreItemStatus, reason: string | null, noSlotAvailable: boolean): string | null {
  if (status === 'invalid' && reason) return copy.manageInvalidHint(reason);
  if (status === 'local_only') return noSlotAvailable ? copy.quotaFullHint : copy.manageLocalOnlyHint;
  if (status === 'quota') return copy.manageQuotaHint;
  if (status === 'pending') return copy.managePendingHint;
  return null;
}

function itemHintClass(status: CloudScoreItemStatus, noSlotAvailable: boolean): string {
  if (status === 'invalid') return 'm-cloud-manage-hint m-cloud-manage-hint--error';
  if (status === 'quota' || (status === 'local_only' && noSlotAvailable)) {
    return 'm-cloud-manage-hint m-cloud-manage-hint--warning';
  }
  return 'm-cloud-manage-hint';
}

/** M 站云同步管理抽屉：查看状态与额度、筛选曲谱、关闭同步或清空云端。 */
export const CloudScoreManageSheet: React.FC<CloudScoreManageSheetProps> = ({ open, onClose }) => {
  const cloud = useCloudScoreSync();
  const myScores = useMStore(state => state.myScores);
  const notify = useMStore(state => state.notify);
  const [busy, setBusy] = useState<BusyAction>(null);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const [confirmAction, setConfirmAction] = useState<ConfirmAction>('none');
  const [filter, setFilter] = useState<CloudManageFilterId>('all');
  const confirmCancelRef = useRef<HTMLButtonElement>(null);
  const closeTriggerRef = useRef<HTMLButtonElement>(null);
  const clearTriggerRef = useRef<HTMLButtonElement>(null);
  const returnFocusRef = useRef<Exclude<ConfirmAction, 'none'> | null>(null);

  useEffect(() => {
    if (!open) return;
    setBusy(null);
    setError(null);
    setDone(null);
    setConfirmAction('none');
    setFilter('all');
    returnFocusRef.current = null;
  }, [open]);

  useEffect(() => {
    if (!open) return;
    if (confirmAction !== 'none') {
      confirmCancelRef.current?.focus();
      return;
    }
    const target = returnFocusRef.current;
    if (!target) return;
    returnFocusRef.current = null;
    const trigger = target === 'close' ? closeTriggerRef.current : clearTriggerRef.current;
    if (trigger?.isConnected) trigger.focus();
  }, [confirmAction, open]);

  const openConfirm = useCallback((next: Exclude<ConfirmAction, 'none'>) => {
    if (busy) return;
    setError(null);
    setDone(null);
    returnFocusRef.current = next;
    setConfirmAction(next);
  }, [busy]);

  const handleSyncNow = useCallback(() => {
    if (cloud.syncing || busy) return;
    void syncCloudScoresNow().catch(() => undefined);
  }, [busy, cloud.syncing]);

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
      setDone(copy.manageUploadDone);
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
      notify(copy.manageClearCloudDone);
      onClose();
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : copy.clearError);
    } finally {
      setBusy(null);
    }
  }, [busy, notify, onClose]);

  const status = getCloudSyncStatus(cloud);
  const action = getCloudSyncPrimaryAction(cloud);
  const quota = getCloudSyncQuota(cloud);
  const filters = useMemo(
    () => getCloudManageFilters(myScores, cloud.itemStates),
    [cloud.itemStates, myScores],
  );
  const filteredScores = useMemo(
    () => filterCloudManageScores(myScores, cloud.itemStates, filter),
    [cloud.itemStates, filter, myScores],
  );

  const clearBusy = busy?.type === 'clear';
  const noSlotAvailable = quota.overLimit || quota.used >= quota.limit;
  const syncDisabled = cloud.syncing || busy !== null;

  const footer = !cloud.enabled ? (
    <Button variant="secondary" block onClick={onClose}>{copy.close}</Button>
  ) : confirmAction === 'close' ? (
    <div role="group" aria-labelledby="m-cloud-close-confirm-title" className="m-cloud-confirm">
      <p id="m-cloud-close-confirm-title" className="m-cloud-confirm-title">{copy.manageCloseSyncTitle}</p>
      <p className="m-cloud-confirm-body">{copy.manageCloseSyncDescription}</p>
      <div className="m-sheet-actions m-cloud-sheet-actions">
        <Button
          ref={confirmCancelRef}
          variant="secondary"
          block
          disabled={busy !== null}
          onClick={() => setConfirmAction('none')}
        >
          {copy.cancel}
        </Button>
        <Button
          variant="primary"
          block
          disabled={busy !== null}
          onClick={handleDisable}
        >
          {copy.disableAction}
        </Button>
      </div>
    </div>
  ) : confirmAction === 'clear' ? (
    <div role="group" aria-labelledby="m-cloud-clear-confirm-title" className="m-cloud-confirm m-cloud-confirm--danger">
      <p id="m-cloud-clear-confirm-title" className="m-cloud-confirm-title">{copy.manageClearCloudConfirmTitle}</p>
      <p className="m-cloud-confirm-body">{copy.manageClearCloudConfirmBody}</p>
      {error && (
        <p role="alert" className="m-cloud-confirm-error">{error}</p>
      )}
      <div className="m-sheet-actions m-cloud-sheet-actions">
        <Button
          ref={confirmCancelRef}
          variant="secondary"
          block
          disabled={busy !== null}
          onClick={() => setConfirmAction('none')}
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
        ref={closeTriggerRef}
        variant="secondary"
        size="sm"
        disabled={busy !== null}
        aria-expanded={false}
        onClick={() => openConfirm('close')}
      >
        {copy.disableAction}
      </Button>
      <Button
        ref={clearTriggerRef}
        variant="ghost"
        size="sm"
        className="m-cloud-danger-link"
        disabled={busy !== null}
        aria-expanded={false}
        onClick={() => openConfirm('clear')}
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
                <span role="status" className="m-cloud-manage-status-text">{status.text}</span>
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
                {cloud.syncing ? copy.syncingNow : action.label}
              </Button>
            </div>
            {cloud.error && (
              <p role="alert" className="m-cloud-banner m-cloud-banner--error">{cloud.error}</p>
            )}
            <div className="m-cloud-quota">
              <div className="m-cloud-quota-head">
                <span>{copy.quota(quota.used, quota.limit)}</span>
              </div>
              <CloudScoreQuotaBar
                used={quota.used}
                limit={quota.limit}
                overLimit={quota.overLimit || quota.full}
              />
            </div>
            {quota.overLimit && (
              <p role="status" className="m-cloud-banner m-cloud-banner--warning">
                {copy.overLimitBanner(quota.used, quota.limit, quota.overCount)}
              </p>
            )}
            {quota.full && !quota.overLimit && (
              <p role="status" className="m-cloud-banner m-cloud-banner--warning">
                {copy.manageFullQuota(quota.limit)}
              </p>
            )}
            {error && confirmAction !== 'clear' && (
              <p role="alert" className="m-cloud-banner m-cloud-banner--error">{error}</p>
            )}
            {done && (
              <p role="status" className="m-cloud-banner m-cloud-banner--success">{done}</p>
            )}

            {myScores.length === 0 ? (
              <p className="m-cloud-empty">{copy.manageEmpty}</p>
            ) : (
              <>
                <div className="m-chip-row m-cloud-filter-row" role="group" aria-label={copy.manageFilterAria}>
                  {filters.map(item => (
                    <Button
                      key={item.id}
                      variant="ghost"
                      className={`m-chip${filter === item.id ? ' is-active' : ''}`}
                      aria-pressed={filter === item.id}
                      disabled={busy !== null}
                      onClick={() => setFilter(item.id)}
                    >
                      {item.label}
                      <span className="m-cloud-filter-count">{item.count}</span>
                    </Button>
                  ))}
                </div>
                <div key={filter} className="m-cloud-list-panel">
                  {filteredScores.length === 0 ? (
                    <div className="m-cloud-empty">
                      <p>{copy.manageFilterEmpty}</p>
                      {filter !== 'all' && (
                        <Button
                          variant="secondary"
                          size="sm"
                          disabled={busy !== null}
                          onClick={() => setFilter('all')}
                        >
                          {copy.manageFilterClear}
                        </Button>
                      )}
                    </div>
                  ) : (
                    <ul className="m-cloud-manage-list">
                      {filteredScores.map((score) => {
                        const item = getCloudManageItemState(cloud.itemStates, score.id);
                        const releaseBusy = busy?.type === 'release' && busy.id === score.id;
                        const uploadBusy = busy?.type === 'upload' && busy.id === score.id;
                        const hint = itemHint(item.status, item.reason, noSlotAvailable);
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
                                {hint && <p className={itemHintClass(item.status, noSlotAvailable)}>{hint}</p>}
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
                                    <Button variant="secondary" size="sm" disabled>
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
                                  <Button variant="secondary" size="sm" disabled>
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
              </>
            )}
          </div>
        )}
      </div>
    </Sheet>
  );
};

export default CloudScoreManageSheet;
