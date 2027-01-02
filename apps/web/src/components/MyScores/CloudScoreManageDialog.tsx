import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { useStore } from '../../store/useStore';
import Modal from '../ui/Modal';
import { Button } from '../ui/shadcn';
import { Progress } from '../ui/Progress';
import Tooltip from '../ui/Tooltip';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '../ui/Tabs';
import { cloudScoresText as copy } from '../../cloudScoresConfig';
import { useCloudScoreSync } from '../../hooks/useCloudScoreSync';
import CloudScoreStatusBadge from './CloudScoreStatusBadge';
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

interface CloudScoreManageDialogProps {
  readonly open: boolean;
  readonly onClose: () => void;
}

type BusyAction = { readonly type: 'release' | 'upload' | 'clear'; readonly id?: string } | null;
type ConfirmAction = 'none' | 'close' | 'clear';

const CloudScoreManageDialog: React.FC<CloudScoreManageDialogProps> = ({ open, onClose }) => {
  const cloud = useCloudScoreSync();
  const { myScores } = useStore(useShallow(state => ({ myScores: state.myScores })));
  const [busy, setBusy] = useState<BusyAction>(null);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const [confirmAction, setConfirmAction] = useState<ConfirmAction>('none');
  const [filter, setFilter] = useState<CloudManageFilterId>('all');
  const [syncTriggered, setSyncTriggered] = useState(false);
  const confirmCancelRef = useRef<HTMLButtonElement>(null);
  const closeTriggerRef = useRef<HTMLButtonElement>(null);
  const clearTriggerRef = useRef<HTMLButtonElement>(null);
  const returnFocusRef = useRef<Exclude<ConfirmAction, 'none'> | null>(null);

  useEffect(() => {
    if (!open) {
      setBusy(null);
      setError(null);
      setDone(null);
      setConfirmAction('none');
      setFilter('all');
      setSyncTriggered(false);
      returnFocusRef.current = null;
    }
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
    setSyncTriggered(true);
    setDone(null);
    void syncCloudScoresNow()
      .catch(() => undefined)
      .finally(() => { setSyncTriggered(false); });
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
    onClose();
  }, [busy, onClose]);

  const handleClear = useCallback(async () => {
    if (busy) return;
    setBusy({ type: 'clear' });
    setError(null);
    setDone(null);
    try {
      await clearCloudScores();
      onClose();
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : copy.clearError);
    } finally {
      setBusy(null);
    }
  }, [busy, onClose]);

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
  const syncBusy = cloud.syncing || syncTriggered;
  const syncDisabled = syncBusy || busy !== null;

  return (
    <Modal
      open={open}
      onClose={() => { if (!busy) onClose(); }}
      labelledBy="cloud-score-manage-title"
      describedBy="cloud-score-manage-desc"
      className="max-w-2xl"
    >
      <div className="flex max-h-[calc(100dvh-2rem)] flex-col" aria-busy={busy !== null || syncBusy}>
        <div className="flex items-start justify-between gap-3 border-b border-divider px-5 py-4 sm:px-6">
          <div className="min-w-0">
            <h3 id="cloud-score-manage-title" className="text-lg font-semibold text-ink">{copy.manageTitle}</h3>
            <p id="cloud-score-manage-desc" className="mt-1 text-xs leading-5 text-secondary">
              {copy.manageDescription}
            </p>
          </div>
          <Button type="button" variant="ghost" size="sm" disabled={busy !== null} onClick={onClose}>
            {copy.close}
          </Button>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4 sm:px-6">
          {!cloud.enabled ? (
            <div className="space-y-3">
              <p className="text-sm text-secondary">{copy.manageEnableHint}</p>
              <Button type="button" variant="outline" onClick={onClose}>{copy.close}</Button>
            </div>
          ) : (
            <div className="space-y-4">
              <div className="space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
                    <span role="status" className="text-sm font-medium text-ink">{status.text}</span>
                    {cloud.pendingCount > 0 && !cloud.syncing && (
                      <span className="text-xs text-secondary">{copy.pendingCount(cloud.pendingCount)}</span>
                    )}
                  </div>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={syncDisabled}
                    aria-busy={syncBusy}
                    onClick={handleSyncNow}
                  >
                    {syncBusy ? copy.syncingNow : action.label}
                  </Button>
                </div>

                <div>
                  <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2 text-xs text-secondary">
                    <span className="tabular-nums">{copy.quota(quota.used, quota.limit)}</span>
                  </div>
                  <Progress
                    aria-label={copy.quotaAriaLabel}
                    value={quota.percent}
                    valueText={copy.quota(quota.used, quota.limit)}
                    className={quota.overLimit || quota.full ? '[&>div]:bg-warning' : undefined}
                  />
                </div>

                {quota.overLimit && (
                  <p role="status" className="rounded-lg bg-warning-soft px-3 py-2 text-xs leading-5 text-warning">
                    {copy.overLimitBanner(quota.used, quota.limit, quota.overCount)}
                  </p>
                )}
                {quota.full && !quota.overLimit && (
                  <p role="status" className="rounded-lg bg-warning-soft px-3 py-2 text-xs leading-5 text-warning">
                    {copy.manageFullQuota(quota.limit)}
                  </p>
                )}
                {cloud.error && (
                  <p role="alert" className="rounded-lg bg-error-soft px-3 py-2 text-xs leading-5 text-error">
                    {cloud.error}
                  </p>
                )}
                {error && confirmAction !== 'clear' && (
                  <p role="alert" className="rounded-lg bg-error-soft px-3 py-2 text-xs leading-5 text-error">{error}</p>
                )}
                {done && (
                  <p role="status" className="rounded-lg bg-selection px-3 py-2 text-xs leading-5 text-link">{done}</p>
                )}
              </div>

              {myScores.length === 0 ? (
                <p className="rounded-lg border border-dashed border-divider px-4 py-6 text-center text-sm text-secondary">
                  {copy.manageEmpty}
                </p>
              ) : (
                <Tabs
                  value={filter}
                  onValueChange={(value) => { if (busy === null) setFilter(value as CloudManageFilterId); }}
                >
                  <TabsList aria-label={copy.manageFilterAria} className="w-full">
                    {filters.map(item => (
                      <TabsTrigger
                        key={item.id}
                        value={item.id}
                        className="min-w-0 flex-1 gap-1 px-1.5 text-xs sm:text-sm"
                      >
                        <span className="truncate">{item.label}</span>
                        <span className="shrink-0 tabular-nums text-xs text-secondary">{item.count}</span>
                      </TabsTrigger>
                    ))}
                  </TabsList>
                  <TabsContent key={filter} value={filter} className="mt-3 min-h-[10rem]">
                    {filteredScores.length === 0 ? (
                      <div className="rounded-lg border border-dashed border-divider px-4 py-6 text-center">
                        <p className="text-sm text-secondary">{copy.manageFilterEmpty}</p>
                        {filter !== 'all' && (
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            className="mt-3"
                            disabled={busy !== null}
                            onClick={() => setFilter('all')}
                          >
                            {copy.manageFilterClear}
                          </Button>
                        )}
                      </div>
                    ) : (
                      <ul className="divide-y divide-divider rounded-lg border border-divider">
                        {filteredScores.map((score) => {
                          const item = getCloudManageItemState(cloud.itemStates, score.id);
                          const releaseBusy = busy?.type === 'release' && busy.id === score.id;
                          const uploadBusy = busy?.type === 'upload' && busy.id === score.id;
                          const statusTooltip = item.status === 'invalid' && item.reason
                            ? item.reason
                            : copy.itemTooltip[item.status];
                          const localOnlyHint = noSlotAvailable ? copy.quotaFullHint : copy.manageLocalOnlyHint;
                          return (
                            <li
                              key={score.id}
                              data-cloud-manage-item=""
                              data-cloud-item-status={item.status}
                              className="flex flex-wrap items-center gap-2 px-3 py-2.5 sm:flex-nowrap"
                            >
                              <div className="min-w-0 flex-1">
                                <p className="truncate text-sm text-ink">{score.title || '未命名曲谱'}</p>
                                {item.status === 'invalid' && item.reason && (
                                  <p className="mt-0.5 text-xs leading-4 text-error">{copy.manageInvalidHint(item.reason)}</p>
                                )}
                                {item.status === 'local_only' && (
                                  <p className={`mt-0.5 text-xs leading-4 ${noSlotAvailable ? 'text-warning' : 'text-secondary'}`}>
                                    {localOnlyHint}
                                  </p>
                                )}
                                {item.status === 'quota' && (
                                  <p className="mt-0.5 text-xs leading-4 text-warning">{copy.manageQuotaHint}</p>
                                )}
                                {item.status === 'pending' && (
                                  <p className="mt-0.5 text-xs leading-4 text-secondary">{copy.managePendingHint}</p>
                                )}
                              </div>
                              <Tooltip content={statusTooltip}>
                                <span className="inline-flex shrink-0">
                                  <CloudScoreStatusBadge status={item.status} />
                                </span>
                              </Tooltip>
                              <div className="flex shrink-0 items-center gap-1">
                                {item.status === 'synced' && (
                                  <Button
                                    type="button"
                                    variant="outline"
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
                                    <Tooltip content={copy.quotaFullHint}>
                                      <span>
                                        <Button type="button" variant="outline" size="sm" disabled>
                                          {copy.manageActionSync}
                                        </Button>
                                      </span>
                                    </Tooltip>
                                  ) : (
                                    <Button
                                      type="button"
                                      variant="outline"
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
                                  <Tooltip content={copy.quotaFullHint}>
                                    <span>
                                      <Button type="button" variant="outline" size="sm" disabled>
                                        {copy.manageActionSync}
                                      </Button>
                                    </span>
                                  </Tooltip>
                                )}
                              </div>
                            </li>
                          );
                        })}
                      </ul>
                    )}
                  </TabsContent>
                </Tabs>
              )}
            </div>
          )}
        </div>

        {cloud.enabled && (
          <div className="border-t border-divider px-5 py-4 sm:px-6">
            {confirmAction === 'close' ? (
              <div
                role="group"
                aria-labelledby="cloud-close-confirm-title"
                className="rounded-lg border border-divider bg-canvas p-3"
              >
                <p id="cloud-close-confirm-title" className="text-sm font-semibold text-ink">
                  {copy.manageCloseSyncTitle}
                </p>
                <p className="mt-1 text-xs leading-5 text-secondary">{copy.manageCloseSyncDescription}</p>
                <div className="mt-3 flex justify-end gap-2">
                  <Button
                    ref={confirmCancelRef}
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={busy !== null}
                    onClick={() => setConfirmAction('none')}
                  >
                    {copy.cancel}
                  </Button>
                  <Button
                    type="button"
                    variant="default"
                    size="sm"
                    disabled={busy !== null}
                    onClick={handleDisable}
                  >
                    {copy.disableAction}
                  </Button>
                </div>
              </div>
            ) : confirmAction === 'clear' ? (
              <div
                role="group"
                aria-labelledby="cloud-clear-confirm-title"
                className="rounded-lg border border-error/30 bg-error-soft p-3"
              >
                <p id="cloud-clear-confirm-title" className="text-sm font-semibold text-error">
                  {copy.manageClearCloudConfirmTitle}
                </p>
                <p className="mt-1 text-xs leading-5 text-error">{copy.manageClearCloudConfirmBody}</p>
                {error && (
                  <p role="alert" className="mt-2 text-xs leading-5 text-error">{error}</p>
                )}
                <div className="mt-3 flex justify-end gap-2">
                  <Button
                    ref={confirmCancelRef}
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={busy !== null}
                    onClick={() => setConfirmAction('none')}
                  >
                    {copy.cancel}
                  </Button>
                  <Button
                    type="button"
                    variant="destructive"
                    size="sm"
                    className="danger-action"
                    disabled={busy !== null}
                    aria-busy={clearBusy}
                    onClick={() => { void handleClear(); }}
                  >
                    {clearBusy ? copy.manageClearCloudBusy : copy.manageClearCloudAction}
                  </Button>
                </div>
              </div>
            ) : (
              <div className="flex flex-wrap items-center justify-between gap-2">
                <Button
                  ref={closeTriggerRef}
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={busy !== null}
                  aria-expanded={false}
                  onClick={() => openConfirm('close')}
                >
                  {copy.disableAction}
                </Button>
                <Button
                  ref={clearTriggerRef}
                  type="button"
                  variant="ghost"
                  size="sm"
                  disabled={busy !== null}
                  className="text-error hover:bg-error-soft"
                  aria-expanded={false}
                  onClick={() => openConfirm('clear')}
                >
                  {copy.manageClearCloudTitle}
                </Button>
              </div>
            )}
          </div>
        )}
      </div>
    </Modal>
  );
};

export default CloudScoreManageDialog;
