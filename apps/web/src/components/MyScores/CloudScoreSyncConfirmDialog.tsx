import React, { useCallback, useEffect, useRef, useState } from 'react';
import Modal from '../ui/Modal';
import { Button } from '../ui/shadcn';
import LoadingState from '../ui/LoadingState';
import { cloudScoresText as copy } from '../../cloudScoresConfig';
import {
  enableCloudScoreSync,
  previewCloudScoreEnable,
  type CloudScoreEnablePreview,
} from '../../services/cloudScoreSync';
import {
  buildCloudPreviewView,
  resolveCloudScoreExcludeIds,
  toggleCloudPreviewSelection,
} from '../../services/cloudScoreSyncPresentation';

interface CloudScoreSyncConfirmDialogProps {
  readonly open: boolean;
  readonly onClose: () => void;
}

/** 首次开启 / 重新开启云同步前的合并预览与上传选择弹窗。 */
const CloudScoreSyncConfirmDialog: React.FC<CloudScoreSyncConfirmDialogProps> = ({ open, onClose }) => {
  const [preview, setPreview] = useState<CloudScoreEnablePreview | null>(null);
  const [selectedIds, setSelectedIds] = useState<ReadonlySet<string>>(new Set());
  const [loading, setLoading] = useState(false);
  const [enabling, setEnabling] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const requestRef = useRef(0);

  const loadPreview = useCallback(async () => {
    const request = ++requestRef.current;
    setLoading(true);
    setError(null);
    try {
      const result = await previewCloudScoreEnable();
      if (request !== requestRef.current) return;
      setPreview(result);
      setSelectedIds(new Set(result.defaultSelectedIds));
    } catch {
      if (request !== requestRef.current) return;
      setPreview(null);
      setError(copy.loadingPreviewError);
    } finally {
      if (request === requestRef.current) setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!open) {
      requestRef.current += 1;
      setPreview(null);
      setSelectedIds(new Set());
      setLoading(false);
      setEnabling(false);
      setError(null);
      return;
    }
    void loadPreview();
  }, [open, loadPreview]);

  const slots = preview?.availableSlots ?? 0;

  const handleToggle = useCallback((id: string) => {
    if (enabling) return;
    setSelectedIds(current => toggleCloudPreviewSelection(current, id, slots));
  }, [enabling, slots]);

  const handleConfirm = useCallback(async () => {
    if (!preview || enabling) return;
    setEnabling(true);
    setError(null);
    try {
      await enableCloudScoreSync({
        excludeIds: resolveCloudScoreExcludeIds(preview.candidates, selectedIds),
      });
      onClose();
    } catch {
      setError(copy.enableError);
    } finally {
      setEnabling(false);
    }
  }, [enabling, onClose, preview, selectedIds]);

  const busy = loading || enabling;
  const view = preview && !loading ? buildCloudPreviewView(preview, selectedIds) : null;

  return (
    <Modal
      open={open}
      onClose={() => { if (!enabling) onClose(); }}
      labelledBy="cloud-score-confirm-title"
      describedBy="cloud-score-confirm-desc"
      className="max-w-lg"
    >
      <div className="flex max-h-[calc(100dvh-2rem)] flex-col" aria-busy={busy}>
        <div className="min-h-0 flex-1 overflow-y-auto p-5 sm:p-6">
          <h3 id="cloud-score-confirm-title" className="text-lg font-semibold text-ink">{copy.confirmTitle}</h3>
          <p id="cloud-score-confirm-desc" className="mt-2 text-sm leading-6 text-secondary">
            {copy.confirmDescription}
          </p>
          <p className="mt-1 text-xs leading-5 text-secondary">{copy.manageDescription}</p>

          {loading && <LoadingState label={copy.loading} compact />}
          {error && (
            <div role="alert" className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-lg bg-error-soft px-3 py-2 text-sm text-error">
              <span>{error}</span>
              <Button type="button" variant="outline" size="sm" onClick={() => { void loadPreview(); }}>
                {copy.retry}
              </Button>
            </div>
          )}

          {preview && view && (
            <div className="mt-4 space-y-3">
              <p className="text-xs leading-5 text-secondary">
                {copy.confirmCounts(preview.localCount, preview.cloudCount, preview.limit)}
              </p>

              <div data-cloud-preview-summary="" className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                {view.metrics.map(metric => (
                  <div
                    key={metric.key}
                    data-cloud-preview-metric={metric.key}
                    className="rounded-md border border-divider bg-canvas px-2.5 py-2"
                  >
                    <p className="text-xs leading-4 text-secondary">{metric.label}</p>
                    <p className={`mt-1 text-lg font-semibold tabular-nums leading-6 ${
                      metric.attention
                        ? 'text-warning'
                        : metric.count > 0 ? 'text-ink' : 'text-secondary'
                    }`}
                    >
                      {metric.count}
                    </p>
                  </div>
                ))}
              </div>

              {preview.overLimit && (
                <p role="status" className="rounded-lg bg-warning-soft px-3 py-2 text-xs leading-5 text-warning">
                  {copy.confirmOverLimit(preview.used, preview.limit)}
                </p>
              )}
              {preview.conflictCount > 0 && (
                <p role="status" className="rounded-lg bg-warning-soft px-3 py-2 text-xs leading-5 text-warning">
                  {copy.confirmConflictHint(preview.conflictCount)}
                </p>
              )}
              {preview.cloudDeleteCount > 0 && (
                <p role="status" className="rounded-lg bg-warning-soft px-3 py-2 text-xs leading-5 text-warning">
                  {copy.confirmCloudDeleteHint(preview.cloudDeleteCount)}
                </p>
              )}
              {preview.invalidCount > 0 && (
                <p role="status" className="text-xs leading-5 text-warning">
                  {copy.confirmInvalidHint(preview.invalidCount)}
                </p>
              )}

              {preview.candidates.length === 0 ? (
                <p className="text-xs leading-5 text-secondary">{copy.confirmCandidatesEmpty}</p>
              ) : (
                <div className="rounded-lg border border-divider">
                  <div className="space-y-1 border-b border-divider px-3 py-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p id="cloud-score-confirm-candidates" className="min-w-0 flex-1 text-xs font-medium leading-5 text-secondary">
                        {preview.availableSlots > 0
                          ? copy.confirmCandidatesTitle(preview.candidates.length, preview.availableSlots)
                          : copy.confirmNoSlots}
                      </p>
                      <span className="shrink-0 text-xs tabular-nums text-secondary">
                        {copy.confirmSelectedCount(view.selectedCount, preview.candidates.length)}
                      </span>
                    </div>
                    {view.unselectedCount > 0 && (
                      <p className="text-xs leading-4 text-secondary">
                        {copy.confirmRemainingLocal(view.unselectedCount)}
                      </p>
                    )}
                  </div>
                  <ul className="max-h-56 space-y-0 overflow-y-auto p-1" aria-labelledby="cloud-score-confirm-candidates">
                    {preview.candidates.map((candidate) => {
                      const checked = selectedIds.has(candidate.id);
                      const atCap = !checked && view.selectedCount >= preview.availableSlots;
                      const disabled = enabling || atCap || preview.availableSlots <= 0;
                      return (
                        <li key={candidate.id}>
                          <label className={`flex items-center gap-2 rounded-md px-2 py-1.5 text-sm ${
                            disabled ? 'cursor-default' : 'cursor-pointer hover:bg-control'
                          }`}>
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() => handleToggle(candidate.id)}
                              disabled={disabled}
                            />
                            <span className="min-w-0 flex-1 truncate text-ink">
                              {candidate.title || '未命名曲谱'}
                            </span>
                            {preview.availableSlots <= 0 && (
                              <span className="shrink-0 text-xs text-secondary">{copy.confirmCandidateLocalOnly}</span>
                            )}
                          </label>
                        </li>
                      );
                    })}
                  </ul>
                </div>
              )}
            </div>
          )}
        </div>
        <div className="flex justify-end gap-2 border-t border-divider px-5 py-4 sm:px-6">
          <Button type="button" variant="outline" disabled={enabling} onClick={onClose}>
            {copy.cancel}
          </Button>
          <Button
            type="button"
            variant="default"
            data-modal-autofocus={preview ? '' : undefined}
            disabled={!preview || loading || enabling}
            aria-busy={enabling}
            onClick={() => { void handleConfirm(); }}
          >
            {enabling ? copy.confirmEnabling : copy.confirmEnable}
          </Button>
        </div>
      </div>
    </Modal>
  );
};

export default CloudScoreSyncConfirmDialog;
