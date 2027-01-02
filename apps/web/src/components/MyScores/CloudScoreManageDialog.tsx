import React, { useCallback, useEffect, useState } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { useStore } from '../../store/useStore';
import Modal from '../ui/Modal';
import { Button } from '../ui/shadcn';
import { Progress } from '../ui/Progress';
import Tooltip from '../ui/Tooltip';
import { cloudScoresText as copy, type CloudScoreItemStatus } from '../../cloudScoresConfig';
import { useCloudScoreSync } from '../../hooks/useCloudScoreSync';
import {
  clearCloudScores,
  disableCloudScoreSync,
  releaseCloudScore,
  requestCloudScoreUpload,
} from '../../services/cloudScoreSync';

interface CloudScoreManageDialogProps {
  readonly open: boolean;
  readonly onClose: () => void;
}

type BusyAction = { readonly type: 'release' | 'upload' | 'clear'; readonly id?: string } | null;

const STATUS_CHIP_CLASS: Record<CloudScoreItemStatus, string> = {
  synced: 'bg-selection text-secondary',
  pending: 'bg-link-soft text-link',
  local_only: 'bg-selection text-secondary',
  quota: 'bg-warning-soft text-warning',
  invalid: 'bg-error-soft text-error',
};

const CloudScoreManageDialog: React.FC<CloudScoreManageDialogProps> = ({ open, onClose }) => {
  const cloud = useCloudScoreSync();
  const { myScores } = useStore(useShallow(state => ({ myScores: state.myScores })));
  const [busy, setBusy] = useState<BusyAction>(null);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const [isClearingConfirmOpen, setIsClearingConfirmOpen] = useState(false);

  useEffect(() => {
    if (!open) return;
    setBusy(null);
    setError(null);
    setDone(null);
    setIsClearingConfirmOpen(false);
  }, [open]);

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
      setIsClearingConfirmOpen(false);
      onClose();
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : copy.clearError);
    } finally {
      setBusy(null);
    }
  }, [busy, onClose]);

  const overLimit = cloud.overLimit || cloud.used > cloud.limit;
  const overCount = Math.max(0, cloud.used - cloud.limit);
  const quotaPercent = cloud.limit > 0
    ? Math.min(100, (cloud.used / cloud.limit) * 100)
    : cloud.used > 0 ? 100 : 0;
  const clearBusy = busy?.type === 'clear';
  const noSlotAvailable = overLimit || cloud.used >= cloud.limit;

  return (
    <Modal
      open={open}
      onClose={() => { if (!busy) onClose(); }}
      labelledBy="cloud-score-manage-title"
      describedBy="cloud-score-manage-desc"
      className="max-w-2xl"
    >
      <div className="flex max-h-[calc(100dvh-2rem)] flex-col" aria-busy={busy !== null}>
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
              <div>
                <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2 text-xs text-secondary">
                  <span>{copy.quota(cloud.used, cloud.limit)}</span>
                  <span>{copy.manageQuota(cloud.used, cloud.limit)}</span>
                </div>
                <Progress
                  aria-label={copy.quotaAriaLabel}
                  value={quotaPercent}
                  className={overLimit ? '[&>div]:bg-warning' : undefined}
                />
              </div>

              {overLimit && (
                <p role="status" className="rounded-lg bg-warning-soft px-3 py-2 text-xs leading-5 text-warning">
                  {copy.overLimitBanner(cloud.used, cloud.limit, overCount)}
                </p>
              )}
              {error && <p role="alert" className="rounded-lg bg-error-soft px-3 py-2 text-xs leading-5 text-error">{error}</p>}
              {done && <p role="status" className="rounded-lg bg-selection px-3 py-2 text-xs leading-5 text-link">{done}</p>}

              {myScores.length === 0 ? (
                <p className="rounded-lg border border-dashed border-divider px-4 py-6 text-center text-sm text-secondary">
                  {copy.manageEmpty}
                </p>
              ) : (
                <ul className="divide-y divide-divider rounded-lg border border-divider">
                  {myScores.map((score) => {
                    const item = cloud.itemStates[score.id] ?? { status: 'pending' as CloudScoreItemStatus, reason: null };
                    const releaseBusy = busy?.type === 'release' && busy.id === score.id;
                    const uploadBusy = busy?.type === 'upload' && busy.id === score.id;
                    const statusTooltip = item.status === 'invalid' && item.reason
                      ? item.reason
                      : copy.itemTooltip[item.status];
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
                            <p className="mt-0.5 text-xs leading-4 text-secondary">{copy.manageLocalOnlyHint}</p>
                          )}
                          {item.status === 'quota' && (
                            <p className="mt-0.5 text-xs leading-4 text-warning">{copy.manageQuotaHint}</p>
                          )}
                          {item.status === 'pending' && (
                            <p className="mt-0.5 text-xs leading-4 text-secondary">{copy.managePendingHint}</p>
                          )}
                        </div>
                        <Tooltip content={statusTooltip}>
                          <span className={`shrink-0 rounded-full px-1.5 py-0.5 text-xs font-medium leading-none ${STATUS_CHIP_CLASS[item.status]}`}>
                            {copy.itemStatus[item.status]}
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
            </div>
          )}
        </div>

        {cloud.enabled && (
          <div className="space-y-3 border-t border-divider px-5 py-4 sm:px-6">
            {isClearingConfirmOpen ? (
              <div className="rounded-lg border border-error/30 bg-error-soft p-3">
                <p className="text-sm font-semibold text-error">{copy.manageClearCloudConfirmTitle}</p>
                <p className="mt-1 text-xs leading-5 text-error">{copy.manageClearCloudConfirmBody}</p>
                <div className="mt-3 flex justify-end gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={busy !== null}
                    onClick={() => setIsClearingConfirmOpen(false)}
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
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={busy !== null}
                  onClick={handleDisable}
                >
                  {copy.disableAction}
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  disabled={busy !== null}
                  className="text-error hover:bg-error-soft"
                  onClick={() => setIsClearingConfirmOpen(true)}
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
